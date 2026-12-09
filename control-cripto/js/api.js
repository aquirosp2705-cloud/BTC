/* Datos de mercado.
   - Binance (data-api.binance.vision, solo datos públicos, sin clave): precio, 24h, velas diarias
     en tu zona horaria y precios en vivo por WebSocket. Pares en USDT (1 USDT ≈ 1 USD).
   - CoinGecko (respaldo): monedas que no cotizan en Binance o si Binance no responde.
   Guarda en caché los últimos datos para abrir la app al instante. */
(function (CC) {
  'use strict';
  const { calc, store } = CC;
  const isNum = calc.isNum;
  const DAY = calc.DAY;
  const REST = ['https://data-api.binance.vision', 'https://api.binance.com'];
  const WSS = ['wss://data-stream.binance.vision', 'wss://stream.binance.com:9443'];
  const CG = 'https://api.coingecko.com/api/v3';
  const CACHE_KEY = 'cc:market:v1';
  const SYMS_KEY = 'cc:binsyms:v1';

  const M = new Map(); // sym → datos de mercado
  const pairToSym = new Map();
  const listeners = { tick: new Set(), data: new Set(), status: new Set() };
  const status = { state: 'loading', last: 0, detail: '' };

  let restIdx = 0;
  let wsIdx = 0;
  let binanceDown = false;
  let binanceDownAt = 0;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function emit(kind, arg) { for (const fn of listeners[kind]) { try { fn(arg); } catch (e) { console.error(e); } } }

  async function getJSON(url, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms || 12000);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      const txt = await r.text();
      let body = null;
      try { body = JSON.parse(txt); } catch (e) { /* cuerpo no JSON */ }
      if (!r.ok) {
        const msg = body && (body.msg || body.error || (body.status && body.status.error_message));
        const err = new Error(msg || 'HTTP ' + r.status);
        err.status = r.status;
        err.code = body && body.code;
        throw err;
      }
      return body;
    } catch (e) {
      if (e.name === 'AbortError') { const t = new Error('Tiempo de espera agotado'); t.status = 0; throw t; }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /* Binance con cambio automático de servidor */
  async function bGet(path) {
    let last;
    for (let k = 0; k < REST.length; k++) {
      const i = (restIdx + k) % REST.length;
      try {
        const r = await getJSON(REST[i] + path);
        restIdx = i;
        return r;
      } catch (e) {
        last = e;
        if (e.status === 400) throw e; // símbolo inválido: no sirve cambiar de servidor
      }
    }
    throw last;
  }

  /* CoinGecko: cola con espaciado para respetar su límite gratuito */
  let cgChain = Promise.resolve();
  let cgNext = 0;
  function cgGet(path) {
    const run = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const wait = cgNext - Date.now();
        if (wait > 0) await sleep(wait);
        cgNext = Date.now() + 2500;
        try {
          return await getJSON(CG + path, 15000);
        } catch (e) {
          if (e.status === 429 && attempt < 2) { cgNext = Date.now() + 20000 * (attempt + 1); continue; }
          throw e;
        }
      }
      return null;
    };
    const p = cgChain.then(run, run);
    cgChain = p.catch(() => {});
    return p;
  }

  /* ---------------- Registro de monedas seguidas ---------------- */
  function entry(sym) {
    let m = M.get(sym);
    const meta = store.coinMeta(sym);
    if (!m) {
      m = { sym, price: NaN, open24: NaN, high24: NaN, low24: NaN, ts: 0, daily: null, dtz: '', dts: 0, spark7: null, cgChg: null, err: '', stale: false };
      M.set(sym, m);
    }
    m.pair = meta.pair || null;
    m.cg = meta.cg || null;
    m.stable = !!meta.stable;
    if (m.pair) pairToSym.set(m.pair, sym);
    return m;
  }

  function srcOf(m) {
    if (m.sym === 'USDT') return 'fixed';
    if (m.pair && !m.pairBad && !(binanceDown && m.cg)) return 'binance';
    if (m.cg) return 'cg';
    return 'none';
  }

  function syncTracked() {
    const syms = store.tracked();
    for (const s of syms) entry(s);
    return syms.map((s) => M.get(s));
  }

  function applyTicker(m, price, open, high, low) {
    if (!isNum(price) || price <= 0) return;
    const prev = m.price;
    m.price = price;
    if (isNum(open) && open > 0) m.open24 = open;
    if (isNum(high) && high > 0) m.high24 = high;
    if (isNum(low) && low > 0) m.low24 = low;
    m.ts = Date.now();
    m.stale = false;
    m.err = '';
    m.dir = isNum(prev) && price !== prev ? (price > prev ? 1 : -1) : 0;
    status.last = m.ts;
  }

  /* ---------------- Precios (REST) ---------------- */
  async function refreshTickers() {
    const all = syncTracked();
    for (const m of all) {
      m.src = srcOf(m);
      if (m.src === 'fixed') { applyTicker(m, 1, 1, 1, 1); m.dir = 0; }
    }
    const bin = all.filter((m) => m.src === 'binance');
    const tasks = [];
    if (bin.length) tasks.push(binanceTickers(bin));
    await Promise.all(tasks);
    const cg = all.filter((m) => srcOf(m) === 'cg');
    if (cg.length) await cgMarkets(cg);
    for (const m of all) {
      m.src = srcOf(m);
      if (m.src === 'none') m.err = 'Sin fuente de precios';
    }
  }

  async function binanceTickers(list) {
    const chunks = [];
    for (let i = 0; i < list.length; i += 90) chunks.push(list.slice(i, i + 90));
    try {
      for (const ch of chunks) {
        const pairs = ch.map((m) => m.pair);
        let rows;
        try {
          rows = await bGet('/api/v3/ticker/24hr?type=MINI&symbols=' + encodeURIComponent(JSON.stringify(pairs)));
        } catch (e) {
          if (e.code !== -1121) throw e;
          // Algún par no existe: consultar uno por uno para aislarlo
          rows = [];
          await Promise.all(ch.map(async (m) => {
            try {
              rows.push(await bGet('/api/v3/ticker/24hr?type=MINI&symbol=' + m.pair));
            } catch (e2) {
              if (e2.code === -1121) { m.pairBad = true; m.err = 'No cotiza en Binance'; }
            }
          }));
        }
        for (const r of rows) {
          const sym = pairToSym.get(r.symbol);
          const m = sym && M.get(sym);
          if (!m) continue;
          // Pares suspendidos (sin operaciones en 24h) se tratan como no disponibles
          if (Number(r.count) === 0 && Number(r.volume) === 0 && m.cg) { m.pairBad = true; continue; }
          applyTicker(m, +r.lastPrice, +r.openPrice, +r.highPrice, +r.lowPrice);
        }
      }
      binanceDown = false;
    } catch (e) {
      console.warn('Binance no responde:', e.message);
      binanceDown = true;
      binanceDownAt = Date.now();
      status.detail = e.message;
    }
  }

  async function cgMarkets(list) {
    const ids = [...new Set(list.map((m) => m.cg))];
    try {
      const rows = await cgGet('/coins/markets?vs_currency=usd&per_page=250&sparkline=true&price_change_percentage=24h,7d,30d,1y&ids=' + encodeURIComponent(ids.join(',')));
      for (const r of rows || []) {
        for (const m of list) {
          if (m.cg !== r.id) continue;
          const chg24 = isNum(r.price_change_percentage_24h_in_currency) ? r.price_change_percentage_24h_in_currency / 100 : NaN;
          const price = r.current_price;
          applyTicker(m, price, isNum(chg24) && chg24 > -1 ? price / (1 + chg24) : NaN, r.high_24h, r.low_24h);
          m.spark7 = r.sparkline_in_7d && Array.isArray(r.sparkline_in_7d.price) ? r.sparkline_in_7d.price : m.spark7;
          const pc = (x) => (isNum(x) ? x / 100 : NaN);
          m.cgChg = {
            d7: pc(r.price_change_percentage_7d_in_currency),
            d30: pc(r.price_change_percentage_30d_in_currency),
            d365: pc(r.price_change_percentage_1y_in_currency),
          };
          if (!m.img && r.image) m.img = r.image;
        }
      }
    } catch (e) {
      console.warn('CoinGecko no responde:', e.message);
      for (const m of list) if (!isNum(m.price)) m.err = 'Sin datos (CoinGecko: ' + e.message + ')';
    }
  }

  /* ---------------- Velas diarias (zona horaria local) ---------------- */
  async function loadDaily(m) {
    const tz = calc.tzParam();
    const today = calc.startOfDay(Date.now());
    if (m.src === 'binance') {
      let have = m.daily && m.dtz === tz && m.daily.length > 30 ? m.daily : null;
      let path = '/api/v3/klines?symbol=' + m.pair + '&interval=1d&timeZone=' + encodeURIComponent(tz);
      if (have && today - have[have.length - 1][0] <= 20 * DAY) path += '&startTime=' + have[have.length - 1][0] + '&limit=40';
      else { path += '&limit=367'; have = null; }
      const rows = await bGet(path);
      const fresh = (rows || []).map((r) => [r[0], +r[1], +r[2], +r[3], +r[4]]);
      if (have && fresh.length) {
        const t0 = fresh[0][0];
        m.daily = have.filter((c) => c[0] < t0).concat(fresh).slice(-370);
      } else if (fresh.length) {
        m.daily = fresh;
      }
      m.dtz = tz;
      m.dts = Date.now();
      m.approx = false;
    } else if (m.src === 'cg') {
      if (m.daily && m.dtz === 'utc' && Date.now() - m.dts < 30 * 60000) return;
      const j = await cgGet('/coins/' + encodeURIComponent(m.cg) + '/market_chart?vs_currency=usd&days=365');
      if (j && Array.isArray(j.prices) && j.prices.length > 1) {
        m.daily = calc.candlesFromPoints(j.prices);
        m.dtz = 'utc';
        m.dts = Date.now();
        m.approx = true;
      }
    }
  }

  async function refreshDaily(force) {
    const all = syncTracked().filter((m) => m.src === 'binance' || m.src === 'cg');
    const tz = calc.tzParam();
    const today = calc.startOfDay(Date.now());
    const need = all.filter((m) => force || !m.daily || (m.src === 'binance' && m.dtz !== tz) ||
      Date.now() - m.dts > 5 * 60000 || m.daily[m.daily.length - 1][0] < today - (m.src === 'cg' ? DAY : 0));
    let i = 0;
    const worker = async () => {
      while (i < need.length) {
        const m = need[i++];
        try { await loadDaily(m); } catch (e) {
          console.warn('Velas', m.sym, e.message);
          m.dfail = Date.now();
          if (e.code === -1121) { m.pairBad = true; m.src = srcOf(m); }
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  /* ---------------- Rangos por periodo ---------------- */
  function withChg(st, chg) {
    if (!st || !isNum(chg) || chg <= -1) return st;
    const open = st.last / (1 + chg);
    return Object.assign({}, st, { open, chg, low: Math.min(st.low, open), high: Math.max(st.high, open) });
  }

  function periods(sym) {
    const m = M.get(sym);
    if (!m) return {};
    const now = Date.now();
    const today = calc.startOfDay(now);
    const price = m.price;
    if (m.src === 'fixed') {
      const flat = { open: 1, low: 1, high: 1, last: 1, chg: 0, fromLow: 0, fromHigh: 0, pos: 0.5, since: today };
      return { d0: flat, d7: flat, d30: flat, d365: flat };
    }
    if (m.src === 'binance' && m.daily && m.dtz !== 'utc') {
      const out = {};
      for (const p of calc.PERIODS) out[p.id] = calc.periodStats(m.daily, price, today, p.days);
      return out;
    }
    if (m.src === 'cg' || (m.daily && m.dtz === 'utc')) {
      const out = {};
      const chg = m.cgChg || {};
      if (isNum(m.open24)) {
        out.d0 = calc.seriesStats([m.open24, m.high24, m.low24].filter(isNum), price, now - DAY);
        if (out.d0) out.d0.approx = '24h';
      }
      if (m.spark7 && m.spark7.length) out.d7 = calc.seriesStats(m.spark7, price, now - 7 * DAY, chg.d7);
      else if (m.daily) out.d7 = calc.periodStats(m.daily, price, today, 7, 12 * 3600000);
      if (m.daily) {
        out.d30 = withChg(calc.periodStats(m.daily, price, today, 30, 12 * 3600000), chg.d30);
        out.d365 = withChg(calc.periodStats(m.daily, price, today, 365, 12 * 3600000), chg.d365);
      }
      for (const k of Object.keys(out)) if (out[k]) out[k].approx = out[k].approx || 'aprox';
      return out;
    }
    return {};
  }

  /* Precio y apertura del día para G/P de hoy */
  function quote(sym) {
    const m = M.get(sym);
    if (!m) return null;
    let dayOpen = NaN;
    if (m.src === 'fixed') dayOpen = 1;
    else if (m.src === 'binance' && m.daily && m.dtz !== 'utc') {
      const st = calc.periodStats(m.daily, m.price, calc.startOfDay(Date.now()), 0);
      dayOpen = st ? st.open : NaN;
    } else dayOpen = m.open24;
    return {
      price: m.price, dayOpen, open24: m.open24, high24: m.high24, low24: m.low24,
      chg24: isNum(m.open24) && m.open24 > 0 ? m.price / m.open24 - 1 : NaN,
      src: m.src, stale: m.stale, err: m.err, ts: m.ts, dir: m.dir, approx: m.src === 'cg', img: m.img,
    };
  }

  /* ---------------- WebSocket en vivo ---------------- */
  let ws = null;
  let wsKey = '';
  let wsRetry = 0;
  let wsTimer = null;
  let lastMsg = 0;
  let tickPending = false;

  function scheduleTick() {
    if (tickPending) return;
    tickPending = true;
    setTimeout(() => { tickPending = false; emit('tick'); }, 350);
  }

  function wsClose() {
    if (!ws) return;
    const s = ws;
    ws = null;
    s.onclose = null;
    s.onmessage = null;
    s.onerror = null;
    try { s.close(); } catch (e) { /* nada */ }
  }

  // Con órdenes pendientes se siguen revisando precios aunque la pestaña esté en segundo plano (para avisarte).
  const keepAlive = () => (store.state.orders || []).some((o) => !o.hitAt);

  function wsConnect() {
    clearTimeout(wsTimer);
    if (typeof WebSocket === 'undefined' || (document.hidden && !keepAlive())) return;
    const pairs = syncTracked().filter((m) => srcOf(m) === 'binance').map((m) => m.pair.toLowerCase()).sort();
    const key = WSS[wsIdx] + '|' + pairs.join('/');
    if (ws && key === wsKey && ws.readyState <= 1) return;
    wsClose();
    wsKey = key;
    if (!pairs.length) { updateStatus(); return; }
    let sock;
    try {
      sock = new WebSocket(WSS[wsIdx] + '/stream?streams=' + pairs.map((p) => p + '@miniTicker').join('/'));
    } catch (e) {
      wsReconnectLater();
      return;
    }
    ws = sock;
    sock.onopen = () => { wsRetry = 0; };
    sock.onmessage = (ev) => {
      lastMsg = Date.now();
      let d;
      try { d = JSON.parse(ev.data).data; } catch (e) { return; }
      if (!d || !d.s) return;
      const sym = pairToSym.get(d.s);
      const m = sym && M.get(sym);
      if (!m || m.src !== 'binance') return;
      applyTicker(m, +d.c, +d.o, +d.h, +d.l);
      if (status.state !== 'live') updateStatus();
      scheduleTick();
    };
    sock.onclose = () => { if (ws === sock) { ws = null; wsReconnectLater(); updateStatus(); } };
    sock.onerror = () => { /* onclose se encarga */ };
  }

  function wsReconnectLater() {
    wsRetry++;
    if (wsRetry % 3 === 0) wsIdx = (wsIdx + 1) % WSS.length;
    clearTimeout(wsTimer);
    wsTimer = setTimeout(wsConnect, Math.min(30000, 1000 * 2 ** Math.min(wsRetry, 5)));
  }

  const wsLive = () => !!ws && ws.readyState === 1 && Date.now() - lastMsg < 15000;

  /* ---------------- Estado de conexión ---------------- */
  function updateStatus() {
    const prev = status.state;
    const all = [...M.values()].filter((m) => store.tracked().includes(m.sym));
    const anyPrice = all.some((m) => isNum(m.price) && !m.stale);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) status.state = 'offline';
    else if (wsLive()) status.state = 'live';
    else if (!anyPrice && busy) status.state = 'loading';
    else if (anyPrice && Date.now() - status.last < 90000) status.state = 'polling';
    else if (busy) status.state = 'loading';
    else status.state = all.length ? 'error' : 'live';
    status.cg = all.some((m) => m.src === 'cg');
    status.binanceDown = binanceDown;
    if (prev !== status.state) emit('status', status);
  }

  /* ---------------- Ciclo de actualización ---------------- */
  let busy = false;
  let lastTickers = 0;
  let lastDaily = 0;
  let lastDay = calc.startOfDay(Date.now());
  let lastTz = calc.tzParam();

  let again = false;
  async function refresh(force) {
    if (busy) { again = true; return; }
    busy = true;
    again = false;
    updateStatus();
    try {
      await refreshTickers();
      lastTickers = Date.now();
      emit('data');
      const now = Date.now();
      const tz = calc.tzParam();
      const day = calc.startOfDay(now);
      const missing = syncTracked().some((m) => (m.src === 'binance' || m.src === 'cg') && !m.daily && !(now - (m.dfail || 0) < 120000));
      if (force || missing || now - lastDaily > 5 * 60000 || day !== lastDay || tz !== lastTz) {
        await refreshDaily(force || tz !== lastTz);
        lastDaily = Date.now();
        lastDay = day;
        lastTz = tz;
        emit('data');
      }
      saveCache();
    } catch (e) {
      console.error(e);
    } finally {
      busy = false;
      if (again) setTimeout(() => refresh(false), 50);
      if (binanceDown && Date.now() - binanceDownAt > 120000) binanceDown = false; // reintentar Binance
      wsConnect();
      updateStatus();
      emit('status', status);
    }
  }

  function loop() {
    if (document.hidden && !keepAlive()) return;
    const live = wsLive();
    const every = document.hidden ? 60000 : live ? 120000 : 20000;
    if (Date.now() - lastTickers > every || calc.startOfDay(Date.now()) !== lastDay) refresh(false);
    if (ws && ws.readyState === 1 && Date.now() - lastMsg > 30000) { wsClose(); wsConnect(); }
    if (!ws) wsConnect();
    updateStatus();
    emit('status', status);
  }

  /* ---------------- Caché local ---------------- */
  function saveCache() {
    const coins = {};
    for (const m of M.values()) {
      if (!store.tracked().includes(m.sym) || !isNum(m.price)) continue;
      coins[m.sym] = { p: m.price, o: m.open24, h: m.high24, l: m.low24, ts: m.ts, d: m.daily, dtz: m.dtz, dts: m.dts, s7: m.spark7, cc: m.cgChg, img: m.img || '' };
    }
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ v: 1, saved: Date.now(), coins })); } catch (e) { /* cuota llena: no pasa nada */ }
  }

  function restoreCache() {
    let c;
    try { c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { c = null; }
    if (!c || !c.coins) return false;
    for (const sym of Object.keys(c.coins)) {
      const x = c.coins[sym];
      const m = entry(sym);
      m.price = x.p; m.open24 = x.o; m.high24 = x.h; m.low24 = x.l; m.ts = x.ts;
      m.daily = Array.isArray(x.d) ? x.d : null; m.dtz = x.dtz || ''; m.dts = x.dts || 0;
      m.spark7 = x.s7 || null; m.cgChg = x.cc || null; m.img = x.img || '';
      m.stale = true;
      m.src = srcOf(m);
    }
    status.last = c.saved || 0;
    return true;
  }

  /* ---------------- Gráfico de detalle ---------------- */
  const chartCache = new Map();
  async function chartSeries(sym, range) {
    const m = entry(sym);
    m.src = srcOf(m);
    const key = sym + '|' + range + '|' + m.src;
    const hit = chartCache.get(key);
    if (hit && Date.now() - hit.ts < 60000) return hit.pts;
    const today = calc.startOfDay(Date.now());
    let pts = [];
    if (m.src === 'fixed') {
      const from = { d0: today, d7: today - 7 * DAY, d30: today - 30 * DAY, d365: today - 365 * DAY }[range];
      pts = [[from, 1, 1, 1, 1], [Date.now(), 1, 1, 1, 1]];
    } else if (m.src === 'binance') {
      if (range === 'd365') {
        if (!m.daily) await loadDaily(m);
        pts = (m.daily || []).filter((k) => k[0] >= today - 365 * DAY).map((k) => [k[0], k[4], k[2], k[3], k[1]]);
      } else {
        const conf = { d0: ['15m', today], d7: ['1h', today - 7 * DAY], d30: ['4h', today - 30 * DAY] }[range];
        const rows = await bGet('/api/v3/klines?symbol=' + m.pair + '&interval=' + conf[0] + '&startTime=' + conf[1] + '&limit=1000');
        pts = (rows || []).map((r) => [r[0], +r[4], +r[2], +r[3], +r[1]]);
      }
    } else if (m.src === 'cg') {
      if (range === 'd365' && m.daily) {
        pts = m.daily.map((k) => [k[0], k[4], k[2], k[3], k[1]]);
      } else if (range === 'd7' && m.spark7 && m.spark7.length > 2) {
        const n = m.spark7.length;
        const step = (7 * DAY) / (n - 1);
        const end = m.ts || Date.now();
        pts = m.spark7.map((p, i) => [end - (n - 1 - i) * step, p, p, p, p]);
      } else {
        const days = { d0: 1, d7: 7, d30: 30, d365: 365 }[range];
        const j = await cgGet('/coins/' + encodeURIComponent(m.cg) + '/market_chart?vs_currency=usd&days=' + days);
        let p = (j && j.prices) || [];
        if (range === 'd0') { const t = p.filter((x) => x[0] >= today); if (t.length > 2) p = t; }
        pts = p.map((x) => [x[0], x[1], x[1], x[1], x[1]]);
      }
    }
    if (isNum(m.price) && pts.length && m.src !== 'fixed') {
      const lastPt = pts[pts.length - 1];
      if (Date.now() - lastPt[0] > 60000 || range === 'd365') pts.push([Date.now(), m.price, m.price, m.price, m.price]);
    }
    chartCache.set(key, { ts: Date.now(), pts });
    return pts;
  }

  /* ---------------- Velas japonesas (vista de velas y estudio) ----------------
     Binance: velas reales con volumen (en USD), en tu zona horaria. Se piden las velas del periodo
     a estudiar (need) más 210 de historia para las medias de 50 y 200 velas (máximo 1000 por pedido).
     CoinGecko (respaldo): velas armadas con sus precios, sin volumen (gratis, hasta 1 año). */
  const candleCache = new Map();
  async function candles(sym, tf, force, need) {
    const T = CC.study.tf(tf);
    const m = entry(sym);
    m.src = srcOf(m);
    const limit = [320, 600, 1000].find((x) => x >= (need || 0) + 210) || 1000;
    const key = sym + '|' + T.id + '|' + m.src + (m.src === 'binance' ? '|' + limit : '');
    const hit = candleCache.get(key);
    if (!force && hit && Date.now() - hit.ts < 30000) return hit.data;
    let data;
    if (m.src === 'binance') {
      const rows = await bGet('/api/v3/klines?symbol=' + m.pair + '&interval=' + T.id + '&limit=' + limit + '&timeZone=' + encodeURIComponent(calc.tzParam()));
      data = { src: 'binance', approx: false, limit, list: (rows || []).map((r) => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[7], end: r[6] })) };
    } else if (m.src === 'cg') {
      // 1 día trae precios cada 5 min; hasta 90 días, cada hora; más, uno por día
      const days = { '15m': 1, '1h': 90, '4h': 90, '1d': 365, '1w': 365 }[T.id];
      const rk = 'cg|' + m.cg + '|' + days; // 1 h y 4 h, y 1 día y 1 semana, comparten descarga
      const raw = candleCache.get(rk);
      let prices;
      if (!force && raw && Date.now() - raw.ts < 60000) prices = raw.data;
      else {
        const j = await cgGet('/coins/' + encodeURIComponent(m.cg) + '/market_chart?vs_currency=usd&days=' + days);
        prices = (j && j.prices) || [];
        candleCache.set(rk, { ts: Date.now(), data: prices });
      }
      const off = -new Date().getTimezoneOffset() * 60000;
      data = { src: 'cg', approx: true, list: CC.study.fromPoints(prices, T.ms, off) };
    } else {
      return { src: m.src, approx: false, list: [] };
    }
    candleCache.set(key, { ts: Date.now(), data });
    return data;
  }

  /* ---------------- Búsqueda de monedas ---------------- */
  let binList = null;
  async function binanceSymbols() {
    if (binList) return binList;
    try {
      const c = JSON.parse(localStorage.getItem(SYMS_KEY) || 'null');
      if (c && Date.now() - c.ts < DAY && Array.isArray(c.list)) { binList = c.list; return binList; }
    } catch (e) { /* nada */ }
    const rows = await bGet('/api/v3/ticker/price');
    binList = (rows || [])
      .map((r) => r.symbol)
      .filter((s) => /USDT$/.test(s) && s.length > 4)
      .map((s) => s.slice(0, -4))
      .filter((b) => /^[A-Z0-9]{1,15}$/.test(b));
    try { localStorage.setItem(SYMS_KEY, JSON.stringify({ ts: Date.now(), list: binList })); } catch (e) { /* nada */ }
    return binList;
  }

  async function validatePair(pair) {
    try {
      const j = await bGet('/api/v3/exchangeInfo?symbol=' + encodeURIComponent(pair));
      return !!(j && j.symbols && j.symbols[0] && j.symbols[0].status === 'TRADING');
    } catch (e) {
      if (e.code === -1121) return false;
      throw e;
    }
  }

  async function cgSearch(q) {
    const j = await cgGet('/search?query=' + encodeURIComponent(q));
    return ((j && j.coins) || []).slice(0, 8).map((c) => ({ cg: c.id, sym: String(c.symbol || '').toUpperCase(), name: c.name, img: c.thumb || c.large || '', rank: c.market_cap_rank }));
  }

  /* Precio actual de una moneda que aún no se sigue (para el formulario de compra) */
  async function peekPrice(sym) {
    const m = entry(sym);
    m.src = srcOf(m);
    if (m.src === 'fixed') { applyTicker(m, 1, 1, 1, 1); return 1; }
    if (isNum(m.price) && Date.now() - m.ts < 60000) return m.price;
    if (m.src === 'binance') {
      try {
        const r = await bGet('/api/v3/ticker/24hr?type=MINI&symbol=' + m.pair);
        applyTicker(m, +r.lastPrice, +r.openPrice, +r.highPrice, +r.lowPrice);
        return m.price;
      } catch (e) {
        if (e.code === -1121) { m.pairBad = true; m.src = srcOf(m); }
        else throw e;
      }
    }
    if (m.src === 'cg') { await cgMarkets([m]); return m.price; }
    return NaN;
  }

  /* Precio en una fecha pasada (para registrar compras antiguas) */
  async function priceAt(sym, ts) {
    const m = entry(sym);
    m.src = srcOf(m);
    if (m.src === 'fixed') return 1;
    if (m.src === 'binance') {
      const t = Math.floor(ts / 60000) * 60000;
      const rows = await bGet('/api/v3/klines?symbol=' + m.pair + '&interval=1m&startTime=' + t + '&limit=1');
      if (rows && rows[0] && Math.abs(rows[0][0] - t) < 3600000) return +rows[0][1];
      return NaN;
    }
    if (m.src === 'cg') {
      const s = Math.floor(ts / 1000);
      const j = await cgGet('/coins/' + encodeURIComponent(m.cg) + '/market_chart/range?vs_currency=usd&from=' + (s - 7200) + '&to=' + (s + 7200));
      const p = (j && j.prices) || [];
      let best = NaN;
      let bd = Infinity;
      for (const x of p) { const d = Math.abs(x[0] - ts); if (d < bd) { bd = d; best = x[1]; } }
      return best;
    }
    return NaN;
  }

  /* Velas [t, máx, mín] desde `ts` hasta ahora: sirve para saber si una orden se alcanzó con la app cerrada. */
  const IVS = [['1m', 60000], ['5m', 300000], ['15m', 900000], ['1h', 3600000], ['4h', 14400000], ['1d', DAY]];
  async function rangeSince(sym, ts) {
    const m = entry(sym);
    m.src = srcOf(m);
    const now = Date.now();
    const from = Math.max(0, Math.floor(ts));
    if (m.src === 'fixed' || now - from < 1000) return [];
    if (m.src === 'binance') {
      const span = now - from;
      const k = Math.max(0, IVS.findIndex(([, ms]) => span / ms <= 990));
      const iv = k >= 0 && span / IVS[k][1] <= 990 ? IVS[k] : IVS[IVS.length - 1];
      const map = (rows) => (rows || []).map((r) => [r[0], +r[2], +r[3]]);
      // Velas gruesas desde el siguiente corte, más velas finas para el tramo inicial (sin mezclar precios previos a la orden).
      let out = map(await bGet('/api/v3/klines?symbol=' + m.pair + '&interval=' + iv[0] + '&startTime=' + from + '&limit=1000'));
      if (iv[0] !== '1m') {
        const first = out.length ? out[0][0] : now;
        const fine = iv[1] <= 14400000 ? IVS[0] : IVS[1];
        const head = map(await bGet('/api/v3/klines?symbol=' + m.pair + '&interval=' + fine[0] + '&startTime=' + from + '&endTime=' + (first - 1) + '&limit=1000'));
        out = head.concat(out);
      }
      return out.filter((c) => c[0] >= from - 60000);
    }
    if (m.src === 'cg') {
      const j = await cgGet('/coins/' + encodeURIComponent(m.cg) + '/market_chart/range?vs_currency=usd&from=' + Math.floor(from / 1000) + '&to=' + Math.ceil(now / 1000));
      return ((j && j.prices) || []).filter((x) => x[0] >= from && isNum(x[1])).map((x) => [x[0], x[1], x[1]]);
    }
    return [];
  }

  function start() {
    restoreCache();
    syncTracked();
    for (const m of M.values()) m.src = srcOf(m);
    emit('data');
    refresh(true);
    setInterval(loop, 5000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { saveCache(); return; }
      if (Date.now() - lastTickers > 15000) refresh(false);
      wsConnect();
    });
    window.addEventListener('online', () => refresh(false));
    window.addEventListener('offline', updateStatus);
    window.addEventListener('pagehide', saveCache);
  }

  /* Llamar cuando cambian las monedas seguidas */
  function retrack() {
    syncTracked();
    for (const m of M.values()) m.src = srcOf(m);
    wsConnect();
    refresh(false);
  }

  CC.market = {
    start, refresh: () => refresh(true), retrack, periods, quote, chartSeries, candles, binanceSymbols, validatePair, cgSearch, peekPrice, priceAt, rangeSince,
    status, wsLive, get: (sym) => M.get(sym),
    on: (kind, fn) => listeners[kind].add(fn),
  };
})(window.CC = window.CC || {});
