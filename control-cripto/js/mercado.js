/* Pestaña «Mapa de liquidaciones»: mapa de calor ESTIMADO de liquidaciones de BTC (shorts arriba, longs abajo)
   con su explicación, y debajo el calendario de próximos eventos del mercado en hora de Ecuador.
   Se monta sola (agrega las pestañas y la sección a la página) y no toca los datos del portafolio.
   Datos: futuros de Binance (fapi) y Bybit, públicos y sin clave. Cálculo en js/liq.js; calendario en js/events.js.
   Eventos que ya salieron: su resultado viene de data/resultados.json (esta misma carpeta) y la reacción de BTC se
   calcula con velas de 5 min de Binance (js/impact.js). */
(function (CC) {
  'use strict';
  const { fmt, charts, liq, events } = CC;
  if (!fmt || !charts || !liq || !events) return;
  const impact = CC.impact || null;
  const esc = charts.esc;
  const isNum = fmt.isNum;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const HOUR = 3600000;
  const KEY = 'cc:mercado:v1';
  const HIST_H = 720; // 30 días de historia para el cálculo
  const REFRESH = 5 * 60000;
  const FAPI = 'https://fapi.binance.com';
  const BYBIT = 'https://api.bybit.com';
  const PERIODS = [
    { id: '1d', h: 24, label: '1 día' },
    { id: '3d', h: 72, label: '3 días' },
    { id: '1w', h: 168, label: '1 semana' },
    { id: '2w', h: 336, label: '2 semanas' },
  ];
  const EX_NAME = { binance: 'Binance', bybit: 'Bybit' };

  /* ---------- Preferencias propias de esta pestaña (solo en este aparato) ---------- */
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { prefs = {}; }
  function setPref(k, v) { prefs[k] = v; try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* sin espacio */ } }
  const period = () => PERIODS.find((p) => p.id === prefs.per) || PERIODS[2];

  /* ---------- Números ---------- */
  const NF = {};
  const nf = (min, max) => {
    const loc = fmt.getStyle() === 'es' ? 'de-DE' : 'en-US';
    const k = loc + min + max;
    return NF[k] || (NF[k] = new Intl.NumberFormat(loc, { minimumFractionDigits: min, maximumFractionDigits: max }));
  };
  const px = (p) => (isNum(p) ? '$' + nf(0, 0).format(p) : '—');
  function money(x) {
    if (!isNum(x)) return '—';
    const a = Math.abs(x);
    if (a >= 1e9) return '$' + nf(1, 2).format(a / 1e9) + ' mil M';
    if (a >= 1e7) return '$' + nf(0, 0).format(a / 1e6) + ' M';
    if (a >= 1e6) return '$' + nf(1, 1).format(a / 1e6) + ' M';
    if (a >= 1e3) return '$' + nf(0, 0).format(a / 1e3) + ' mil';
    return '$' + nf(0, 0).format(a);
  }
  const pctS = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + nf(1, 1).format(Math.abs(x * 100)) + ' %';
  const DTF = {};
  const dtf = (k, o) => DTF[k] || (DTF[k] = new Intl.DateTimeFormat('es', o));
  const hm = (t) => dtf('hm', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
  const wdh = (t) => dtf('wdh', { weekday: 'short', day: 'numeric', month: 'short' }).format(t).replace(/\./g, '') + ', ' + hm(t);

  /* ---------- Iconos ---------- */
  const P = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICON = {
    wallet: P('<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V7z"/><path d="M4 7l11-3v3"/><circle cx="16" cy="13.5" r="1.3"/>'),
    velas: P('<path d="M7 3v4M7 16v5M17 3v5M17 14v7"/><rect x="4" y="7" width="6" height="9" rx="1"/><rect x="14" y="8" width="6" height="6" rx="1"/>'),
    heat: P('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 15h18M9 4v16M15 4v16"/>'),
    cal: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  };

  /* ---------- Página: pestañas y sección ---------- */
  const main = $('main');
  if (!main) return;
  const nav = document.createElement('nav');
  nav.className = 'views';
  nav.setAttribute('aria-label', 'Secciones');
  nav.innerHTML =
    '<button type="button" data-view="port" aria-pressed="true">' + ICON.wallet + '<span>Mi portafolio</span></button>' +
    '<button type="button" data-view="velas" aria-pressed="false">' + ICON.velas + '<span>Velas</span></button>' +
    '<button type="button" data-view="liq" aria-pressed="false">' + ICON.heat + '<span>Mapa de liquidaciones</span></button>';
  main.insertBefore(nav, main.firstChild);

  const view = document.createElement('div');
  view.id = 'view-liq';
  view.className = 'liq-view';
  view.innerHTML =
    '<section class="card lq-card" aria-labelledby="lq-title">' +
      '<div class="card-h">' +
        '<h2 id="lq-title">Mapa de liquidaciones · BTC</h2>' +
        '<span class="lq-badge" title="Calculado con datos públicos: no son las órdenes reales">Estimación</span>' +
        '<span class="grow"></span>' +
        '<div class="seg" id="lq-per" role="group" aria-label="Periodo del mapa">' +
          PERIODS.map((p) => '<button type="button" data-per="' + p.id + '">' + p.label + '</button>').join('') +
        '</div>' +
      '</div>' +
      '<div class="card-b">' +
        '<p class="lq-lead">Dónde se liquidarían a la fuerza las apuestas con dinero prestado sobre BTC: <b class="lq-k-s">naranja arriba = shorts</b>, <b class="lq-k-l">azul abajo = longs</b>. Mientras más intenso el color, más dinero hay en esa zona.</p>' +
        '<div class="lq-now" id="lq-now"></div>' +
        '<div class="fig lq-fig" id="lq-fig" tabindex="0" role="img" aria-label="Mapa de calor de liquidaciones estimadas de BTC">' +
          '<canvas aria-hidden="true"></canvas><svg aria-hidden="true"></svg><div class="tip" hidden></div>' +
        '</div>' +
        '<div class="lq-legend" aria-hidden="true">' +
          '<span class="lq-lg"><span>Shorts</span><i class="ramp ramp-s"></i><span class="lq-lg-x">poco → mucho</span></span>' +
          '<span class="lq-lg"><span>Longs</span><i class="ramp ramp-l"></i><span class="lq-lg-x">poco → mucho</span></span>' +
          '<span class="lq-lg"><i class="lg-line"></i><span>Precio de BTC</span></span>' +
          '<span class="lq-lg"><i class="lg-prof"></i><span>A la derecha: lo que hay por liquidar ahora</span></span>' +
        '</div>' +
        '<div class="lq-zones" id="lq-zones"></div>' +
        '<details class="how lq-que"><summary>¿Qué es y para qué sirve?</summary><div class="how-in"><div class="lq-intro">' +
          '<p>Muchos operan BTC con dinero prestado (apalancamiento). Si el precio va en su contra hasta cierto nivel, el exchange les cierra la posición a la fuerza: eso es una <b>liquidación</b>. El mapa pinta dónde se acumulan esos niveles.</p>' +
          '<ul class="lq-keys">' +
            '<li><i class="sw sw-s" aria-hidden="true"></i><span><b>Arriba del precio, en naranja: shorts</b> (apostaron a que baja). Si BTC sube hasta esa zona, se cierran comprando y empujan el precio todavía más arriba.</span></li>' +
            '<li><i class="sw sw-l" aria-hidden="true"></i><span><b>Abajo del precio, en azul: longs</b> (apostaron a que sube). Si BTC baja hasta esa zona, se cierran vendiendo y empujan el precio todavía más abajo.</span></li>' +
          '</ul>' +
          '<p><b>¿Para qué sirve?</b> Las zonas más intensas funcionan como <b>imanes</b>: el precio suele ir a buscarlas y ahí se dan movimientos bruscos. Te ayuda a ubicar posibles metas y zonas de riesgo, por ejemplo para decidir dónde poner tus órdenes o dónde no conviene tenerlas.</p>' +
          '<p><b>Cómo leerlo:</b> la línea es el precio de BTC hora por hora. Las franjas de color que llegan hasta la derecha son las que todavía no se han liquidado. Las barras de «Ahora» muestran cuánto hay por liquidar en cada precio en este momento; toca o pasa el mouse sobre el mapa para ver los montos.</p>' +
        '</div></div></details>' +
        '<details class="how lq-how"><summary>¿Cómo se calcula esta estimación?</summary><div class="how-in"><div class="lq-how-t">' +
          '<p>Los mapas de liquidaciones «oficiales» (como Coinglass) son de pago, así que la app los <b>estima</b> con datos públicos de los futuros de BTC en <b>Binance y Bybit</b>, hora por hora, de los últimos 30 días:</p>' +
          '<ol>' +
            '<li>Si los contratos abiertos (el «interés abierto») subieron en una hora, entraron posiciones nuevas al precio de esa hora.</li>' +
            '<li>Se reparten entre longs y shorts según quién compró o vendió con más fuerza en esa hora.</li>' +
            '<li>Se les asignan apalancamientos típicos (5x, 10x, 20x, 25x, 50x y 100x) y se calcula a qué precio se liquidaría cada una. Ejemplo: un long a 10x se liquida cerca de un 9,5 % por debajo de su precio de entrada.</li>' +
            '<li>Si el precio ya pasó por un nivel, esas posiciones se dan por liquidadas y desaparecen del mapa. Cuando los contratos abiertos bajan, también se quitan posiciones cerradas, y las más viejas se van desvaneciendo.</li>' +
          '</ol>' +
          '<p>Los montos son aproximados: sirven para comparar las zonas entre sí, no como cifras exactas. Se actualiza solo cada 5 minutos mientras tienes abierta esta pestaña.</p>' +
        '</div></div></details>' +
        '<p class="lq-note">' + ICON.info + '<span>Es una estimación propia con datos públicos, no las órdenes reales de nadie: úsala como guía. Herramienta informativa, no es asesoría financiera.</span></p>' +
      '</div>' +
    '</section>' +
    '<section class="card ev-card" aria-labelledby="ev-title">' +
      '<div class="card-h">' +
        '<h2 id="ev-title">Eventos del mercado</h2>' +
        '<span class="sub">Fecha y hora de Ecuador</span>' +
        '<span class="grow"></span>' +
        '<div class="seg" id="ev-filter" role="group" aria-label="Qué eventos mostrar">' +
          '<button type="button" data-imp="2">Importantes</button><button type="button" data-imp="1">Todos</button>' +
        '</div>' +
      '</div>' +
      '<div class="card-b">' +
        '<div id="ev-next"></div>' +
        '<div id="ev-done"></div>' +
        '<h3 class="ev-sec">Próximos</h3>' +
        '<div id="ev-list"></div>' +
        '<div class="ev-more"><button type="button" class="btn sm" id="ev-more"></button></div>' +
        '<p class="ev-foot" id="ev-foot"></p>' +
      '</div>' +
    '</section>';
  main.appendChild(view);

  const fig = $('#lq-fig');
  const canvas = $('canvas', fig);
  const svg = $('svg', fig);
  const tip = $('.tip', fig);

  /* ---------- Cambiar de pestaña ---------- */
  const HASHES = { liq: '#liquidaciones', velas: '#velas' }; // la pestaña «Velas» está en js/velas.js
  const vistaDe = (h) => Object.keys(HASHES).find((k) => HASHES[k] === h) || 'port';
  const isLiq = () => document.body.dataset.view === 'liq';
  function setView(v, fromUser) {
    const on = v === 'liq';
    const cual = HASHES[v] ? v : 'port';
    document.body.dataset.view = cual;
    $$('[data-view]', nav).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === cual)));
    if (fromUser) {
      // Entrar al mapa o a las velas guarda un paso en el historial: el gesto de volver del iPhone o el botón atrás regresan al portafolio
      const url = location.pathname + location.search + (HASHES[cual] || '');
      const st = history.state || {};
      try {
        if (HASHES[cual]) history[st.ccLiq ? 'replaceState' : 'pushState']({ ccLiq: 1 }, '', url);
        else if (st.ccLiq) history.back();
        else history.replaceState(null, '', url);
      } catch (e) { /* sin historial */ }
      window.scrollTo(0, 0);
    }
    if (on) {
      renderEvents();
      if (!model || Date.now() - loadedAt > REFRESH) load();
      else requestAnimationFrame(draw);
    } else hideTip();
    window.dispatchEvent(new Event('cc:vista'));
  }
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) setView(b.dataset.view, true);
  });
  // Botón fijo abajo, siempre a la vista mientras ves el mapa
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'liq-back';
  backBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span>Mi portafolio</span>';
  backBtn.addEventListener('click', () => setView('port', true));
  document.body.appendChild(backBtn);
  window.addEventListener('hashchange', () => setView(vistaDe(location.hash)));

  /* ---------- Datos ---------- */
  async function getJSON(url, ms) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), ms || 15000) : 0;
    try {
      const r = await fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { if (tm) clearTimeout(tm); }
  }
  async function getCandles(endTime) {
    const a = await getJSON(FAPI + '/fapi/v1/klines?symbol=BTCUSDT&interval=1h&limit=' + (HIST_H + 1) + (endTime ? '&endTime=' + endTime : ''));
    return a.map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], tb: +k[9] })).filter((c) => isNum(c.c) && c.c > 0);
  }
  async function getBinanceOI() {
    const m = new Map();
    const add = (a) => { for (const x of a || []) { const v = +x.sumOpenInterest; if (isNum(v) && v > 0) m.set(+x.timestamp, v); } };
    const a = await getJSON(FAPI + '/futures/data/openInterestHist?symbol=BTCUSDT&period=1h&limit=500');
    add(a);
    if (a && a.length) {
      const first = Math.min.apply(null, a.map((x) => +x.timestamp));
      try { add(await getJSON(FAPI + '/futures/data/openInterestHist?symbol=BTCUSDT&period=1h&limit=500&endTime=' + (first - 1))); } catch (e) { /* solo 3 semanas */ }
    }
    return m;
  }
  async function getBybitOI(since) {
    const m = new Map();
    let end = Date.now();
    for (let p = 0; p < 5; p++) {
      const j = await getJSON(BYBIT + '/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=1h&limit=200&endTime=' + end);
      const list = (j && j.result && j.result.list) || [];
      if (!list.length) break;
      let oldest = Infinity;
      for (const x of list) {
        const t = +x.timestamp;
        const v = +x.openInterest;
        if (isNum(v) && v > 0) m.set(t, v);
        if (t < oldest) oldest = t;
      }
      if (oldest <= since) break;
      end = oldest - 1;
    }
    return m;
  }
  async function getLive() {
    const out = {};
    const [b, y] = await Promise.allSettled([
      getJSON(FAPI + '/fapi/v1/openInterest?symbol=BTCUSDT', 8000),
      getJSON(BYBIT + '/v5/market/tickers?category=linear&symbol=BTCUSDT', 8000),
    ]);
    if (b.status === 'fulfilled' && isNum(+b.value.openInterest)) out.binance = +b.value.openInterest;
    if (y.status === 'fulfilled') {
      const t = y.value && y.value.result && y.value.result.list && y.value.result.list[0];
      if (t && isNum(+t.openInterest)) out.bybit = +t.openInterest;
    }
    return out;
  }

  let model = null;
  let zonesNow = null;
  let loadedAt = 0;
  let loading = false;
  let failed = false;

  async function load() {
    if (loading) return;
    loading = true;
    if (!model) msg('Calculando el mapa con datos de Binance y Bybit…');
    fig.classList.add('loading');
    try {
      const candles = await getCandles();
      if (candles.length < 48) throw new Error('pocas velas');
      const since = candles[0].t;
      const [bi, by, live, pre] = await Promise.allSettled([getBinanceOI(), getBybitOI(since), getLive(), getCandles(since - 1)]);
      const oi = {};
      if (bi.status === 'fulfilled' && bi.value.size) oi.binance = bi.value;
      if (by.status === 'fulfilled' && by.value.size) oi.bybit = by.value;
      if (!Object.keys(oi).length) throw new Error('sin interés abierto');
      // Binance guarda el interés abierto de solo 30 días: el cálculo hora por hora empieza cuando hay datos de
      // todos los exchanges; lo de antes solo sirve para ubicar las posiciones que ya estaban abiertas.
      const first = Math.max(...Object.values(oi).map((mp) => Math.min(...mp.keys())));
      const main = candles.filter((c) => c.t >= first);
      const older = (pre.status === 'fulfilled' ? pre.value : []).concat(candles.filter((c) => c.t < first));
      const m = liq.build({ candles: main, pre: older, oi, live: live.status === 'fulfilled' ? live.value : {} }, { keep: Math.max(...PERIODS.map((p) => p.h)) + 1 });
      if (!m) throw new Error('sin datos');
      model = m;
      zonesNow = liq.zones(model, { range: 0.12, max: 3 });
      loadedAt = Date.now();
      failed = false;
      const old = fig.querySelector('.fig-msg');
      if (old) old.remove();
      renderNow();
      renderZones();
      draw();
    } catch (e) {
      console.warn('Mapa de liquidaciones:', e && e.message);
      failed = true;
      if (!model) msg('No se pudieron leer los datos de futuros (sin conexión o Binance no responde).', true);
      else renderNow();
    } finally {
      loading = false;
      fig.classList.remove('loading');
    }
  }
  function msg(text, retry) {
    let m = fig.querySelector('.fig-msg');
    if (!m) { m = document.createElement('div'); m.className = 'fig-msg'; fig.appendChild(m); }
    m.innerHTML = '<div><p>' + esc(text) + '</p>' + (retry ? '<p><button type="button" class="btn sm" data-lq="retry">Reintentar</button></p>' : '') + '</div>';
  }

  /* ---------- Resumen de ahora y zonas ---------- */
  function renderNow() {
    const el = $('#lq-now');
    if (!model) { el.innerHTML = ''; return; }
    const z = zonesNow;
    const src = model.used.map((x) => EX_NAME[x] || x).join(' y ');
    const tile = (lab, val, sub, cls) => '<div class="lq-tile' + (cls ? ' ' + cls : '') + '"><span>' + lab + '</span><b>' + val + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
    let read;
    const up = z.up5;
    const dn = z.dn5;
    if (up > dn * 1.3) read = 'En un rango de ±5 % hay <b>más por liquidar arriba (shorts)</b> que abajo.';
    else if (dn > up * 1.3) read = 'En un rango de ±5 % hay <b>más por liquidar abajo (longs)</b> que arriba.';
    else read = 'En un rango de ±5 % hay montos <b>parecidos</b> arriba y abajo.';
    const near = [...z.above, ...z.below].filter((q) => q.share >= 0.6).sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist))[0];
    if (near) read += ' La zona fuerte más cercana está en <b>' + px(near.lo) + ' – ' + px(near.hi) + '</b> (' + pctS(near.dist) + ', ' + (near.side === 'short' ? 'shorts' : 'longs') + ' ≈ ' + money(near.usd) + ').';
    el.innerHTML =
      '<div class="lq-tiles">' +
        tile('Precio de BTC ahora', px(model.price), 'Futuros de Binance') +
        tile('Shorts hasta +5 %', '≈ ' + money(z.up5), 'Se liquidarían si sube a ' + px(model.price * 1.05), 'is-s') +
        tile('Longs hasta −5 %', '≈ ' + money(z.dn5), 'Se liquidarían si baja a ' + px(model.price * 0.95), 'is-l') +
      '</div>' +
      '<p class="lq-read">' + read + '</p>' +
      '<p class="lq-upd">' + ICON.clock + '<span>Actualizado a las ' + hm(loadedAt) + ' con datos de ' + esc(src) + (failed ? ' · <b>no se pudo actualizar ahora; reintento en unos minutos</b>' : ' · se actualiza solo cada 5 min') + '</span></p>';
  }
  function renderZones() {
    const el = $('#lq-zones');
    if (!model) { el.innerHTML = ''; return; }
    const z = zonesNow;
    const rows = (list, side) => {
      if (!list.length) return '<p class="muted small">No se ven zonas fuertes en ±12 %.</p>';
      return '<table class="tbl lq-tbl"><thead><tr><th class="l">Zona de precio</th><th>Distancia</th><th>Monto aprox.</th><th class="l"><span class="sr-only">Fuerza</span></th></tr></thead><tbody>' +
        list.map((q) => '<tr><td class="l"><b>' + px(q.lo) + ' – ' + px(q.hi) + '</b></td><td>' + pctS(q.dist) + '</td><td>≈ ' + money(q.usd) + '</td>' +
          '<td class="l"><span class="lq-bar ' + (side === 'short' ? 'is-s' : 'is-l') + '" title="Fuerza relativa"><i style="width:' + Math.max(6, Math.round(q.share * 100)) + '%"></i></span></td></tr>').join('') +
        '</tbody></table>';
    };
    el.innerHTML =
      '<div class="lq-zcol"><h3><i class="sw sw-s" aria-hidden="true"></i>Zonas de shorts (arriba)</h3><p class="small muted">Si BTC sube hasta ahí, se liquidan shorts.</p>' + rows(z.above, 'short') + '</div>' +
      '<div class="lq-zcol"><h3><i class="sw sw-l" aria-hidden="true"></i>Zonas de longs (abajo)</h3><p class="small muted">Si BTC baja hasta ahí, se liquidan longs.</p>' + rows(z.below, 'long') + '</div>';
  }

  /* ---------- Colores del mapa de calor ---------- */
  // Rampas de un solo tono por lado (azul = longs, naranja = shorts) del sistema de gráficos: poco → mucho.
  // En claro va de pálido a oscuro; en oscuro, de oscuro a claro (lo intenso siempre resalta sobre el fondo).
  const RAMPS = {
    light: {
      l: [['#cce3fd', 0], ['#84b9f3', 0.3], ['#338ced', 0.62], ['#0f4a96', 1]],
      s: [['#fbd8c9', 0], ['#ed9f7d', 0.3], ['#dd6019', 0.62], ['#803101', 1]],
    },
    dark: {
      l: [['#0f4a96', 0], ['#2370cd', 0.35], ['#6aabf1', 0.7], ['#9dc8f7', 1]],
      s: [['#803101', 0], ['#b94a04', 0.35], ['#e88b62', 0.7], ['#f3b397', 1]],
    },
  };
  const s2l = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const l2s = (c) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255); };
  function toLab(hex) {
    const r = s2l(parseInt(hex.slice(1, 3), 16)); const g = s2l(parseInt(hex.slice(3, 5), 16)); const b = s2l(parseInt(hex.slice(5, 7), 16));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function fromLab(L, A, B) {
    const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
    const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
    const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3);
    return [l2s(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), l2s(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), l2s(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
  }
  const LUT = {};
  function lut(theme, side) {
    const k = theme + side;
    if (LUT[k]) return LUT[k];
    const stops = RAMPS[theme][side].map(([h, t]) => ({ t, lab: toLab(h) }));
    const out = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let a = stops[0];
      let b = stops[stops.length - 1];
      for (let q = 0; q < stops.length - 1; q++) if (t >= stops[q].t && t <= stops[q + 1].t) { a = stops[q]; b = stops[q + 1]; break; }
      const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
      const rgb = fromLab(a.lab[0] + (b.lab[0] - a.lab[0]) * f, a.lab[1] + (b.lab[1] - a.lab[1]) * f, a.lab[2] + (b.lab[2] - a.lab[2]) * f);
      out.set([rgb[0], rgb[1], rgb[2], Math.round(255 * Math.min(1, t / 0.22))], i * 4);
    }
    return (LUT[k] = out);
  }
  function isDark() {
    const t = document.documentElement.getAttribute('data-theme');
    if (t === 'dark' || t === 'light') return t === 'dark';
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }

  /* ---------- Dibujo ---------- */
  let geo = null;
  let cursor = null; // { k, j } con el teclado
  const off = document.createElement('canvas');

  function draw() {
    if (!model || !isLiq()) return;
    const W = fig.clientWidth;
    const H = fig.clientHeight;
    if (!W || !H) return;
    const m = model;
    const per = period();
    const n = Math.min(per.h + 1, m.keep);
    const i0 = m.keep - n;
    // Rango de precios visible: lo que recorrió BTC en el periodo, con margen para ver las zonas cercanas.
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = i0; i < m.keep; i++) { if (m.l[i] < lo) lo = m.l[i]; if (m.h[i] > hi) hi = m.h[i]; }
    const pad = Math.max((hi - lo) * 0.35, m.price * 0.035);
    lo = Math.max(m.pMin, lo - pad);
    hi = Math.min(m.pMin + m.nB * m.step, hi + pad);
    const jLo = Math.max(0, Math.floor((lo - m.pMin) / m.step));
    const jHi = Math.min(m.nB, Math.ceil((hi - m.pMin) / m.step));
    const rows = jHi - jLo;
    const pLo = m.pMin + jLo * m.step;
    const pHi = m.pMin + jHi * m.step;
    const narrow = W < 560;
    const axisW = narrow ? 60 : 74;
    const profW = narrow ? 46 : 92;
    const gap = 6;
    const padT = 8;
    const padB = 24;
    const x0 = 0;
    const x1 = W - axisW - profW - gap;
    const px0 = x1 + gap;
    const px1 = px0 + profW;
    const y0 = padT;
    const y1 = H - padB;
    const y = (p) => y1 - ((p - pLo) / (pHi - pLo)) * (y1 - y0);
    const cw = (x1 - x0) / n;
    geo = { m, n, i0, jLo, jHi, pLo, pHi, x0, x1, px0, px1, y0, y1, cw, y, W, H };

    // 1) Mapa de calor (una celda por hora y franja de precio), con la escala en el percentil 98.
    const vals = [];
    for (let k = 0; k < n; k++) {
      const base = (i0 + k) * m.nB;
      for (let j = jLo; j < jHi; j++) { const v = Math.max(m.colL[base + j], m.colS[base + j]); if (v > 0) vals.push(v); }
    }
    vals.sort((a, b) => a - b);
    const vref = vals.length ? vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.99))] : 1;
    geo.vref = vref;
    const theme = isDark() ? 'dark' : 'light';
    const LS = lut(theme, 's');
    const LL = lut(theme, 'l');
    off.width = n;
    off.height = rows;
    const octx = off.getContext('2d');
    const img = octx.createImageData(n, rows);
    const d = img.data;
    for (let k = 0; k < n; k++) {
      const base = (i0 + k) * m.nB;
      for (let r = 0; r < rows; r++) {
        const j = jHi - 1 - r;
        const vl = m.colL[base + j];
        const vs = m.colS[base + j];
        const v = vs >= vl ? vs : vl;
        if (!(v > vref * 0.02)) continue;
        const t = Math.min(1, Math.pow(v / vref, 0.8));
        const i = Math.round(t * 255) * 4;
        const src = vs >= vl ? LS : LL;
        const o = (r * n + k) * 4;
        d[o] = src[i]; d[o + 1] = src[i + 1]; d[o + 2] = src[i + 2]; d[o + 3] = src[i + 3];
      }
    }
    octx.putImageData(img, 0, 0);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, 0, 0, n, rows, x0, y(pHi), x1 - x0, y(pLo) - y(pHi));
    ctx.restore();

    // 2) Encima, en SVG: ejes, precio, perfil de ahora y precio actual.
    const f1 = (v) => v.toFixed(1);
    let s = '';
    // Perfil de la derecha: lo que queda por liquidar ahora en cada franja.
    const binPx = (y1 - y0) / rows;
    const g = Math.max(1, Math.ceil(2.6 / binPx));
    const bars = [];
    let pmax = 0;
    for (let j = jLo; j < jHi; j += g) {
      let vl = 0;
      let vs = 0;
      for (let q = j; q < Math.min(jHi, j + g); q++) { vl += m.L[q]; vs += m.S[q]; }
      const side = vs >= vl ? 's' : 'l';
      const v = Math.max(vl, vs);
      if (v > pmax) pmax = v;
      bars.push({ j, side, v });
    }
    s += '<rect x="' + f1(px0) + '" y="' + y0 + '" width="' + profW + '" height="' + f1(y1 - y0) + '" rx="4" fill="var(--panel-2)"/>';
    if (pmax > 0) {
      for (const b of bars) {
        if (!(b.v > pmax * 0.01)) continue;
        const top = y(m.pMin + Math.min(jHi, b.j + g) * m.step);
        const bot = y(m.pMin + b.j * m.step);
        const w = Math.max(1, (b.v / pmax) * (profW - 4));
        s += '<rect x="' + f1(px0 + 2) + '" y="' + f1(top + 0.5) + '" width="' + f1(w) + '" height="' + f1(Math.max(1, bot - top - 1)) + '" fill="var(--lq-' + b.side + ')"/>';
      }
    }
    s += '<text x="' + f1(px0 + profW / 2) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="var(--ink-2)">Ahora</text>';
    // Eje de precios (derecha)
    const yNow = y(m.price);
    const { ticks, step } = charts.niceTicks(pLo, pHi, narrow ? 5 : 7);
    for (const tk of ticks) {
      const ty = y(tk);
      if (ty < y0 + 4 || ty > y1 - 4) continue;
      s += '<line x1="' + f1(px1) + '" x2="' + f1(px1 + 4) + '" y1="' + f1(ty) + '" y2="' + f1(ty) + '" stroke="var(--line-2)"/>';
      if (Math.abs(ty - yNow) > 14) s += '<text x="' + f1(px1 + 7) + '" y="' + f1(ty) + '" dy="0.35em" font-size="11" fill="var(--ink-2)">' + esc(axisPrice(tk, step)) + '</text>';
    }
    // Eje de tiempo
    s += timeAxis(m, i0, n, x0, cw, H, per, narrow);
    // Precio de BTC hora por hora (línea con aro del color del fondo para que se lea sobre el calor)
    let path = '';
    for (let k = 0; k < n; k++) path += (k ? 'L' : 'M') + f1(x0 + cw * (k + 0.5)) + ' ' + f1(y(m.c[i0 + k]));
    s += '<path d="' + path + '" fill="none" stroke="var(--panel)" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>';
    s += '<path d="' + path + '" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>';
    // Precio actual
    s += '<line x1="' + f1(x0) + '" x2="' + f1(px1) + '" y1="' + f1(yNow) + '" y2="' + f1(yNow) + '" stroke="var(--ink)" stroke-width="1" stroke-dasharray="3 4" opacity="0.7"/>';
    s += '<circle cx="' + f1(x0 + cw * (n - 0.5)) + '" cy="' + f1(yNow) + '" r="4" fill="var(--ink)" stroke="var(--panel)" stroke-width="2"/>';
    const lab = px(m.price);
    const pw = Math.min(axisW - 2, lab.length * 6.9 + 10);
    s += '<rect x="' + f1(px1 + 2) + '" y="' + f1(yNow - 10) + '" width="' + f1(pw) + '" height="20" rx="5" fill="var(--accent)"/>';
    s += '<text x="' + f1(px1 + 2 + pw / 2) + '" y="' + f1(yNow) + '" dy="0.35em" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--accent-ink)">' + esc(lab) + '</text>';
    // Etiquetas directas: qué lado es cada uno
    s += sideLabel(x0 + 8, y0 + 8, 'Shorts', 's');
    s += sideLabel(x0 + 8, y1 - 26, 'Longs', 'l');
    s += '<g class="lq-cross"></g>';
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = s;
    fig.setAttribute('aria-label', 'Mapa de calor de liquidaciones estimadas de BTC, ' + per.label + '. Precio actual ' + px(m.price) +
      '. Shorts por liquidar hasta +5 %: ' + money(zonesNow.up5) + '. Longs hasta −5 %: ' + money(zonesNow.dn5) + '. Las zonas principales están en la tabla de abajo.');
    if (cursor) showAt(cursor.k, cursor.j);
  }
  function sideLabel(x, yy, text, side) {
    const w = text.length * 6.6 + 14;
    return '<g><rect x="' + x + '" y="' + yy + '" width="' + w.toFixed(1) + '" height="19" rx="6" fill="var(--panel)" opacity="0.92"/>' +
      '<rect x="' + (x + 6) + '" y="' + (yy + 6) + '" width="7" height="7" rx="2" fill="var(--lq-' + side + ')"/>' +
      '<text x="' + (x + 17) + '" y="' + (yy + 9.5) + '" dy="0.35em" font-size="11" font-weight="650" fill="var(--ink)">' + esc(text) + '</text></g>';
  }
  function axisPrice(p, step) {
    const d = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step)));
    return '$' + nf(d, d).format(p);
  }
  function timeAxis(m, i0, n, x0, cw, H, per, narrow) {
    let s = '';
    const minGap = narrow ? 64 : 84;
    let lastX = -Infinity;
    for (let k = 0; k < n; k++) {
      const t = m.t[i0 + k];
      const dt = new Date(t);
      const h = dt.getHours();
      let lab = null;
      if (per.h <= 24) { if (h % (narrow ? 6 : 4) === 0) lab = hm(t); }
      else if (h === 0) lab = dtf('wd', { weekday: 'short', day: 'numeric' }).format(t).replace('.', '');
      if (!lab) continue;
      const x = x0 + cw * (k + 0.5);
      if (x - lastX < minGap || x < 20) continue;
      lastX = x;
      s += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + (H - 24) + '" y2="' + (H - 20) + '" stroke="var(--line-2)"/>';
      s += '<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="var(--ink-2)">' + esc(lab) + '</text>';
    }
    return s;
  }

  /* ---------- Detalle al pasar el mouse / tocar / teclado ---------- */
  function hideTip() {
    tip.hidden = true;
    const c = svg.querySelector('.lq-cross');
    if (c) c.innerHTML = '';
  }
  function showAt(k, j) {
    if (!geo) return;
    const G = geo;
    const m = G.m;
    k = Math.max(0, Math.min(G.n - 1, k));
    j = Math.max(G.jLo, Math.min(G.jHi - 1, j));
    cursor = cursor ? { k, j } : cursor;
    const i = G.i0 + k;
    const vl = m.colL[i * m.nB + j];
    const vs = m.colS[i * m.nB + j];
    const pa = m.pMin + j * m.step;
    const cx = G.x0 + G.cw * (k + 0.5);
    const cy = G.y(pa + m.step / 2);
    let h = '<span>' + esc(wdh(m.t[i])) + '</span>';
    h += '<span>Precio ' + px(pa) + ' – ' + px(pa + m.step) + '</span>';
    const v = Math.max(vl, vs);
    const last = k === G.n - 1;
    if (v > G.vref * 0.02) {
      h += '<b>' + (vs >= vl ? 'Shorts' : 'Longs') + ' ≈ ' + money(v) + '</b><span>' +
        (last ? (vs >= vl ? 'se liquidarían si BTC sube hasta aquí' : 'se liquidarían si BTC baja hasta aquí') : 'por liquidar a esa hora') + '</span>';
    } else h += '<b>Casi nada por liquidar</b>';
    h += '<span>' + (last ? 'BTC ahora: ' : 'BTC esa hora: ') + px(m.c[i]) + '</span>';
    placeTip(h, cx, cy);
    cross(cx, cy, true);
  }
  function showProfile(p) {
    const G = geo;
    const m = G.m;
    const up = p >= m.price;
    const cum = liq.cumulative(m, p);
    const dist = (p - m.price) / m.price;
    const h = '<span>Si BTC ' + (up ? 'sube' : 'baja') + ' a ' + px(p) + ' (' + pctS(dist) + ')</span>' +
      '<b>≈ ' + money(cum) + '</b><span>en ' + (up ? 'shorts' : 'longs') + ' liquidados en el camino</span>';
    placeTip(h, G.px0, G.y(p));
    cross(G.px0, G.y(p), false);
  }
  function placeTip(html, x, yy) {
    tip.innerHTML = html;
    tip.hidden = false;
    const W = fig.clientWidth;
    const H = fig.clientHeight;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let tx = x + 14;
    if (tx + tw > W - 4) tx = x - tw - 14;
    tx = Math.max(4, tx);
    let ty = yy - th - 12;
    if (ty < 4) ty = Math.min(H - th - 4, yy + 14);
    tip.style.left = tx + 'px';
    tip.style.top = ty + 'px';
  }
  function cross(x, yy, vertical) {
    const c = svg.querySelector('.lq-cross');
    if (!c || !geo) return;
    const G = geo;
    let s = '<line x1="' + G.x0 + '" x2="' + G.px1 + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--ink)" stroke-width="1" opacity="0.55"/>';
    if (vertical) s += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + G.y0 + '" y2="' + G.y1 + '" stroke="var(--ink)" stroke-width="1" opacity="0.55"/>';
    c.innerHTML = s;
  }
  function pointAt(e) {
    if (!geo) return;
    const r = fig.getBoundingClientRect();
    const x = e.clientX - r.left;
    const yy = e.clientY - r.top;
    const G = geo;
    if (yy < G.y0 || yy > G.y1) { hideTip(); return; }
    const p = G.pLo + ((G.y1 - yy) / (G.y1 - G.y0)) * (G.pHi - G.pLo);
    if (x >= G.px0 - 2) { showProfile(p); return; }
    if (x < G.x0 || x > G.x1) { hideTip(); return; }
    const k = Math.floor((x - G.x0) / G.cw);
    const j = Math.floor((p - G.m.pMin) / G.m.step);
    showAt(k, j);
  }
  fig.addEventListener('pointermove', pointAt);
  fig.addEventListener('pointerdown', pointAt);
  fig.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(); });
  document.addEventListener('pointerdown', (e) => { if (!fig.contains(e.target)) hideTip(); });
  fig.addEventListener('keydown', (e) => {
    if (!geo) return;
    const G = geo;
    const keys = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (e.key === 'Escape') { cursor = null; hideTip(); return; }
    const mv = keys[e.key];
    if (!mv) return;
    e.preventDefault();
    if (!cursor) cursor = { k: G.n - 1, j: Math.floor((G.m.price - G.m.pMin) / G.m.step) };
    const big = e.shiftKey ? 5 : 1;
    cursor = { k: cursor.k + mv[0] * big, j: cursor.j + mv[1] * big };
    showAt(cursor.k, cursor.j);
  });
  fig.addEventListener('blur', () => { cursor = null; hideTip(); });

  /* ---------- Calendario de eventos ---------- */
  const evState = { more: false, doneMore: false };
  const impTxt = ['', 'Baja', 'Media', 'Alta'];
  const impBadge = (n) => '<span class="imp imp-' + n + '" title="Importancia ' + impTxt[n].toLowerCase() + '"><i></i><i></i><i></i><em>' + impTxt[n] + '</em></span>';
  /* ---------- Ya salieron: qué resultado dio y cómo reaccionó BTC ---------- */
  const RES_URL = 'data/resultados.json';
  const RES_KEY = 'cc:ev-res:v1';
  const RX_KEY = 'cc:ev-rx:v1';
  const SPOT = ['https://data-api.binance.vision', 'https://api.binance.com'];
  const DONE_DAYS = 45;
  const DONE_FIRST = 2;
  const readLS = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } };
  let results = readLS(RES_KEY, null);
  let resAt = 0;
  let resBusy = false;
  const rxDone = readLS(RX_KEY, {}); // reacciones ya completas (24 h): no se vuelven a pedir
  const rxMem = {};
  const active = () => isLiq() && !document.hidden;
  let rT = 0;
  const later = () => { clearTimeout(rT); rT = setTimeout(renderEvents, 60); };

  async function loadResults() {
    if (resBusy) return;
    resBusy = true;
    resAt = Date.now();
    try {
      const r = await fetch(RES_URL, { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j && j.items && typeof j.items === 'object') {
        results = j;
        try { localStorage.setItem(RES_KEY, JSON.stringify(j)); } catch (e) { /* sin espacio */ }
      }
    } catch (e) { /* sin conexión: queda el último que se bajó */ } finally {
      resBusy = false;
      later();
    }
  }
  async function spotKlines(ts) {
    const q = '/api/v3/klines?symbol=BTCUSDT&interval=5m&startTime=' + (ts - 5 * 60000) + '&limit=300';
    let last;
    for (const b of SPOT) {
      try { return await getJSON(b + q, 15000); } catch (e) { last = e; }
    }
    throw last;
  }
  function saveRx() {
    const ks = Object.keys(rxDone).sort((a, b) => (rxDone[b].ts || 0) - (rxDone[a].ts || 0));
    for (const k of ks.slice(80)) delete rxDone[k];
    try { localStorage.setItem(RX_KEY, JSON.stringify(rxDone)); } catch (e) { /* sin espacio */ }
  }
  async function loadRx(e, m) {
    m.busy = true;
    try {
      const k = await spotKlines(e.ts);
      const now = Date.now();
      const rx = impact.reaction(k, e.ts, now);
      m.rx = rx;
      m.err = !rx && now - e.ts > 15 * 60000; // recién salido: la primera vela puede tardar un momento
      // Completa (o ya pasó más de un día y no va a mejorar): se guarda y no se vuelve a pedir
      if (rx && (rx.done || now - e.ts > 25 * HOUR)) { rxDone[e.key] = rx; saveRx(); }
    } catch (err) { m.err = true; } finally {
      m.at = Date.now();
      m.busy = false;
      later();
    }
  }
  // Reacción de BTC a un evento: la guardada si ya está completa; si no, la pide (cada 1 min el primer día).
  function rxOf(e, now) {
    const done = rxDone[e.key];
    if (done && done.ts === e.ts) return done;
    const m = rxMem[e.key] || (rxMem[e.key] = { at: 0, busy: false, rx: null, err: false });
    if (m.rx && m.rx.ts !== e.ts && !m.busy) { m.rx = null; m.at = 0; } // la hora cambió (salió otro día): se vuelve a medir
    const wait = now - e.ts < 26 * HOUR ? 60000 : 10 * 60000;
    if (active() && !m.busy && now - m.at > wait) loadRx(e, m);
    return m.rx;
  }
  const pct1 = (p) => { const r = Math.round(p * 10) / 10; return (r > 0 ? '+' : r < 0 ? '−' : '') + nf(1, 1).format(Math.abs(r)) + ' %'; };
  const rxChip = (label, p, cls) => '<span class="rx ' + (Math.round(p * 10) > 0 ? 'up' : Math.round(p * 10) < 0 ? 'down' : 'flat') + (cls ? ' ' + cls : '') + '">' + esc(label) + ' <b>' + pct1(p) + '</b></span>';
  const BIAS_ICON = { pos: '▲', neg: '▼', mixed: '◆', neutral: '●' };
  const shortDay = (ts) => dtf('sd', { day: 'numeric', month: 'short', timeZone: events.TZ_EC }).format(ts).replace(/\./g, '');

  function renderDone(now, minImp) {
    const box = $('#ev-done');
    if (!impact) { box.innerHTML = ''; return; }
    if (active() && Date.now() - resAt > 5 * 60000) loadResults();
    const all = events.recent(now, { days: DONE_DAYS, minImp });
    if (!all.length) { box.innerHTML = ''; return; }
    const list = evState.doneMore ? all : all.slice(0, DONE_FIRST);
    const opt = { nf: (x, d) => nf(d, d).format(x) };
    let h = '<h3 class="ev-sec">Ya salieron <small>qué resultado dio y cómo reaccionó BTC</small></h3><ul class="ev-list ev-done">';
    for (const e of list) {
      const item = results && results.items ? results.items[e.key] : null;
      const d = impact.describe(e.type, item, opt);
      // Si el dato salió otro día (p. ej. atrasado por un cierre del gobierno), la reacción se mide desde cuándo salió
      // de verdad (at); si no se sabe (late), no se mide: la de la fecha prevista no tendría nada que ver.
      const at = item && typeof item.at === 'string' ? Date.parse(item.at) : NaN;
      const ee = isFinite(at) ? Object.assign({}, e, { ts: at }) : e;
      const noRx = !!(item && item.late === true);
      const rx = noRx ? null : rxOf(ee, now);
      const dl = events.dayLabel(e.ts, now);
      let res;
      if (d) {
        res = (d.lines.length ? '<p class="ev-r"><b>Qué salió:</b> ' + esc(d.lines.join(' ')) + '</p>' : '') +
          (d.why ? '<p class="ev-r ev-why"><b>Para BTC:</b> ' + esc(d.why) + '</p>' : '');
      } else {
        // Los resultados se cargan solos (tools/resultados.js, cada 15 min en GitHub) poco después de que sale el dato.
        const soon = e.type !== 'opex' && now - e.ts < 12 * 3600000;
        res = '<p class="ev-r ev-pend">' + (resBusy && !results ? 'Cargando el resultado…' : soon ? 'El resultado aparece aquí solo, normalmente menos de una hora después de que sale el dato.' : 'No hay resultado cargado para este dato.') + '</p>';
      }
      let rxh;
      if (rx) {
        const chips = rx.at.filter((a) => a.pct != null).map((a) => rxChip(a.label, a.pct)).join('');
        const live = rx.live ? rxChip('Ahora (' + events.until(ee.ts, now).replace(/^hace /, '') + ')', rx.live.pct, 'live') : '';
        rxh = '<div class="ev-rx"><span class="rx-l">BTC desde ' + px(rx.base) + ':</span>' + chips + live + '</div>';
        const v = impact.verdict(d ? d.bias : null, rx, opt);
        if (v) rxh += '<p class="ev-r ev-verdict">' + esc(v) + '</p>';
      } else if (noRx) {
        rxh = '<div class="ev-rx"><span class="rx-l">No se mide la reacción de BTC: no se sabe a qué hora salió este dato.</span></div>';
      } else {
        const m = rxMem[e.key];
        rxh = '<div class="ev-rx"><span class="rx-l">' + (m && m.err ? 'No se pudo leer el precio de BTC de ese momento; reintento en un rato.' : 'Leyendo cómo reaccionó BTC…') + '</span></div>';
      }
      const tag = d && d.bias ? '<span class="bias b-' + d.bias + '"><i aria-hidden="true">' + BIAS_ICON[d.bias] + '</i>' + esc(d.label) + '</span>' : '';
      h += '<li class="ev done" data-imp="' + e.imp + '" data-id="' + esc(e.id) + '">' +
        '<div class="ev-time"><b>' + events.time(e.ts) + '</b><small>' + esc(dl.rel || shortDay(e.ts)) + '</small></div>' +
        '<div class="ev-body"><div class="ev-t"><span class="ev-name">' + esc(e.name) + '</span>' + impBadge(e.imp) + tag + '</div>' +
        '<div class="ev-sub">' + esc([dl.long, events.until(e.ts, now), e.sub].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="ev-res">' + res + rxh + '</div>' +
        '<details class="ev-what"><summary>¿Por qué importa?</summary><p>' + esc(e.what) + '</p>' +
        '<p class="ev-src">Fuente: <a href="' + esc(e.src.url) + '" target="_blank" rel="noopener">' + esc(e.src.name) + '</a>' +
        (d && d.src ? ' · <a href="' + esc(d.src) + '" target="_blank" rel="noopener">ver el dato oficial</a>' : '') + '</p></details></div></li>';
    }
    h += '</ul><p class="ev-note">Lo de los primeros 15 min y la primera hora es lo que más se debe al dato; a las 24 h ya pesan muchas otras noticias. El precio de BTC es el de Binance (BTC/USDT).</p>';
    if (all.length > DONE_FIRST) h += '<div class="ev-more"><button type="button" class="btn sm" id="ev-done-more">' + (evState.doneMore ? 'Ver solo los últimos' : 'Ver más resultados (' + all.length + ')') + '</button></div>';
    const open = new Set($$('.ev details[open]', box).map((x) => x.closest('.ev').dataset.id));
    box.innerHTML = h;
    if (open.size) $$('.ev', box).forEach((li) => { if (open.has(li.dataset.id)) { const x = $('details', li); if (x) x.open = true; } });
  }

  function renderEvents() {
    const now = Date.now();
    const minImp = prefs.evAll ? 1 : 2;
    $$('#ev-filter [data-imp]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.imp === minImp)));
    const days = evState.more ? 400 : 35;
    const list = events.upcoming(now, { days, minImp, keepPastMs: 0 });
    renderDone(now, minImp);
    // Lo próximo importante (alta)
    const next = events.upcoming(now, { days: 400, minImp: 3, keepPastMs: 0 })[0];
    const nx = $('#ev-next');
    if (next) {
      const dl = events.dayLabel(next.ts, now);
      nx.innerHTML = '<div class="ev-hero">' + ICON.cal + '<div><span>Lo próximo importante</span><b>' + esc(next.name) + '</b>' +
        '<small>' + esc((dl.rel ? dl.rel + ', ' : '') + dl.long.charAt(0).toLowerCase() + dl.long.slice(1)) + ' a las ' + events.time(next.ts) + ' · <strong>' + esc(events.until(next.ts, now)) + '</strong></small></div></div>';
    } else nx.innerHTML = '';
    // Lista por día
    let h = '';
    let day = '';
    if (!list.length) h = '<p class="muted">No hay eventos en este periodo.</p>';
    for (const e of list) {
      const dl = events.dayLabel(e.ts, now);
      if (dl.k !== day) {
        if (day) h += '</ul>';
        day = dl.k;
        h += '<h3 class="ev-day">' + (dl.rel ? '<span class="ev-rel">' + dl.rel + '</span>' : '') + esc(dl.long) + '</h3><ul class="ev-list">';
      }
      const past = e.ts <= now;
      const sub = [e.sub];
      if (e.extra) sub.push(e.extra.label + ' a las ' + events.time(e.extra.ts));
      h += '<li class="ev' + (past ? ' past' : '') + '" data-imp="' + e.imp + '" data-id="' + esc(e.id) + '">' +
        '<div class="ev-time"><b>' + events.time(e.ts) + '</b><small>' + esc(past ? 'ya salió' : events.until(e.ts, now)) + '</small></div>' +
        '<div class="ev-body"><div class="ev-t"><span class="ev-name">' + esc(e.name) + '</span>' + impBadge(e.imp) + '</div>' +
        '<div class="ev-sub">' + esc(sub.filter(Boolean).join(' · ')) + '</div>' +
        '<details class="ev-what"><summary>¿Por qué importa?</summary><p>' + esc(e.what) + '</p>' +
        '<p class="ev-src">Fuente: <a href="' + esc(e.src.url) + '" target="_blank" rel="noopener">' + esc(e.src.name) + '</a></p></details></div></li>';
    }
    if (day) h += '</ul>';
    const listEl = $('#ev-list');
    // Conserva abiertos los «¿Por qué importa?» que se abrieron (la lista se repinta cada 30 s)
    const open = new Set($$('.ev details[open]', listEl).map((d) => d.closest('.ev').dataset.id));
    listEl.innerHTML = h;
    if (open.size) $$('.ev', listEl).forEach((li) => { if (open.has(li.dataset.id)) { const d = $('details', li); if (d) d.open = true; } });
    $('#ev-more').textContent = evState.more ? 'Ver solo el próximo mes' : 'Ver los próximos meses';
    const covers = Date.parse(events.COVERS_UNTIL + 'T00:00:00Z');
    $('#ev-foot').innerHTML =
      'Fechas oficiales de la <a href="' + events.SRC.fed.url + '" target="_blank" rel="noopener">Reserva Federal</a>, el <a href="' + events.SRC.bls.url + '" target="_blank" rel="noopener">BLS</a> y el <a href="' + events.SRC.bea.url + '" target="_blank" rel="noopener">BEA</a> de EE. UU., revisadas el 8 de diciembre de 2026 (cargadas hasta diciembre de 2027). Las opciones de BTC siguen la regla de Deribit: último viernes del mes, 08:00 UTC. ' +
      'Ecuador no cambia de hora y EE. UU. sí: de marzo a noviembre estos datos salen una hora antes aquí (ya está calculado). Las fechas pueden cambiar: si una es clave para ti, confírmala en la fuente.' +
      (now > covers - 60 * 86400000 ? ' <b>El calendario se está quedando sin fechas: hay que cargar las del próximo año.</b>' : '');
  }
  $('#ev-filter').addEventListener('click', (e) => {
    const b = e.target.closest('[data-imp]');
    if (!b) return;
    setPref('evAll', b.dataset.imp === '1');
    renderEvents();
  });
  $('#ev-more').addEventListener('click', () => { evState.more = !evState.more; renderEvents(); });
  $('#ev-done').addEventListener('click', (e) => { if (e.target.closest('#ev-done-more')) { evState.doneMore = !evState.doneMore; renderEvents(); } });

  /* ---------- Controles y actualización ---------- */
  function renderPer() { $$('#lq-per [data-per]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.per === period().id))); }
  $('#lq-per').addEventListener('click', (e) => {
    const b = e.target.closest('[data-per]');
    if (!b) return;
    setPref('per', b.dataset.per);
    renderPer();
    cursor = null;
    hideTip();
    draw();
  });
  fig.addEventListener('click', (e) => { if (e.target.closest('[data-lq="retry"]')) load(); });
  const rb = $('#btn-refresh');
  if (rb) rb.addEventListener('click', () => { if (isLiq()) load(); });
  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
  if (typeof ResizeObserver === 'function') new ResizeObserver(redraw).observe(fig);
  else window.addEventListener('resize', redraw);
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) { try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw); } catch (e) { /* navegadores viejos */ } }
  setInterval(() => {
    if (!isLiq() || document.hidden) return;
    renderEvents();
    if (Date.now() - loadedAt > REFRESH) load();
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && isLiq()) { renderEvents(); if (Date.now() - loadedAt > REFRESH) load(); } });

  renderPer();
  setView(vistaDe(location.hash));
  CC.mercado = { load, draw, setView, get model() { return model; } };
})(window.CC = window.CC || {});
