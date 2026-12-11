/* Interfaz: resumen, posiciones, mínimos/máximos, movimientos, formularios y detalle. */
(function (CC) {
  'use strict';
  const { fmt, calc, coins, store, market, charts, study } = CC;
  const esc = charts.esc;
  const isNum = calc.isNum;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ---------------- Iconos ---------------- */
  const P = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICON = {
    plus: P('<path d="M12 5v14M5 12h14"/>'),
    minus: P('<path d="M5 12h14"/>'),
    pencil: P('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>'),
    trash: P('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    x: P('<path d="M6 6l12 12M18 6L6 18"/>'),
    back: P('<path d="M15 5l-7 7 7 7"/>'),
    eye: P('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff: P('<path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
    sun: P('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    moon: P('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    refresh: P('<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>'),
    gear: P('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
    download: P('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'),
    upload: P('<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>'),
    copy: P('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
    table: P('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>'),
    bell: P('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
    check: P('<path d="M20 6L9 17l-5-5"/>'),
    target: P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
    list: P('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
    cloud: P('<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 9.5a4.3 4.3 0 0 1-1 8.5H7z"/>'),
    cloudOk: P('<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 9.5a4.3 4.3 0 0 1-1 8.5H7z"/><path d="M9.5 13.2l2 2 3.6-3.8"/>'),
    cloudOff: P('<path d="M3 3l18 18"/><path d="M7 18a5 5 0 0 1-1.6-9.7M9.6 6.3A6 6 0 0 1 19 9.5a4.3 4.3 0 0 1 1.6 7.4M17 18H7"/>'),
    install: P('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 7v6M9 10.5l3 3 3-3M8 20h8M12 16v4"/>'),
    eyePlus: P('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><path d="M12 9v6M9 12h6"/>'),
    info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    candles: P('<path d="M7 3v4M7 17v4M17 2v3M17 15v7"/><rect x="4.5" y="7" width="5" height="10" rx="1"/><rect x="14.5" y="5" width="5" height="10" rx="1"/>'),
  };

  /* ---------------- Logos de monedas ---------------- */
  const failedImg = new Set();
  function hue(sym) { let h = 7; for (const ch of sym) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
  function badge(sym) { return '<span class="badge" style="background:hsl(' + hue(sym) + ' 55% 40%)" aria-hidden="true">' + esc(sym.slice(0, 4)) + '</span>'; }
  function coinImg(sym, img) {
    const meta = store.coinMeta(sym);
    const m = market.get(sym);
    const src = img || meta.img || (m && m.img) || '';
    if (!src || failedImg.has(src) || !/^https:\/\//.test(src)) return badge(sym);
    return '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-sym="' + esc(sym) + '">';
  }
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && t.dataset.sym) { failedImg.add(t.getAttribute('src')); t.outerHTML = badge(t.dataset.sym); }
  }, true);
  function coinCell(sym, sub, extra) {
    const meta = store.coinMeta(sym);
    return '<div class="coin">' + coinImg(sym) + '<div class="nm"><b>' + esc(sym) + (extra || '') + '</b><span>' + esc(sub == null ? meta.name : sub) + '</span></div></div>';
  }

  /* ---------------- Valores en vivo ----------------
     Cada celda que cambia con el precio lleva data-k. paintLive() las actualiza sin redibujar. */
  let snap = null;
  function makeSnap() {
    const st = store.state;
    const rows = new Map();
    for (const sym of store.tracked()) {
      const q = market.quote(sym) || {};
      const per = market.periods(sym);
      const pos = st.positions[sym];
      const m = pos ? calc.positionMetrics(pos, q.price) : null;
      rows.set(sym, { sym, q, per, pos, m });
    }
    const T = calc.totals(st, (sym) => { const r = rows.get(sym); return r ? { price: r.q.price, dayOpen: r.q.dayOpen } : null; });
    for (const r of rows.values()) {
      r.w = r.m && isNum(r.m.value) && T.total > 0 ? r.m.value / T.total : NaN;
      r.day = r.m && isNum(r.q.dayOpen) && isNum(r.q.price) ? r.pos.qty * (r.q.price - r.q.dayOpen) : NaN;
      r.dayPct = isNum(r.q.dayOpen) && r.q.dayOpen > 0 && isNum(r.q.price) ? r.q.price / r.q.dayOpen - 1 : NaN;
    }
    snap = { T, rows };
    return snap;
  }

  const D = (x) => fmt.dir(x, 1e-7);
  function lv(key) {
    const s = snap || makeSnap();
    const T = s.T;
    const parts = key.split('|');
    const f = parts[0];
    if (parts.length === 1) switch (f) {
      case 'total': return { t: fmt.usd(T.total) };
      case 'cryptoVal': return { t: fmt.usd(T.value) };
      case 'invested': return { t: fmt.usd(T.invested) };
      // US$ en Inversión = lo invertido en cripto + disponible = valor de hoy + pérdida (− ganancia)
      case 'inInv': return { t: fmt.usd(T.invested + T.cash) };
      case 'inInvSub': {
        if (!T.count || T.missing.length) return { t: 'Cripto ' + fmt.usd(T.invested) + ' + disponible ' + fmt.usd(T.cash) };
        const loss = T.pnl < 0;
        return { t: 'Hoy ' + fmt.usd(T.total) + (loss ? ' + pérdida ' : ' − ganancia ') + fmt.usd(Math.abs(T.pnl)) };
      }
      case 'cash': return { t: fmt.usd(T.cash) };
      case 'npos': return { t: T.count ? 'En ' + T.count + (T.count === 1 ? ' moneda' : ' monedas') + (T.missing.length ? ' · sin precio: ' + T.missing.join(', ') : '') : 'Sin posiciones' };
      case 'pnl': return T.count ? { t: fmt.usd(T.pnl, { sign: true }), c: D(T.pnl) } : { t: '$0.00', c: '' };
      case 'pnlPct': return T.count ? { t: fmt.pct(T.pnlPct), c: D(T.pnlPct) } : { t: '—', c: '' };
      case 'realized': return { t: fmt.usd(T.realized, { sign: true }), c: D(T.realized) };
      case 'dayTot': return T.dayBase > 0 ? { t: fmt.usd(T.dayPnl, { sign: true }), c: D(T.dayPnl) } : { t: '—', c: '' };
      case 'dayTotPct': return T.dayBase > 0 ? { t: fmt.pct(T.dayPct), c: D(T.dayPct) } : { t: '', c: '' };
      case 'dayChip': {
        if (!T.count || !(T.dayBase > 0)) return { t: 'Sin cambios', c: 'flat' };
        const d = D(T.dayPnl);
        return { t: (d === 'up' ? '▲ ' : d === 'down' ? '▼ ' : '') + fmt.usd(T.dayPnl, { sign: true }) + ' (' + fmt.pct(T.dayPct) + ')', c: d };
      }
      case 'wcash': return { t: T.total > 0 ? fmt.pct(T.cash / T.total, { sign: false }) : '—' };
      case 'wcashbar': return { w: T.total > 0 ? (T.cash / T.total) * 100 : 0 };
      case 'cashSub': {
        // «En órdenes» es la suma de TODAS las compras pendientes; «Libre» descuenta solo las que se pagan con el disponible.
        const all = buyOrdersUsd();
        const res = reservedCash();
        if (!(all > 0) || (!(T.cash > 0) && !(res > 0))) return { t: 'Efectivo para comprar', c: '' };
        const free = T.cash - res;
        const apart = all - res;
        return {
          t: 'Libre ' + fmt.usd(free) + ' · ' + fmt.usd(all) + ' en órdenes de compra' + (apart > 0.004 ? ' (' + fmt.usd(apart) + ' sin usar tu disponible)' : ''),
          c: 'pv' + (free < -0.004 ? ' down' : ''),
        };
      }
      default: break;
    }
    if (f === 'odist') {
      const o = (store.state.orders || []).find((x) => x.id === parts[1]);
      if (!o) return { t: '' };
      if (o.hitAt) return { t: 'llegó', c: 'up' };
      const q = market.quote(o.sym);
      const d = calc.orderDistance(o, q && q.price);
      if (!isNum(d)) return { t: '—', c: '' };
      return { t: (d < 0 ? '▼ ' : '▲ ') + fmt.pct(Math.abs(d), { sign: false }), c: '' };
    }
    const sym = parts[1];
    const r = s.rows.get(sym);
    if (!r) return { t: '—' };
    const q = r.q;
    const m = r.m;
    switch (f) {
      case 'price': return { t: isNum(q.price) ? fmt.price(q.price) : (q.err ? 'Sin datos' : '…'), c: q.stale ? 'muted' : '', p: q.price };
      case 'chg24': return { t: fmt.pct(q.chg24), c: D(q.chg24) };
      case 'value': return { t: m ? fmt.usd(m.value) : '—' };
      case 'pnl': return m && isNum(m.pnl) ? { t: fmt.usd(m.pnl, { sign: true }), c: D(m.pnl) } : { t: '—', c: '' };
      case 'pnlPct': return m && isNum(m.pnlPct) ? { t: fmt.pct(m.pnlPct), c: D(m.pnlPct) } : { t: '—', c: '' };
      case 'day': return isNum(r.day) ? { t: fmt.usd(r.day, { sign: true }), c: D(r.day) } : { t: '—', c: '' };
      case 'dayPct': return { t: fmt.pct(r.dayPct), c: D(r.dayPct) };
      case 'w': return { t: isNum(r.w) ? fmt.pct(r.w, { sign: false }) : '—' };
      case 'wbar': case 'abar': return { w: isNum(r.w) ? r.w * 100 : 0 };
      case 'be': {
        if (!m || !isNum(m.toBreakEven)) return { t: '—', c: '' };
        if (m.toBreakEven > 0) return { t: 'Necesita ' + fmt.pct(m.toBreakEven) + ' para tu promedio', c: 'down' };
        return { t: fmt.pct(-m.toBreakEven / (1 + m.toBreakEven)) + ' sobre tu promedio', c: 'up' };
      }
      default: break;
    }
    const per = r.per && r.per[parts[2]];
    if (f === 'r') {
      if (!per) return {};
      return parts[3] === 'mk' ? { x: per.pos * 100 } : { w: per.pos * 100 };
    }
    if (!per) return { t: '—', c: '' };
    switch (f) {
      case 'rlo': return { t: fmt.price(per.low) };
      case 'rhi': return { t: fmt.price(per.high) };
      case 'rchg': return { t: fmt.pct(per.chg), c: D(per.chg) };
      case 'rfl': return { t: fmt.pct(per.fromLow), c: D(per.fromLow) };
      case 'rfh': return { t: fmt.pct(per.fromHigh), c: D(per.fromHigh) };
      case 'scx': return { t: fmt.price(parts[3] === 'hi' ? per.high : per.low) };
      case 'scv': case 'scp': {
        if (!r.pos) return { t: '—' };
        const sc = calc.scenario(r.pos, parts[3] === 'hi' ? per.high : per.low);
        if (f === 'scv') return { t: 'valdría ' + fmt.usd(sc.value) };
        return { t: fmt.usd(sc.pnl, { sign: true }) + (isNum(sc.pnlPct) ? ' (' + fmt.pct(sc.pnlPct) + ')' : ''), c: D(sc.pnl) };
      }
      default: return { t: '—' };
    }
  }

  function L(key, base, tag) {
    const v = lv(key);
    const tg = tag || 'span';
    const cls = [base, v.c].filter(Boolean).join(' ');
    return '<' + tg + ' data-k="' + esc(key) + '" data-b="' + esc(base || '') + '"' + (cls ? ' class="' + esc(cls) + '"' : '') +
      (isNum(v.p) ? ' data-p="' + v.p + '"' : '') + '>' + esc(v.t == null ? '' : v.t) + '</' + tg + '>';
  }

  function paintLive() {
    makeSnap();
    for (const el of document.querySelectorAll('[data-k]')) {
      const v = lv(el.dataset.k);
      if (el.dataset.b === undefined) el.dataset.b = el.getAttribute('class') || '';
      if (v.x != null) { el.style.left = v.x.toFixed(1) + '%'; continue; }
      if (v.w != null) { el.style.width = Math.max(0, Math.min(100, v.w)).toFixed(1) + '%'; continue; }
      let flash = el.classList.contains('flash-up') ? 'flash-up' : el.classList.contains('flash-down') ? 'flash-down' : '';
      let restart = false;
      if (isNum(v.p)) {
        const old = parseFloat(el.dataset.p);
        if (isNum(old) && v.p !== old) { flash = v.p > old ? 'flash-up' : 'flash-down'; restart = true; }
        el.dataset.p = v.p;
      }
      if (v.t != null && el.textContent !== v.t) el.textContent = v.t;
      const baseCls = [el.dataset.b, v.c].filter(Boolean).join(' ');
      if (restart) { el.className = baseCls; void el.offsetWidth; }
      const cls = [baseCls, flash].filter(Boolean).join(' ');
      if (el.className !== cls) el.className = cls;
    }
    paintAvgPlan();
  }

  /* ---------------- Render principal ---------------- */
  let editing = null;
  let pendingRender = false;
  let renderTimer = 0;
  let posQuery = '';

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(renderAll, 60);
  }

  function focusKey(el) {
    if (!el || el === document.body) return null;
    for (const a of ['data-act', 'data-edit', 'data-sort', 'data-tab', 'data-open']) {
      if (el.hasAttribute && el.hasAttribute(a)) return '[' + a + '="' + el.getAttribute(a) + '"]' + (el.dataset.sym ? '[data-sym="' + el.dataset.sym + '"]' : '');
    }
    return null;
  }

  function renderAll() {
    if (editing) { pendingRender = true; return; }
    pendingRender = false;
    const fk = focusKey(document.activeElement);
    makeSnap();
    renderCash();
    renderAlloc();
    renderPositions();
    renderAvgPlan();
    renderOrders();
    renderRanges();
    renderHistory();
    renderBanners();
    $('#demo-tag').hidden = !store.state.demo;
    paintLive();
    if (fk) { const el = document.querySelector('main ' + fk); if (el) el.focus({ preventScroll: true }); }
  }

  function renderCash() {
    if (editing && editing.field === 'cash') return;
    $('#cash-slot').innerHTML = '<button class="editable" type="button" data-edit="cash" title="Editar disponible USD" aria-label="Editar disponible USD">' + L('cash', 'pv') + ICON.pencil + '</button>';
  }

  function renderAlloc() {
    const el = $('#alloc');
    const s = snap;
    const T = s.T;
    const items = Object.keys(store.state.positions).map((sym) => s.rows.get(sym))
      .filter((r) => r && r.m && isNum(r.m.value) && r.m.value > 0)
      .sort((a, b) => b.m.value - a.m.value);
    let h = '<h2>Distribución</h2>';
    if (!items.length && !(T.cash > 0)) {
      el.innerHTML = h + '<p class="alloc-empty">Cuando agregues posiciones verás qué parte de tu portafolio está en cada moneda y cuánto en dólares.</p>';
      return;
    }
    let list = items;
    let other = [];
    if (items.length > 7) { list = items.slice(0, 6); other = items.slice(6); }
    h += '<ul class="alloc-list">';
    for (const r of list) {
      h += '<li class="alloc-row"><span class="nm">' + coinImg(r.sym) + esc(r.sym) + '</span><span class="bar"><i data-k="abar|' + esc(r.sym) + '" style="width:' + ((r.w || 0) * 100).toFixed(1) + '%"></i></span>' + L('w|' + r.sym, 'pc') + '</li>';
    }
    if (other.length) {
      const w = other.reduce((a, r) => a + (r.w || 0), 0);
      h += '<li class="alloc-row" title="' + esc(other.map((r) => r.sym).join(', ')) + '"><span class="nm">Otras (' + other.length + ')</span><span class="bar"><i style="width:' + (w * 100).toFixed(1) + '%"></i></span><span class="pc">' + esc(fmt.pct(w, { sign: false })) + '</span></li>';
    }
    if (T.cash > 0) {
      h += '<li class="alloc-row cash"><span class="nm">' + badge('USD') + 'USD</span><span class="bar"><i data-k="wcashbar" style="width:0%"></i></span>' + L('wcash', 'pc') + '</li>';
    }
    h += '</ul>';
    el.innerHTML = h;
  }

  /* ---------- Posiciones ---------- */
  const COLS = [
    { k: 'sym', label: 'Moneda', cls: 'l' },
    { k: 'price', label: 'Precio · 24h' },
    { k: 'qty', label: 'Monedas' },
    { k: 'invested', label: 'Invertido' },
    { k: 'avg', label: 'Precio prom.' },
    { k: 'value', label: 'Valor actual' },
    { k: 'pnl', label: 'Ganancia / pérdida' },
    { k: 'day', label: 'Hoy', hide: 1 },
    { k: 'w', label: 'Peso', hide: 1 },
    { k: '', label: '30 días', hide: 1, cls: 'c' },
    { k: '', label: '<span class="sr-only">Acciones</span>', cls: 'c' },
  ];

  function sortVal(r, k) {
    switch (k) {
      case 'sym': return r.sym;
      case 'price': return r.q.price;
      case 'qty': return r.pos.qty;
      case 'invested': return r.pos.invested;
      case 'avg': return r.m.avg;
      case 'value': return r.m.value;
      case 'pnl': return r.m.pnlPct;
      case 'day': return r.day;
      case 'w': return r.w;
      default: return 0;
    }
  }

  function positionRows() {
    const s = snap;
    const sort = store.prefs.sort || { key: 'value', dir: -1 };
    const q = posQuery.trim().toUpperCase();
    let rows = Object.keys(store.state.positions).map((sym) => s.rows.get(sym)).filter(Boolean);
    if (q) rows = rows.filter((r) => r.sym.includes(q) || store.coinMeta(r.sym).name.toUpperCase().includes(q));
    rows.sort((a, b) => {
      const va = sortVal(a, sort.key);
      const vb = sortVal(b, sort.key);
      if (typeof va === 'string') return sort.dir * va.localeCompare(vb);
      return sort.dir * ((isNum(va) ? va : -1e300) - (isNum(vb) ? vb : -1e300));
    });
    return rows;
  }

  function sparkFor(sym) {
    const m = market.get(sym);
    if (!m || !m.daily) return charts.sparkline([], 104, 30);
    const from = calc.startOfDay(Date.now()) - 30 * calc.DAY;
    const v = m.daily.filter((k) => k[0] >= from).map((k) => k[4]);
    if (isNum(m.price) && v.length) v[v.length - 1] = m.price;
    return charts.sparkline(v, 104, 30);
  }

  const editBtn = (field, sym, text) => '<button type="button" class="cell-edit pv" data-edit="' + field + '" data-sym="' + esc(sym) + '" title="' +
    (field === 'qty' ? 'Corregir monedas' : 'Corregir dólares invertidos') + '">' + esc(text) + ICON.pencil + '</button>';
  const actBtn = (act, sym, icon, title, cls) => '<button type="button" class="icon-btn ' + (cls || '') + '" data-act="' + act + '" data-sym="' + esc(sym) + '" title="' + esc(title) + '" aria-label="' + esc(title) + '">' + icon + '</button>';
  const srcTag = (r) => (r.q.src === 'cg' ? '<span class="src-tag" title="Precio de CoinGecko (respaldo)">CG</span>' : '');

  function renderPositions() {
    const body = $('#pos-body');
    const n = Object.keys(store.state.positions).length;
    $('#pos-count').textContent = n ? n + (n === 1 ? ' moneda' : ' monedas') : '';
    $('#pos-search').hidden = n < 6;
    if (!n) { body.innerHTML = emptyHTML(); return; }
    const rows = positionRows();
    const sort = store.prefs.sort || { key: 'value', dir: -1 };
    const th = COLS.map((c) => {
      const cls = [c.cls, c.hide ? 'col-hide-md' : ''].filter(Boolean).join(' ');
      if (!c.k) return '<th' + (cls ? ' class="' + cls + '"' : '') + '>' + c.label + '</th>';
      const on = sort.key === c.k;
      return '<th' + (cls ? ' class="' + cls + '"' : '') + ' aria-sort="' + (on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" class="th-btn" data-sort="' + c.k + '">' +
        c.label + (on ? '<span class="arr">' + (sort.dir > 0 ? '▲' : '▼') + '</span>' : '') + '</button></th>';
    }).join('');
    let tr = '';
    let cards = '';
    for (const r of rows) {
      const sym = r.sym;
      const meta = store.coinMeta(sym);
      tr += '<tr class="rowlink" data-open="' + esc(sym) + '">' +
        '<td class="l">' + coinCell(sym, meta.name, srcTag(r) + ordTag(sym)) + '</td>' +
        '<td>' + L('price|' + sym, 'live-price') + '<span class="sub-line">' + L('chg24|' + sym, 'chg') + '</span></td>' +
        '<td>' + editBtn('qty', sym, fmt.qty(r.pos.qty)) + '</td>' +
        '<td>' + editBtn('invested', sym, fmt.usd(r.pos.invested)) + '</td>' +
        '<td><span class="pv avg-v">' + esc(fmt.price(r.m.avg)) + '</span></td>' +
        '<td>' + L('value|' + sym, 'pv', 'b') + '</td>' +
        '<td><div class="pnl">' + L('pnl|' + sym, 'pv', 'b') + L('pnlPct|' + sym) + '</div></td>' +
        '<td class="col-hide-md"><div class="pnl">' + L('day|' + sym, 'pv', 'b') + L('dayPct|' + sym) + '</div></td>' +
        '<td class="col-hide-md"><span class="weight">' + L('w|' + sym) + '<i data-k="wbar|' + esc(sym) + '" style="width:0%"></i></span></td>' +
        '<td class="col-hide-md c">' + sparkFor(sym) + '</td>' +
        '<td class="c"><div class="acts">' + actBtn('buy', sym, ICON.plus, 'Comprar más ' + sym, 'buy') + actBtn('sell', sym, ICON.minus, 'Vender ' + sym, 'sell') + actBtn('edit', sym, ICON.pencil, 'Corregir posición de ' + sym) + '</div></td></tr>';
      cards += '<article class="pcard" data-open="' + esc(sym) + '">' +
        '<div class="pcard-h">' + coinCell(sym, meta.name, srcTag(r) + ordTag(sym)) + '<div class="px">' + L('price|' + sym, 'live-price', 'b') + L('chg24|' + sym, 'chg') + '</div></div>' +
        '<dl class="pcard-g">' +
        '<div><dt>Monedas</dt><dd>' + editBtn('qty', sym, fmt.qty(r.pos.qty)) + '</dd></div>' +
        '<div><dt>Invertido</dt><dd>' + editBtn('invested', sym, fmt.usd(r.pos.invested)) + '</dd></div>' +
        '<div><dt>Valor actual</dt><dd>' + L('value|' + sym, 'pv') + '</dd></div>' +
        '<div><dt>Ganancia / pérdida</dt><dd>' + L('pnl|' + sym, 'pv') + ' ' + L('pnlPct|' + sym) + '</dd></div>' +
        '<div><dt>Precio promedio</dt><dd class="pv avg-v">' + esc(fmt.price(r.m.avg)) + '</dd></div>' +
        '<div><dt>Hoy</dt><dd>' + L('day|' + sym, 'pv') + '</dd></div>' +
        '</dl><div class="pcard-f"><button type="button" class="btn sm" data-act="buy" data-sym="' + esc(sym) + '">' + ICON.plus + 'Comprar</button>' +
        '<button type="button" class="btn sm" data-act="sell" data-sym="' + esc(sym) + '">' + ICON.minus + 'Vender</button>' +
        '<button type="button" class="btn sm" data-act="open" data-sym="' + esc(sym) + '">Detalle</button></div></article>';
    }
    const foot = '<tr><td class="l">Total</td><td></td><td></td><td>' + L('invested', 'pv') + '</td><td></td><td>' + L('cryptoVal', 'pv', 'b') +
      '</td><td><div class="pnl">' + L('pnl', 'pv', 'b') + L('pnlPct') + '</div></td><td class="col-hide-md"><div class="pnl">' + L('dayTot', 'pv', 'b') + L('dayTotPct') +
      '</div></td><td class="col-hide-md"></td><td class="col-hide-md"></td><td></td></tr>';
    body.innerHTML = '<div class="scroll ptable"><table class="tbl"><thead><tr>' + th + '</tr></thead><tbody>' +
      (tr || '<tr><td colspan="11" class="l muted">Ninguna moneda coincide con el filtro.</td></tr>') + '</tbody><tfoot>' + foot + '</tfoot></table></div>' +
      '<div class="pcards">' + cards + '</div>';
  }

  function emptyHTML() {
    return '<div class="empty"><h3>Registra lo que ya tienes</h3>' +
      '<p>Carga de una vez tus posiciones actuales (monedas y dólares invertidos, o tu precio promedio) y tu disponible USD. Desde ahí la app te muestra la ganancia o pérdida en vivo. Para compras nuevas usa «Agregar compra»; para tus trades, «Órdenes de trading».</p>' +
      '<div class="chips">' + coins.QUICK.map((s) => '<button type="button" class="chip-btn" data-act="buy" data-sym="' + s + '">' + coinImg(s) + s + '</button>').join('') + '</div>' +
      '<div class="row"><button type="button" class="btn primary" data-act="init">' + ICON.list + 'Cargar mis posiciones</button>' +
      '<button type="button" class="btn" data-act="buy">' + ICON.plus + 'Agregar compra</button>' +
      '<button type="button" class="btn" data-act="demo">Ver con datos de ejemplo</button></div></div>';
  }

  /* ---------- ¿Cuánto comprar para bajar tu promedio? (al precio de hoy; solo es un cálculo) ----------
     El recuadro se dibuja solo cuando cambian tus monedas o la moneda elegida (así no se borra lo que escribes);
     las cifras las pone paintAvgPlan() con cada precio nuevo y con cada tecla. */
  const AP_FRACS = [0.25, 0.5, 0.75, 0.9, 0.99];
  const AP_STEP = ['¼', '½', '¾', '90 %', '99 %'];
  const apState = { sym: null, usd: '', tgt: '', sig: '', els: null };
  const apB = (t, pv) => '<b' + (pv ? ' class="pv"' : '') + '>' + esc(t) + '</b>';
  function apPut(el, html) { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } }

  function avgSyms() {
    const s = snap || makeSnap();
    const val = (sym) => { const r = s.rows.get(sym); return r && r.m && isNum(r.m.value) ? r.m.value : 0; };
    const pos = store.state.positions;
    return Object.keys(pos).filter((sym) => pos[sym] && pos[sym].qty > calc.EPS).sort((a, b) => val(b) - val(a));
  }

  function renderAvgPlan() {
    const syms = avgSyms();
    $('#sec-avg').hidden = !syms.length;
    if (!syms.length) { apState.sig = ''; apState.els = null; $('#avg-body').innerHTML = ''; $('#avg-coins').innerHTML = ''; return; }
    if (!syms.includes(apState.sym)) { apState.sym = syms.includes('BTC') ? 'BTC' : syms[0]; apState.usd = ''; apState.tgt = ''; }
    const sym = apState.sym;
    const sig = syms.slice().sort().join(',') + '|' + sym;
    if (sig === apState.sig && apState.els) return;
    apState.sig = sig;
    const seg = $('#avg-coins');
    seg.hidden = syms.length < 2;
    seg.innerHTML = syms.length < 2 ? '' : syms.map((s) => '<button type="button" data-apsym="' + esc(s) + '" aria-pressed="' + (s === sym) + '">' + esc(s) + '</button>').join('');
    const rows = AP_FRACS.map((f, i) => '<tr><td class="l">' + esc(AP_STEP[i]) + '<span class="ap-long"> del camino</span></td>' +
      '<td><b class="pv" data-ap="u' + i + '"></b></td>' +
      '<td class="col-hide-md"><span class="pv" data-ap="q' + i + '"></span></td>' +
      '<td><b class="pv" data-ap="a' + i + '"></b></td>' +
      '<td data-ap="g' + i + '"></td></tr>').join('');
    $('#avg-body').innerHTML =
      '<div class="ap-top">' + coinCell(sym, 'Tu posición hoy') +
        '<dl class="stats-grid ap-kv">' +
          '<div><dt>Tu promedio</dt><dd><span class="pv avg-v" data-ap="avg"></span></dd></div>' +
          '<div><dt>Precio de hoy</dt><dd><span class="ap-price" data-ap="price"></span></dd></div>' +
          '<div><dt>Tienes</dt><dd data-ap="hold"></dd></div>' +
          '<div><dt data-ap="belbl">Para no perder</dt><dd data-ap="be"></dd></div>' +
        '</dl></div>' +
      '<p class="ap-answer" data-ap="answer"></p>' +
      '<div class="scroll ap-ladder" data-ap="ladder"><table class="tbl"><thead><tr>' +
        '<th class="l"><span class="ap-long">Cuánto acercas tu promedio al precio de hoy</span><span class="ap-short">Cuánto lo acercas</span></th><th>Si compras</th><th class="col-hide-md">Recibes</th><th>Tu promedio quedaría en</th><th data-ap="ghdr">Para no perder, debe subir</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="ap-calc">' +
        '<div class="field ap-field"><label for="ap-usd">Si compro (US$)</label>' +
          '<input id="ap-usd" type="text" inputmode="decimal" autocomplete="off" placeholder="Ej. 500 o 300+200" data-money>' +
          '<div class="chips" data-ap="chips"></div>' +
          '<p class="ap-res" data-ap="rusd" aria-live="polite"></p></div>' +
        '<div class="field ap-field"><label for="ap-tgt">Quiero que mi promedio quede en (US$)</label>' +
          '<input id="ap-tgt" type="text" inputmode="decimal" autocomplete="off">' +
          '<p class="ap-res" data-ap="rtgt" aria-live="polite"></p></div>' +
      '</div>' +
      '<p class="proj-note">Calculado al precio de hoy y sin la comisión del exchange. No cuenta tus órdenes pendientes (eso está en «Tu promedio después del trading»). Es un cálculo, no una recomendación de inversión.</p>';
    $('#ap-usd').value = apState.usd;
    $('#ap-tgt').value = apState.tgt;
    mathOps($('#ap-usd'));
    mathOps($('#ap-tgt'));
    apState.els = {};
    $$('#sec-avg [data-ap]').forEach((el) => { apState.els[el.dataset.ap] = el; });
  }

  function paintAvgPlan() {
    const E = apState.els;
    const sym = apState.sym;
    if (!E || !sym || $('#sec-avg').hidden) return;
    const pos = store.state.positions[sym];
    if (!pos) return;
    const s = snap || makeSnap();
    const r = s.rows.get(sym);
    const q = (r && r.q) || {};
    const price = isNum(q.price) && q.price > 0 ? q.price : NaN;
    const avg = pos.qty > calc.EPS ? pos.invested / pos.qty : NaN;
    const L = isNum(price) ? calc.avgLadder(pos, price, AP_FRACS) : null;
    // loss: tu promedio está sobre el precio de hoy (comprar lo baja) · gain: está por debajo (comprar lo sube)
    const mode = !L ? 'wait' : L.gap > 1e-4 ? 'loss' : L.gap < -1e-4 ? 'gain' : 'even';
    const P = fmt.price(price);
    const A = fmt.price(avg);
    const title = mode === 'loss' ? '¿Cuánto comprar para bajar tu promedio?' : 'Así cambia tu promedio si compras hoy';
    if ($('#avg-title').textContent !== title) $('#avg-title').textContent = title;
    const sub = isNum(price) ? 'Comprando ' + sym + ' a ' + P + ' (precio de hoy)' : 'Esperando el precio de ' + sym + '…';
    if ($('#avg-sub').textContent !== sub) $('#avg-sub').textContent = sub;

    apPut(E.avg, esc(A));
    apPut(E.price, isNum(price) ? esc(P) : esc(q.err ? 'Sin datos' : '…'));
    apPut(E.hold, '<span class="pv">' + esc(fmt.qty(pos.qty) + ' ' + sym) + '</span>' + (L ? '<span class="sub-line pv">valen ' + esc(fmt.usd(L.value)) + '</span>' : ''));
    apPut(E.belbl, mode === 'gain' ? 'Ganancia sobre tu promedio' : 'Para no perder');
    if (mode === 'loss') apPut(E.be, '<span class="down">' + esc(sym + ' debe subir ' + fmt.pct(L.gap)) + '</span>');
    else if (mode === 'gain') apPut(E.be, '<span class="up">' + esc(fmt.pct(price / avg - 1)) + '</span>');
    else if (mode === 'even') apPut(E.be, 'Estás en tu promedio');
    else apPut(E.be, '—');

    // La respuesta directa: igualar el precio de hoy no se puede; así se acerca.
    let ans;
    if (mode === 'loss') {
      ans = 'Para que tu promedio quede igual al precio de hoy (' + apB(P) + ') no alcanza ningún monto: cada compra entra a ese precio, ' +
        'pero lo que ya pagaste (' + apB(A, 1) + ' en promedio) sigue pesando, así que el promedio se acerca sin llegar nunca. ' +
        'Regla fácil: comprar lo mismo que hoy valen tus ' + esc(sym) + ' (' + apB(fmt.usd(L.value), 1) + ') te deja a mitad de camino.';
    } else if (mode === 'gain') {
      ans = 'Tu promedio (' + apB(A, 1) + ') está por debajo del precio de hoy (' + apB(P) + '): comprar ahora lo sube hacia ese precio, sin llegar nunca a igualarlo. ' +
        'Comprar lo mismo que hoy valen tus ' + esc(sym) + ' (' + apB(fmt.usd(L.value), 1) + ') lo sube hasta la mitad de camino.';
    } else if (mode === 'even') {
      ans = 'Tu promedio ya está en el precio de hoy (' + apB(P) + '): comprar ahora casi no lo cambia.';
    } else {
      ans = 'Esperando el precio de ' + esc(sym) + ' para calcular…';
    }
    apPut(E.answer, ans);

    const ladder = mode === 'loss' || mode === 'gain';
    E.ladder.hidden = !ladder;
    if (ladder) {
      apPut(E.ghdr, mode === 'loss' ? 'Para no perder, debe subir' : 'Ganancia sobre el promedio');
      L.steps.forEach((st, i) => {
        apPut(E['u' + i], esc(fmt.usd(st.usd)));
        apPut(E['q' + i], esc(fmt.qty(st.qty) + ' ' + sym));
        apPut(E['a' + i], esc(fmt.price(st.avg)));
        apPut(E['g' + i], esc(mode === 'loss' ? fmt.pct(st.gap) : fmt.pct(price / st.avg - 1)));
      });
    }

    // Botones para llenar «Si compro» con tu disponible
    const cash = isNum(store.state.cash) ? store.state.cash : 0;
    const res = reservedCash();
    const free = cash - res;
    let chips = '';
    if (cash > 0.004) chips += '<button type="button" class="chip-btn plain" data-apfill="' + cash.toFixed(2) + '"><span>Todo mi disponible (<span class="pv">' + esc(fmt.usd(cash)) + '</span>)</span></button>';
    if (res > 0.004 && free > 0.004) chips += '<button type="button" class="chip-btn plain" data-apfill="' + free.toFixed(2) + '"><span>Solo lo libre (<span class="pv">' + esc(fmt.usd(free)) + '</span>)</span></button>';
    apPut(E.chips, chips);
    E.chips.hidden = !chips;

    // Cuánto le falta al precio para tu promedio nuevo (o cuánto ganas sobre él)
    const after = (a2) => (a2 > price * (1 + 1e-4)
      ? ' Para no perder, ' + esc(sym) + ' tendría que subir ' + apB(fmt.pct(a2 / price - 1)) + (mode === 'loss' ? ' (hoy necesita ' + esc(fmt.pct(L.gap)) + ').' : '.')
      : a2 < price * (1 - 1e-4) ? ' Al precio de hoy ganarías ' + apB(fmt.pct(price / a2 - 1)) + ' sobre ese promedio.' : '');
    const cashNote = (usd) => (usd > cash + 0.005
      ? ' <span class="ap-warn">Es más que tu disponible (' + apB(fmt.usd(cash), 1) + ').</span>'
      : res > 0.004 && usd > free + 0.005 ? ' <span class="ap-warn">Usa parte de los ' + apB(fmt.usd(res), 1) + ' apartados para tus órdenes de compra.</span>' : '');

    // «Si compro US$…»
    const uTxt = (apState.usd || '').trim();
    const usd = uTxt ? fmt.parse(uTxt) : NaN;
    let ru;
    let ruMuted = false;
    if (!uTxt) { ru = 'Escribe cuánto comprarías y te digo en cuánto queda tu promedio.'; ruMuted = true; }
    else if (!isNum(usd) || usd < 0) ru = 'Escribe un monto válido (por ejemplo 500 o 300+200).';
    else if (!L) { ru = 'Esperando el precio de ' + esc(sym) + '…'; ruMuted = true; }
    else {
      const a2 = calc.avgAfterBuy(pos, price, usd);
      ru = 'Recibes ≈ ' + apB(fmt.qty(usd / price) + ' ' + sym, 1) + ' y tu promedio queda en ' + apB(fmt.price(a2), 1) +
        ' <span class="' + D(-(a2 / avg - 1)) + '">(' + esc(fmt.pct(a2 / avg - 1)) + ')</span>.' + after(a2) + cashNote(usd);
    }
    apPut(E.rusd, ru);
    E.rusd.classList.toggle('muted', ruMuted);

    // «Quiero que mi promedio quede en…»
    const tTxt = (apState.tgt || '').trim();
    const tgt = tTxt ? fmt.parse(tTxt) : NaN;
    const tIn = $('#ap-tgt');
    const ph = ladder ? 'Ej. ' + fmt.plain(Math.round(L.steps[1].avg), 0) : 'Ej. 70000';
    if (tIn && tIn.placeholder !== ph) tIn.placeholder = ph;
    let rt;
    let rtMuted = false;
    if (!tTxt) { rt = 'Escribe el promedio que quieres y te digo cuánto comprar.'; rtMuted = true; }
    else if (!isNum(tgt) || tgt <= 0) rt = 'Escribe un precio válido (por ejemplo 70000).';
    else if (!L) { rt = 'Esperando el precio de ' + esc(sym) + '…'; rtMuted = true; }
    else {
      const T = fmt.price(tgt);
      const x = calc.buyForAvg(pos, price, tgt);
      const last = L.steps[L.steps.length - 1];
      const nearPrice = Math.abs(tgt / price - 1) < 0.002;
      if (x.why === 'same' || T === A) rt = 'Ese ya es tu promedio: no tienes que comprar nada.'; // T === A: escribiste el promedio tal como se ve (redondeado)
      else if (nearPrice || (x.why === 'never' && mode === 'even')) {
        rt = 'Igualar el precio de hoy (' + apB(P) + ') no se puede: haría falta comprar una cantidad infinita.' +
          (ladder ? ' Lo más cerca de la tabla: comprando ' + apB(fmt.usd(last.usd), 1) + ' quedaría en ' + apB(fmt.price(last.avg), 1) + '.' : '');
      } else if (x.why === 'never') {
        rt = mode === 'loss'
          ? 'Comprando a ' + apB(P) + ' tu promedio nunca baja de ' + apB(P) + '. Para dejarlo en ' + apB(T) + ' tendrías que comprar más barato que eso (por ejemplo, con una orden de compra).'
          : 'Comprando a ' + apB(P) + ' tu promedio nunca pasa de ' + apB(P) + '.';
      } else if (x.why === 'away') {
        rt = mode === 'loss'
          ? 'Tu promedio ya es ' + apB(A, 1) + ': comprando a ' + apB(P) + ' solo puede bajar, nunca subir a ' + apB(T) + '.'
          : 'Tu promedio es ' + apB(A, 1) + ': comprando a ' + apB(P) + ' solo puede subir. Para dejarlo en ' + apB(T) + ' tendrías que comprar más barato que eso.';
      } else if (isNum(x.usd)) {
        rt = 'Compra ' + apB(fmt.usd(x.usd), 1) + ' (≈ ' + apB(fmt.qty(x.qty) + ' ' + sym, 1) + ') a ' + apB(P) + ' y tu promedio queda en ' + apB(T) + '.' + after(tgt) + cashNote(x.usd);
      } else { rt = '—'; }
    }
    apPut(E.rtgt, rt);
    E.rtgt.classList.toggle('muted', rtMuted);
  }

  /* ---------- Mínimos y máximos ---------- */
  function rangeSyms() {
    const st = store.state;
    const val = (s) => { const r = snap.rows.get(s); return r && r.m && isNum(r.m.value) ? r.m.value : 0; };
    const pos = Object.keys(st.positions).sort((a, b) => val(b) - val(a));
    return pos.concat(st.watch.filter((s) => !st.positions[s]));
  }

  function marks(st) {
    if (!st) return '';
    let s = '';
    if (st.approx) s += '<span class="partial" title="' + (st.approx === '24h' ? 'Últimas 24 horas (CoinGecko)' : 'Dato aproximado de CoinGecko') + '">≈</span>';
    if (st.partial) s += '<span class="partial" title="La moneda tiene historial solo desde el ' + esc(fmt.date(st.since)) + '">*</span>';
    return s;
  }

  function avgOf(sym) {
    const p = store.state.positions[sym];
    return p && p.qty > 0 ? p.invested / p.qty : NaN;
  }

  function coinRangeCell(sym) {
    const isWatch = !store.state.positions[sym];
    return '<div style="display:flex;align-items:center;gap:6px">' + coinCell(sym) +
      (isWatch ? '<button type="button" class="unwatch" data-act="unwatch" data-sym="' + esc(sym) + '" title="Dejar de seguir ' + esc(sym) + '" aria-label="Dejar de seguir ' + esc(sym) + '">×</button>' : '') + '</div>';
  }

  function renderRanges() {
    const tab = store.prefs.rangeTab || 'all';
    $$('#rng-tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    const syms = rangeSyms();
    const body = $('#rng-body');
    if (!syms.length) {
      body.innerHTML = '<div class="empty"><p>Sigue monedas para ver sus precios más bajos y más altos.</p><div class="row"><button type="button" class="btn" data-act="watchdlg">' + ICON.eyePlus + 'Seguir moneda</button></div></div>';
    } else if (tab === 'all') {
      let h = '<div class="scroll"><table class="tbl"><thead><tr><th rowspan="2" class="l sticky">Moneda</th><th rowspan="2">Precio</th>' +
        calc.PERIODS.map((p) => '<th colspan="3" class="group sep">' + p.long + '</th>').join('') + '</tr><tr>' +
        calc.PERIODS.map(() => '<th class="sep">Mín.</th><th>Máx.</th><th>Var.</th>').join('') + '</tr></thead><tbody>';
      for (const sym of syms) {
        const r = snap.rows.get(sym);
        h += '<tr class="rowlink" data-open="' + esc(sym) + '"><td class="l sticky">' + coinRangeCell(sym) + '</td><td>' + L('price|' + sym, 'live-price') + '</td>';
        for (const p of calc.PERIODS) {
          const st = r && r.per ? r.per[p.id] : null;
          h += '<td class="sep">' + L('rlo|' + sym + '|' + p.id) + '</td><td>' + L('rhi|' + sym + '|' + p.id) + '</td><td>' + L('rchg|' + sym + '|' + p.id, 'chg') + marks(st) + '</td>';
        }
        h += '</tr>';
      }
      body.innerHTML = h + '</tbody></table></div>';
    } else {
      const pid = tab;
      let h = '<div class="scroll"><table class="tbl"><thead><tr><th class="l">Moneda</th><th>Precio</th><th>Mínimo</th><th class="l">Rango</th><th class="l">Máximo</th><th>Variación</th><th>Sobre el mín.</th><th>Bajo el máx.</th></tr></thead><tbody>';
      for (const sym of syms) {
        const r = snap.rows.get(sym);
        const st = r && r.per ? r.per[pid] : null;
        h += '<tr class="rowlink" data-open="' + esc(sym) + '"><td class="l">' + coinRangeCell(sym) + '</td><td>' + L('price|' + sym, 'live-price') + '</td>' +
          '<td>' + L('rlo|' + sym + '|' + pid) + '</td><td class="l">' + charts.rangeBar(st, avgOf(sym), 'r|' + sym + '|' + pid, store.prefs.privacy) + '</td>' +
          '<td class="l">' + L('rhi|' + sym + '|' + pid) + '</td><td>' + L('rchg|' + sym + '|' + pid, 'chg') + marks(st) + '</td>' +
          '<td>' + L('rfl|' + sym + '|' + pid) + '</td><td>' + L('rfh|' + sym + '|' + pid) + '</td></tr>';
      }
      h += '</tbody></table></div><div class="card-b" style="padding-top:12px"><span class="legend-inline"><span><i class="lg-dot"></i>Precio actual dentro del rango</span><span><i class="lg-avg"></i>Tu precio promedio</span></span></div>';
      body.innerHTML = h;
    }
    $('#rng-note').textContent = 'Hoy = desde las 00:00 de tu hora local. 7 días, 30 días y 1 año = desde las 00:00 de hace 7, 30 o 365 días (velas diarias de Binance en tu zona horaria). ' +
      'Var. = precio actual frente al precio de apertura del periodo. ≈ = dato aproximado de CoinGecko. Toca una moneda para ver su gráfico.';
  }

  /* ---------- Movimientos ---------- */
  const TYPE = { buy: ['Compra', 'buy'], sell: ['Venta', 'sell'], adjust: ['Corrección', 'adjust'], cash: ['Disponible', ''], remove: ['Eliminada', ''] };
  function renderHistory() {
    const h = store.state.history;
    const body = $('#hist-body');
    if (!h.length) { body.innerHTML = '<p class="card-b muted">Aquí verás tus compras, ventas y correcciones con su fecha.</p>'; return; }
    const all = !!store.prefs.histAll;
    const list = all ? h : h.slice(0, 10);
    let rows = '';
    for (const e of list) {
      const t = e.init ? ['Inicial', 'buy'] : TYPE[e.type] || [e.type, ''];
      let qty = '';
      let price = '';
      let usd = '';
      let pnl = '';
      if (e.type === 'buy' || e.type === 'sell') {
        qty = fmt.qty(e.qty) + ' ' + e.sym;
        price = fmt.price(e.price);
        usd = fmt.usd(e.usd);
        if (e.type === 'sell') pnl = '<span class="pv ' + D(e.pnl) + '">' + esc(fmt.usd(e.pnl, { sign: true })) + '</span>';
      } else if (e.type === 'adjust') {
        qty = (Math.abs(e.qty) > 1e-12 ? fmt.qty(e.qty) + ' ' + e.sym : 'sin cambio');
        usd = Math.abs(e.usd) > 0.004 ? fmt.usd(e.usd, { sign: true }) : '';
      } else if (e.type === 'cash') {
        usd = fmt.usd(e.usd, { sign: true });
      } else if (e.type === 'remove') {
        qty = fmt.qty(e.qty) + ' ' + e.sym;
      }
      let note = e.note || '';
      if (e.type === 'cash' && e.from != null) note = 'de ' + fmt.usd(+e.from) + ' a ' + fmt.usd(+e.to) + (note ? ' · ' + note : '');
      if (e.type === 'sell' && e.cash) note = 'sumado al disponible' + (note ? ' · ' + note : '');
      if (e.type === 'buy' && e.cash) note = 'pagado con disponible' + (note ? ' · ' + note : '');
      rows += '<tr><td class="l">' + esc(fmt.dateTime(e.ts)) + '</td><td class="l"><span class="type-tag ' + t[1] + '">' + esc(t[0]) + '</span></td>' +
        '<td class="l">' + esc(e.sym || 'USD') + '</td><td class="pv">' + esc(qty) + '</td><td>' + esc(price) + '</td><td class="pv">' + esc(usd) + '</td><td>' + pnl + '</td>' +
        '<td class="l muted col-hide-md" style="white-space:normal;min-width:160px">' + esc(note) + '</td></tr>';
    }
    body.innerHTML = '<div class="scroll"><table class="tbl"><thead><tr><th class="l">Fecha</th><th class="l">Tipo</th><th class="l">Moneda</th><th>Cantidad</th><th>Precio</th><th>Total USD</th><th>G/P realizada</th><th class="l col-hide-md">Nota</th></tr></thead><tbody>' +
      rows + '</tbody></table></div><div class="hist-more"><span class="muted small">' + h.length + (h.length === 1 ? ' movimiento' : ' movimientos') + '</span><div class="btn-grid">' +
      (h.length > 10 ? '<button type="button" class="btn sm" data-act="histall">' + (all ? 'Ver menos' : 'Ver todos') + '</button>' : '') +
      '<button type="button" class="btn sm" data-act="csv">' + ICON.table + 'Exportar a Excel (CSV)</button></div></div>';
  }

  /* ---------- La app se actualiza sola ----------
     Al abrirla, al volver a ella y cada 10 min se fija si se publicó una versión nueva (cambian los ?v= de los
     archivos de index.html). Si la hay, se recarga sola; si estás escribiendo algo, espera y muestra un aviso. */
  let newVersion = false;
  const ASSET_RE = /<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+\?v=[^"]*)"/g;
  const assetSig = (list) => list.map((u) => u.replace(/^\.\//, '')).sort().join('|');
  const myAssets = () => assetSig($$('script[src], link[href]').map((el) => el.getAttribute('src') || el.getAttribute('href')).filter((u) => /\?v=/.test(u)));
  let verBusy = false;
  async function checkVersion() {
    if (verBusy || document.hidden || navigator.onLine === false) return;
    verBusy = true;
    try {
      const page = new URL('./', location.href).href;
      const r = await fetch(page, { cache: 'no-store' });
      if (!r.ok || !/text\/html/.test(r.headers.get('content-type') || '')) return;
      const html = await r.text();
      const remote = assetSig(Array.from(html.matchAll(ASSET_RE), (m) => m[1]));
      if (!remote || remote === myAssets()) return;
      // Deja la página nueva en la memoria del navegador para que la recarga no traiga la copia vieja
      try { await fetch(page, { cache: 'reload' }); } catch (e) { /* igual se intenta */ }
      const busy = editing || $('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
      let tried = null;
      try { tried = sessionStorage.getItem('cc:upd'); } catch (e) { /* sin sessionStorage */ }
      if (busy || tried === remote) { // ocupado, o ya se recargó por esta versión y no tomó: aviso con botón
        if (!newVersion) { newVersion = true; renderBanners(); }
        return;
      }
      try { sessionStorage.setItem('cc:upd', remote); } catch (e) { /* sin sessionStorage */ }
      location.reload();
    } catch (e) { /* sin conexión: se revisa después */ } finally { verBusy = false; }
  }

  function renderBanners() {
    const b = [];
    if (newVersion) b.push('<div class="banner"><span><b>Hay una versión nueva de la app.</b> Toca Actualizar para verla.</span><button type="button" class="btn sm primary" data-act="appupdate">Actualizar</button></div>');
    if (!store.storageOk()) b.push('<div class="banner"><span>Este navegador no permite guardar datos (¿modo privado?). Exporta un respaldo antes de cerrar.</span></div>');
    if (store.state.demo) b.push('<div class="banner"><span>Estás viendo <b>datos de ejemplo</b> con precios reales. Cuando quieras, bórralos y registra tus propias compras.</span><button type="button" class="btn sm" data-act="cleardemo">Empezar con mis datos</button></div>');
    if (!isStandalone() && !store.prefs.installNagOff && !wasInstalled()) {
      const direct = !!installEvt;
      const edge = browserKind() === 'edge' ? ' En Edge, al terminar marca <b>«Crear acceso directo en el escritorio»</b> y pulsa Permitir.' : '';
      b.push('<div class="banner"><span><b>Instala Control Cripto en este equipo:</b> queda un ícono en tu escritorio (o pantalla de inicio) y se abre en su propia ventana, como un programa.' + edge + '</span><span class="btn-grid"><button type="button" class="btn sm primary" data-act="install">' + (direct ? 'Instalar' : 'Cómo instalar') + '</button><button type="button" class="btn sm ghost" data-act="installnag">Ahora no</button></span></div>');
    }
    if (CC.sync && !CC.sync.connected && !store.state.demo && !store.prefs.syncNagOff && (Object.keys(store.state.positions).length || (store.state.orders || []).length)) {
      b.push('<div class="banner"><span>Tus datos están solo en este navegador. <b>Guárdalos en GitHub</b> para verlos también en tu iPhone y iPad (con tu clave única de Flujo).</span><span class="btn-grid"><button type="button" class="btn sm primary" data-act="syncsetup">Conectar</button><button type="button" class="btn sm ghost" data-act="syncnag">Ahora no</button></span></div>');
    }
    if (market.status.binanceDown) b.push('<div class="banner"><span>Binance no responde desde tu red; se usan precios de CoinGecko como respaldo (se actualizan con menos frecuencia).</span></div>');
    $('#banners').innerHTML = b.join('');
  }

  function renderStatus() {
    const s = market.status;
    const el = $('#status');
    el.dataset.s = s.state;
    const txt = { live: 'En vivo', polling: 'Actualizado', loading: 'Cargando precios…', error: 'Sin conexión', offline: 'Sin internet' }[s.state] || '';
    $('.st-text', el).textContent = txt;
    $('.st-time', el).textContent = s.last ? fmt.timeSec(s.last) : '';
    el.title = 'Fuente: Binance (USDT ≈ USD)' + (s.cg ? ' y CoinGecko' : '') + (s.last ? '. Última actualización: ' + fmt.dateTime(s.last) : '');
    if (s.state !== 'loading') $('#btn-refresh').classList.remove('spin');
    renderBanners();
  }

  /* ---------------- Edición rápida en la tabla ---------------- */
  function startInlineEdit(btn) {
    const field = btn.dataset.edit;
    const sym = btn.dataset.sym;
    const st = store.state;
    let cur;
    if (field === 'cash') cur = st.cash;
    else { const p = st.positions[sym]; if (!p) return; cur = field === 'qty' ? p.qty : p.invested; }
    const input = document.createElement('input');
    input.className = 'inline-input';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.value = fmt.plain(cur, field === 'qty' ? 10 : 2);
    input.setAttribute('aria-label', field === 'cash' ? 'Disponible USD' : field === 'qty' ? 'Monedas de ' + sym : 'Dólares invertidos en ' + sym);
    btn.replaceWith(input);
    input.focus();
    input.select();
    editing = { field, sym };
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      editing = null;
      if (save) {
        const v = fmt.parse(input.value);
        if (!isNum(v) || v < 0) {
          toast('Valor no válido: escribe un número mayor o igual a 0.', { err: true });
        } else if (Math.abs(v - cur) > 1e-12) {
          try {
            if (field === 'cash') {
              store.commit('Disponible USD', (s) => calc.setCash(s, v));
              toast('Disponible USD: ' + fmt.usd(v), { undo: true });
            } else {
              store.commit('Corrección de ' + sym, (s) => {
                const p = s.positions[sym];
                return calc.edit(s, { sym, qty: field === 'qty' ? v : p.qty, invested: field === 'invested' ? v : p.invested, note: 'Edición rápida' });
              });
              toast(field === 'qty' ? sym + ': ahora tienes ' + fmt.qty(v) + ' monedas' : sym + ': invertido ' + fmt.usd(v), { undo: true });
            }
            return; // el commit ya redibuja
          } catch (e) {
            toast(e.message, { err: true });
          }
        }
      }
      renderAll();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  /* ---------------- Toasts ---------------- */
  function toastHost() {
    const box = $('#toasts');
    const top = $$('dialog[open]').pop();
    const host = top || document.body;
    if (box.parentNode !== host) host.append(box);
    return box;
  }
  function toast(msg, o) {
    const opt = o || {};
    const box = toastHost();
    const t = document.createElement('div');
    t.className = 'toast' + (opt.err ? ' err' : '');
    const s = document.createElement('span');
    s.textContent = msg;
    t.append(s);
    if (opt.action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt.action[0];
      b.addEventListener('click', () => { t.remove(); opt.action[1](); });
      t.append(b);
    }
    if (opt.undo && store.canUndo()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Deshacer';
      b.addEventListener('click', () => { const l = store.undo(); t.remove(); ordChecked.clear(); if (l) { market.retrack(); toast('Se deshizo: ' + l); } });
      t.append(b);
    }
    box.append(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), opt.ms || 6500);
  }

  /* ---------------- Diálogos ---------------- */
  function openDlg(id) { const d = $('#' + id); if (!d.open) d.showModal(); return d; }

  /* ---------------- Volver al portafolio ----------------
     Las hojas que tapan la pantalla (detalle de la moneda y velas) guardan un paso en el historial al abrirse.
     Así el gesto de volver del iPhone (deslizar desde el borde izquierdo), el botón «atrás» de Android o del
     navegador y la tecla Esc las cierran en orden, en vez de dejarte atrapada o salir de la app. */
  const sheetNav = []; // hojas abiertas, de abajo hacia arriba
  const navDepth = () => (history.state && history.state.ccSheet) || 0;
  let navAt = 0; // en qué paso del historial creemos estar
  if (navDepth()) { try { history.replaceState(null, ''); } catch (e) { /* sin historial */ } }
  function openSheet(id) {
    const d = $('#' + id);
    if (d.open) return d;
    d.showModal();
    sheetNav.push(id);
    try { history.pushState({ ccSheet: sheetNav.length }, ''); navAt = sheetNav.length; } catch (e) { /* sin historial */ }
    return d;
  }
  /* Deja abiertas solo las primeras `keep` hojas y quita sus pasos del historial de una sola vez */
  function sheetTrim(keep) {
    const gone = sheetNav.splice(keep);
    for (const id of gone.reverse()) { const d = $('#' + id); if (d.open) d.close(); }
    const back = navAt - keep;
    navAt = Math.min(navAt, keep);
    if (back > 0) { try { history.go(-back); } catch (e) { /* sin historial */ } }
  }
  const toPortfolio = () => { sheetTrim(0); $$('dialog.sheet[open]').forEach((d) => d.close()); };
  $$('dialog.sheet').forEach((d) => d.addEventListener('close', () => { const i = sheetNav.indexOf(d.id); if (i >= 0) sheetTrim(i); }));
  window.addEventListener('popstate', () => {
    const depth = navDepth();
    navAt = depth;
    if (sheetNav.length <= depth) return;
    // Volver con el gesto o el botón atrás: se cierra también lo que estaba abierto encima (comprar, vender…)
    $$('dialog.modal[open]').forEach((d) => { if (d.id !== 'dlg-conflict') d.close(); });
    for (const id of sheetNav.splice(depth).reverse()) { const d = $('#' + id); if (d.open) d.close(); }
  });
  /* Volver siempre a la vista, arriba y abajo de las hojas: «‹ Portafolio» y, en las velas, «‹ Mi posición en BTC»
     (o «Detalle de …» si solo la sigues). La barra de abajo queda fija: no se va al bajar por el estudio. */
  const backOneLabel = (sym) => (store.state.positions[sym] ? 'Mi posición en ' : 'Detalle de ') + sym;
  function sheetNavHTML(sym) {
    return '<nav class="sheet-nav" aria-label="Volver">' +
      '<button type="button" class="back-btn" data-back="all">' + ICON.back + '<span>Portafolio</span></button>' +
      (sym ? '<button type="button" class="back-2" data-back="one">' + esc(backOneLabel(sym)) + '</button>' : '') + '</nav>';
  }
  function sheetFootHTML(sym) {
    return '<nav class="sheet-foot" aria-label="Volver">' +
      (sym ? '<button type="button" class="btn back-end" data-back="one" aria-label="' + esc(backOneLabel(sym)) + '">' + ICON.back + '<span>' + (store.state.positions[sym] ? 'Mi posición' : 'Detalle') + '</span></button>' : '') +
      '<button type="button" class="btn back-end main" data-back="all">' + ICON.back + '<span>' + (sym ? 'Portafolio' : 'Volver al portafolio') + '</span></button></nav>';
  }
  function localInput(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function readDate(id) { const v = $(id).value; const t = v ? new Date(v).getTime() : Date.now(); return isNum(t) ? t : Date.now(); }

  let confirmResolve = null;
  function confirmDlg(title, text, okText) {
    $('#confirm-title').textContent = title;
    $('#confirm-text').textContent = text;
    $('#confirm-ok').textContent = okText || 'Confirmar';
    openDlg('dlg-confirm');
    return new Promise((res) => { confirmResolve = res; });
  }
  $('#form-confirm').addEventListener('submit', (e) => { e.preventDefault(); const r = confirmResolve; confirmResolve = null; $('#dlg-confirm').close(); if (r) r(true); });
  $('#dlg-confirm').addEventListener('close', () => { const r = confirmResolve; confirmResolve = null; if (r) r(false); });

  /* Campos enlazados: USD = monedas × precio. Los dos últimos que escribiste mandan; el tercero se calcula. */
  /* opt.pin: campo que nunca se calcula (el precio objetivo de una orden). opt.keepUsd(): al corregir la cantidad
     (comisión) se mantienen los USD escritos en vez de recalcularlos. */
  function linked(form, ids, initial, onUpdate, opt) {
    const st = { order: initial.slice() };
    const pin = opt && opt.pin;
    const val = (k) => fmt.parse($(ids[k]).value);
    function compute() {
      const t = ['usd', 'price', 'qty'].find((k) => !st.order.includes(k));
      if (!t) { mark(); return; }
      const usd = val('usd');
      const price = val('price');
      const qty = val('qty');
      let out = NaN;
      if (t === 'qty' && usd > 0 && price > 0) out = usd / price;
      if (t === 'price' && usd >= 0 && qty > 0) out = usd / qty;
      if (t === 'usd' && qty > 0 && price >= 0) out = qty * price;
      $(ids[t]).value = isNum(out) ? fmt.plain(out, t === 'usd' ? 2 : 10) : '';
      mark();
    }
    function mark() {
      const t = ['usd', 'price', 'qty'].find((k) => !st.order.includes(k));
      for (const k of ['usd', 'price', 'qty']) $(ids[k]).classList.toggle('calc', k === t);
      $$('[data-calc]', form).forEach((tag) => { tag.hidden = tag.dataset.calc !== t; });
      onUpdate();
    }
    function touch(k) {
      if (!pin) st.order = st.order.filter((x) => x !== k).concat(k).slice(-2);
      else if (k === pin) {
        const rest = st.order.filter((x) => x !== pin);
        st.order = [pin, rest.includes('usd') && opt.keepUsd && opt.keepUsd() ? 'usd' : rest[rest.length - 1] || 'usd'];
      } else if (k === 'qty' && st.order.includes('usd') && opt.keepUsd && opt.keepUsd()) st.order = [pin, 'usd', 'qty'];
      else st.order = [pin, k];
      compute();
    }
    for (const k of ['usd', 'price', 'qty']) $(ids[k]).addEventListener('input', () => touch(k));
    return { compute, touch, mark, reset(o) { st.order = o.slice(); } };
  }

  const pickedCard = (sym, extra) => coinCell(sym) + '<span class="px">' + L('price|' + sym, 'live-price') + '</span>' + (extra || '');

  /* ---------- Selector de monedas ---------- */
  function coinPicker(input, list, onPick) {
    let items = [];
    let active = -1;
    let seq = 0;
    let timer = 0;
    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    const draw = () => {
      if (!items.length) { close(); return; }
      list.innerHTML = items.map((it, i) => it.info
        ? '<li class="info" role="option" aria-disabled="true">' + esc(it.info) + '</li>'
        : '<li role="option" id="' + list.id + '-' + i + '" data-i="' + i + '" aria-selected="' + (i === active) + '">' + coinImg(it.sym || '?', it.img) +
          '<span class="nm"><b>' + esc(it.sym) + '</b> ' + esc(it.name) + '</span><span class="src">' + esc(it.src || '') + '</span></li>').join('');
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      if (active >= 0) input.setAttribute('aria-activedescendant', list.id + '-' + active);
    };
    const score = (c, Q) => (c.sym === Q ? 0 : c.sym.startsWith(Q) ? 1 : c.name.toUpperCase().startsWith(Q) ? 2 : 3);
    async function update() {
      const my = ++seq;
      const q = input.value.trim();
      const Q = q.toUpperCase();
      const res = [];
      const cur = coins.LIST.filter((c) => !q || c.sym.startsWith(Q) || c.name.toUpperCase().includes(Q) || c.alias.toUpperCase().includes(Q))
        .map((c, i) => ({ c, i })).sort((a, b) => score(a.c, Q) - score(b.c, Q) || a.i - b.i).slice(0, q ? 8 : 10);
      for (const { c } of cur) res.push({ sym: c.sym, name: c.name, src: c.pair ? 'Binance' : 'CoinGecko' });
      for (const c of Object.values(store.state.coins)) {
        if ((!q || c.sym.startsWith(Q) || c.name.toUpperCase().includes(Q)) && !res.some((r) => r.sym === c.sym)) res.push({ sym: c.sym, name: c.name, img: c.img, src: c.pair ? 'Binance' : 'CoinGecko' });
      }
      items = res;
      active = res.length ? 0 : -1;
      draw();
      if (!q) return;
      try {
        const bl = await market.binanceSymbols();
        if (my !== seq) return;
        for (const b of bl.filter((x) => x.startsWith(Q) && !coins.BY_SYM[x] && !res.some((r) => r.sym === x)).slice(0, 6)) {
          res.push({ sym: b, name: b + '/USDT', src: 'Binance', custom: { sym: b, name: b, pair: b + 'USDT', cg: null, img: '' } });
        }
      } catch (e) { /* sin lista de Binance */ }
      if (my !== seq) return;
      if (q.length >= 2) res.push({ cgSearch: q, sym: '', name: 'Buscar «' + q + '» en CoinGecko', src: 'más monedas' });
      items = res;
      if (active < 0 && res.length) active = 0;
      draw();
    }
    async function choose(i) {
      const it = items[i];
      if (!it || it.info) return;
      if (it.cgSearch) {
        items = [{ info: 'Buscando en CoinGecko…' }];
        active = -1;
        draw();
        try {
          const found = await market.cgSearch(it.cgSearch);
          items = found.length ? found.map((c) => ({ sym: c.sym, name: c.name, img: c.img, src: 'CoinGecko' + (c.rank ? ' #' + c.rank : ''), custom: { sym: c.sym, name: c.name, cg: c.cg, img: c.img, pair: null } })) : [{ info: 'Sin resultados en CoinGecko.' }];
        } catch (e) {
          items = [{ info: 'CoinGecko no responde ahora. Intenta en un minuto.' }];
        }
        active = items[0] && !items[0].info ? 0 : -1;
        draw();
        input.focus();
        return;
      }
      close();
      input.value = '';
      onPick(it);
    }
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 90); });
    input.addEventListener('focus', () => { if (input.value.trim()) update(); });
    input.addEventListener('keydown', (e) => {
      const n = items.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) { update(); return; }
        for (let k = 1; k <= n; k++) {
          const j = (active + (e.key === 'ArrowDown' ? k : -k) + n * 2) % n;
          if (!items[j].info) { active = j; break; }
        }
        draw();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (active >= 0) choose(active);
      } else if (e.key === 'Escape' && !list.hidden) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    });
    input.addEventListener('blur', () => setTimeout(close, 200));
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li) choose(+li.dataset.i); });
  }

  /* Valida y registra una moneda elegida en el buscador; devuelve su símbolo */
  async function resolvePick(it) {
    if (!it.custom) return it.sym;
    const c = it.custom;
    const cur = coins.BY_SYM[c.sym];
    if (cur) {
      if (c.cg && cur.cg !== c.cg) throw new Error('Ya existe otra moneda con el símbolo ' + c.sym + ' (' + cur.name + ').');
      return c.sym;
    }
    const ex = store.state.coins[c.sym];
    if (ex && c.cg && ex.cg && ex.cg !== c.cg) throw new Error('Ya tienes otra moneda con el símbolo ' + c.sym + '.');
    if (c.pair && !(await market.validatePair(c.pair))) throw new Error(c.sym + '/USDT no cotiza ahora en Binance. Búscala en CoinGecko.');
    store.addCoin(c);
    return c.sym;
  }

  /* ---------- Compra ---------- */
  const buyF = { sym: null, live: NaN, priceTouched: false };
  const buyLink = linked($('#form-buy'), { usd: '#buy-usd', price: '#buy-price', qty: '#buy-qty' }, ['price', 'usd'], buyUpdate);
  $('#buy-price').addEventListener('input', () => { buyF.priceTouched = true; });
  coinPicker($('#buy-coin'), $('#buy-coin-list'), async (it) => {
    try { pickBuy(await resolvePick(it)); } catch (e) { $('#buy-err').textContent = e.message; }
  });

  function openBuy(sym) {
    $('#form-buy').reset();
    buyF.sym = null;
    buyF.live = NaN;
    buyF.priceTouched = false;
    buyLink.reset(['price', 'usd']);
    $('#buy-err').textContent = '';
    $('#buy-date').value = localInput(Date.now());
    $('#buy-fromcash').checked = !!store.prefs.fromCash && store.state.cash > 0;
    $('#buy-quick').innerHTML = coins.QUICK.map((s) => '<button type="button" class="chip-btn" data-pick="' + s + '">' + coinImg(s) + s + '</button>').join('');
    $('#buy-coin-field').hidden = false;
    $('#buy-picked').hidden = true;
    $('#buy-title').textContent = 'Agregar compra';
    buyLink.compute();
    openDlg('dlg-buy');
    paintLive();
    if (sym) pickBuy(sym);
    else setTimeout(() => $('#buy-coin').focus(), 40);
  }

  async function pickBuy(sym) {
    buyF.sym = sym;
    const has = store.state.positions[sym];
    $('#buy-title').textContent = has ? 'Comprar más ' + sym : 'Agregar compra de ' + sym;
    $('#buy-coin-field').hidden = true;
    const card = $('#buy-picked');
    card.hidden = false;
    card.innerHTML = pickedCard(sym, '<button type="button" class="link-btn" data-act="buychange">Cambiar</button>');
    $('#buy-err').textContent = '';
    setTimeout(() => $('#buy-usd').focus(), 40);
    buyUpdate();
    try {
      const p = await market.peekPrice(sym);
      if (buyF.sym !== sym) return;
      buyF.live = p;
      if (!buyF.priceTouched && isNum(p)) { $('#buy-price').value = fmt.plain(p, 10); buyLink.compute(); }
      card.innerHTML = pickedCard(sym, '<button type="button" class="link-btn" data-act="buychange">Cambiar</button>');
      paintLive();
    } catch (e) {
      $('#buy-price-hint').textContent = 'No se pudo obtener el precio actual: escríbelo tú.';
    }
  }

  function buyUpdate() {
    const sym = buyF.sym;
    const usd = fmt.parse($('#buy-usd').value);
    const price = fmt.parse($('#buy-price').value);
    const qty = fmt.parse($('#buy-qty').value);
    $('#buy-usd-hint').textContent = isNum(usd) ? '= ' + fmt.usd(usd) : '';
    let ph = '';
    if (isNum(price)) ph = '= ' + fmt.price(price) + ' por moneda';
    if (isNum(price) && isNum(buyF.live) && buyF.live > 0) {
      const d = price / buyF.live - 1;
      if (Math.abs(d) > 0.001) ph += ' · ' + fmt.pct(d) + ' vs. precio actual (' + fmt.price(buyF.live) + ')';
    }
    const ts = readDate('#buy-date');
    const past = Date.now() - ts > 10 * 60000;
    $('#buy-price-hint').innerHTML = esc(ph) + (sym && past ? ' <button type="button" class="link-btn" data-act="pricedate">Usar precio de esa fecha</button>' : '');
    $('#buy-qty-hint').textContent = isNum(qty) && sym ? '= ' + fmt.qty(qty) + ' ' + sym + '. Si tu exchange te dio otra cantidad (comisiones), corrígela aquí.' : 'Se calcula sola. Si tu exchange te dio otra cantidad (por comisiones), escríbela aquí.';
    const out = [];
    if (sym && qty > 0 && usd >= 0) {
      const pos = store.state.positions[sym];
      out.push(['Compras', fmt.qty(qty) + ' ' + sym + ' por ' + fmt.usd(usd)]);
      if (pos && pos.qty > 0) {
        const nq = pos.qty + qty;
        out.push(['Tendrás', fmt.qty(nq) + ' ' + sym]);
        out.push(['Precio promedio', fmt.price(pos.invested / pos.qty) + ' → ' + fmt.price((pos.invested + usd) / nq)]);
      }
      if ($('#buy-fromcash').checked) out.push(['Disponible después', fmt.usd(store.state.cash - usd)]);
    }
    $('#buy-summary').innerHTML = out.map((r) => '<div class="row"><span>' + esc(r[0]) + '</span><span class="pv">' + esc(r[1]) + '</span></div>').join('');
  }
  $('#buy-fromcash').addEventListener('change', buyUpdate);
  $('#buy-date').addEventListener('change', buyUpdate);
  $('#buy-live').addEventListener('click', async () => {
    if (!buyF.sym) return;
    try {
      const p = isNum(buyF.live) ? buyF.live : await market.peekPrice(buyF.sym);
      if (isNum(p)) { $('#buy-price').value = fmt.plain(p, 10); buyF.priceTouched = false; buyLink.touch('price'); }
    } catch (e) { toast('No se pudo obtener el precio actual.', { err: true }); }
  });

  $('#form-buy').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = (m) => { $('#buy-err').textContent = m; };
    const sym = buyF.sym;
    if (!sym) return err('Elige una moneda.');
    const usd = fmt.parse($('#buy-usd').value);
    const qty = fmt.parse($('#buy-qty').value);
    if (!(qty > 0)) return err('Escribe los dólares invertidos (y el precio) o las monedas recibidas.');
    if (!(usd >= 0)) return err('El monto en USD no es válido.');
    const fromCash = $('#buy-fromcash').checked;
    if (fromCash && usd > store.state.cash + 0.005) return err('Tu disponible (' + fmt.usd(store.state.cash) + ') no alcanza. Desmarca «Pagar con mi disponible» o ajusta el monto.');
    const wasTracked = store.tracked().includes(sym);
    try {
      store.commit('Compra de ' + sym, (s) => calc.buy(s, { sym, usd, qty, fromCash, ts: readDate('#buy-date') }));
    } catch (ex) { return err(ex.message); }
    store.setPref('fromCash', fromCash);
    $('#dlg-buy').close();
    if (!wasTracked) market.retrack();
    toast('Compra registrada: ' + fmt.qty(qty) + ' ' + sym + ' por ' + fmt.usd(usd), { undo: true });
  });

  /* ---------- Venta ---------- */
  const sellF = { sym: null };
  const sellLink = linked($('#form-sell'), { usd: '#sell-usd', price: '#sell-price', qty: '#sell-qty' }, ['price', 'qty'], sellUpdate);

  async function openSell(sym) {
    const p = store.state.positions[sym];
    if (!p) return;
    $('#form-sell').reset();
    sellF.sym = sym;
    sellLink.reset(['price', 'qty']);
    $('#sell-err').textContent = '';
    $('#sell-title').textContent = 'Vender ' + sym;
    $('#sell-date').value = localInput(Date.now());
    $('#sell-tocash').checked = store.prefs.toCash !== false;
    $('#sell-picked').innerHTML = pickedCard(sym);
    const q = market.quote(sym);
    if (q && isNum(q.price)) $('#sell-price').value = fmt.plain(q.price, 10);
    sellLink.compute();
    openDlg('dlg-sell');
    paintLive();
    setTimeout(() => $('#sell-qty').focus(), 40);
    try {
      const live = await market.peekPrice(sym);
      if (sellF.sym === sym && isNum(live) && !$('#sell-price').classList.contains('calc') && !$('#sell-price').dataset.touched) { $('#sell-price').value = fmt.plain(live, 10); sellLink.compute(); }
    } catch (e) { /* se queda el último precio */ }
  }
  $('#sell-price').addEventListener('input', () => { $('#sell-price').dataset.touched = '1'; });
  $('#dlg-sell').addEventListener('close', () => { delete $('#sell-price').dataset.touched; });

  function sellUpdate() {
    const sym = sellF.sym;
    const p = sym && store.state.positions[sym];
    if (!p) return;
    const qty = fmt.parse($('#sell-qty').value);
    const price = fmt.parse($('#sell-price').value);
    const usd = fmt.parse($('#sell-usd').value);
    const avg = p.qty > 0 ? p.invested / p.qty : 0;
    $('#sell-qty-hint').innerHTML = 'Tienes <b class="pv">' + esc(fmt.qty(p.qty) + ' ' + sym) + '</b> · precio promedio <b class="pv">' + esc(fmt.price(avg)) + '</b>';
    const q = market.quote(sym);
    $('#sell-price-hint').textContent = isNum(price) ? '= ' + fmt.price(price) + (q && isNum(q.price) && Math.abs(price / q.price - 1) > 0.001 ? ' · ' + fmt.pct(price / q.price - 1) + ' vs. actual' : '') : '';
    $('#sell-usd-hint').textContent = isNum(usd) ? '= ' + fmt.usd(usd) : '';
    const out = [];
    if (qty > 0 && price >= 0) {
      const over = qty > p.qty * (1 + 1e-9) + 1e-12;
      if (over) out.push(['Atención', 'vendes más de lo que tienes']);
      const qq = Math.min(qty, p.qty);
      const cost = avg * qq;
      const proceeds = qq * price;
      const pnl = proceeds - cost;
      out.push(['Costo de lo vendido', fmt.usd(cost)]);
      out.push(['Ganancia realizada', fmt.usd(pnl, { sign: true }) + (cost > 0 ? ' (' + fmt.pct(pnl / cost) + ')' : '')]);
      out.push(['Te quedarán', fmt.qty(Math.max(0, p.qty - qq)) + ' ' + sym]);
      if ($('#sell-tocash').checked) out.push(['Disponible después', fmt.usd(store.state.cash + proceeds)]);
    }
    $('#sell-summary').innerHTML = out.map((r) => '<div class="row"><span>' + esc(r[0]) + '</span><span class="pv">' + esc(r[1]) + '</span></div>').join('');
  }
  $('#sell-tocash').addEventListener('change', sellUpdate);
  $('#sell-pcts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pct]');
    const p = sellF.sym && store.state.positions[sellF.sym];
    if (!b || !p) return;
    const pct = +b.dataset.pct;
    $('#sell-qty').value = fmt.plain(pct === 1 ? p.qty : p.qty * pct, 10);
    sellLink.touch('qty');
  });
  $('#sell-live').addEventListener('click', () => {
    const q = market.quote(sellF.sym);
    if (q && isNum(q.price)) { $('#sell-price').value = fmt.plain(q.price, 10); sellLink.touch('price'); }
  });

  $('#form-sell').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = (m) => { $('#sell-err').textContent = m; };
    const sym = sellF.sym;
    const p = store.state.positions[sym];
    if (!p) return err('Ya no tienes esta posición.');
    let qty = fmt.parse($('#sell-qty').value);
    const price = fmt.parse($('#sell-price').value);
    if (!(qty > 0)) return err('Escribe cuántas monedas vendes (o usa 25%, 50%, Todo).');
    if (!(price >= 0)) return err('Escribe el precio de venta.');
    if (qty > p.qty * (1 + 1e-9) + 1e-12) return err('No puedes vender más de ' + fmt.qty(p.qty) + ' ' + sym + '.');
    if (Math.abs(qty - p.qty) <= p.qty * 1e-9) qty = p.qty;
    const toCash = $('#sell-tocash').checked;
    let entry;
    try {
      entry = store.commit('Venta de ' + sym, (s) => calc.sell(s, { sym, qty, price, toCash, ts: readDate('#sell-date') }));
    } catch (ex) { return err(ex.message); }
    store.setPref('toCash', toCash);
    $('#dlg-sell').close();
    toast('Venta registrada: ganancia realizada ' + fmt.usd(entry.pnl, { sign: true }) + (entry.closed ? '. Posición cerrada.' : ''), { undo: true });
  });

  /* ---------- Corregir posición ---------- */
  let editSym = null;
  function openEdit(sym, focus) {
    const p = store.state.positions[sym];
    if (!p) return;
    editSym = sym;
    $('#form-edit').reset();
    $('#edit-err').textContent = '';
    $('#edit-title').textContent = 'Corregir ' + sym;
    $('#edit-picked').innerHTML = pickedCard(sym);
    $('#edit-qty').value = fmt.plain(p.qty, 10);
    $('#edit-inv').value = fmt.plain(p.invested, 2);
    editUpdate();
    openDlg('dlg-edit');
    paintLive();
    setTimeout(() => { const el = $(focus === 'invested' ? '#edit-inv' : '#edit-qty'); el.focus(); el.select(); }, 40);
  }
  function editUpdate() {
    const p = editSym && store.state.positions[editSym];
    if (!p) return;
    const qty = fmt.parse($('#edit-qty').value);
    const inv = fmt.parse($('#edit-inv').value);
    $('#edit-qty-hint').textContent = 'Antes: ' + fmt.qty(p.qty) + ' ' + editSym + (isNum(qty) ? ' · ahora: ' + fmt.qty(qty) : '');
    $('#edit-inv-hint').textContent = 'Antes: ' + fmt.usd(p.invested) + (isNum(inv) ? ' · ahora: ' + fmt.usd(inv) : '');
    const q = market.quote(editSym);
    const out = [];
    if (qty > 0 && inv >= 0) {
      out.push(['Precio promedio', fmt.price(p.qty > 0 ? p.invested / p.qty : NaN) + ' → ' + fmt.price(inv / qty)]);
      if (q && isNum(q.price)) {
        const pnl = qty * q.price - inv;
        out.push(['Ganancia / pérdida actual', fmt.usd(pnl, { sign: true }) + (inv > 0 ? ' (' + fmt.pct(pnl / inv) + ')' : '')]);
      }
    }
    out.push(['Disponible USD', 'no cambia']);
    $('#edit-summary').innerHTML = out.map((r) => '<div class="row"><span>' + esc(r[0]) + '</span><span class="pv">' + esc(r[1]) + '</span></div>').join('');
  }
  $('#edit-qty').addEventListener('input', editUpdate);
  $('#edit-inv').addEventListener('input', editUpdate);
  $('#form-edit').addEventListener('submit', (e) => {
    e.preventDefault();
    const sym = editSym;
    const qty = fmt.parse($('#edit-qty').value);
    const inv = fmt.parse($('#edit-inv').value);
    if (!(qty >= 0)) { $('#edit-err').textContent = 'Cantidad de monedas no válida.'; return; }
    if (!(inv >= 0)) { $('#edit-err').textContent = 'Monto invertido no válido.'; return; }
    try {
      store.commit('Corrección de ' + sym, (s) => calc.edit(s, { sym, qty, invested: inv, note: $('#edit-note').value.trim() }));
    } catch (ex) { $('#edit-err').textContent = ex.message; return; }
    $('#dlg-edit').close();
    toast('Posición de ' + sym + ' corregida', { undo: true });
  });

  /* ---------- Seguir moneda ---------- */
  coinPicker($('#watch-coin'), $('#watch-coin-list'), async (it) => {
    try { watchSym(await resolvePick(it)); $('#dlg-watch').close(); } catch (e) { $('#watch-err').textContent = e.message; }
  });
  function openWatch() {
    $('#watch-err').textContent = '';
    $('#watch-quick').innerHTML = coins.QUICK.filter((s) => !store.tracked().includes(s)).map((s) => '<button type="button" class="chip-btn" data-watch="' + s + '">' + coinImg(s) + s + '</button>').join('');
    openDlg('dlg-watch');
    setTimeout(() => $('#watch-coin').focus(), 40);
  }
  function watchSym(sym) {
    if (store.tracked().includes(sym)) { toast(sym + ' ya está en tu lista'); return; }
    store.commit('Seguir ' + sym, (s) => { s.watch.push(sym); });
    market.retrack();
    toast('Siguiendo ' + sym, { undo: true });
  }

  /* ---------- Detalle de moneda ---------- */
  let detailSym = null;
  let chartCtl = null;
  let chartReq = 0;
  let chartAt = 0;

  function openDetail(sym) {
    if (!store.tracked().includes(sym)) return;
    detailSym = sym;
    renderDetail();
    openSheet('dlg-detail');
    loadChart();
  }

  function renderDetail() {
    const sym = detailSym;
    if (!sym) return;
    makeSnap();
    const r = snap.rows.get(sym);
    if (!r) return;
    const meta = store.coinMeta(sym);
    const pos = store.state.positions[sym];
    const range = store.prefs.chartRange || 'd30';
    const avg = avgOf(sym);
    const src = r.q.src === 'binance' ? 'Binance · ' + meta.pair : r.q.src === 'cg' ? 'CoinGecko (respaldo)' : r.q.src === 'fixed' ? 'Estable ≈ 1 USD' : 'Sin fuente de precios';
    let h = '<div class="sheet-top">' + sheetNavHTML() + '<div class="sheet-h">' + coinCell(sym, meta.name + ' · ' + src) +
      '<div class="px">' + L('price|' + sym, 'live-price', 'b') + '<span>' + L('chg24|' + sym, 'chg') + ' <span class="muted small">24h</span></span></div>' +
      '</div></div><div class="sheet-b">';
    const canCandles = r.q.src === 'binance' || r.q.src === 'cg';
    h += '<section><div class="sec-t">Precio<span class="grow"></span><div class="seg" id="chart-tabs" role="group" aria-label="Periodo del gráfico">' +
      calc.PERIODS.map((p) => '<button type="button" data-crange="' + p.id + '" aria-pressed="' + (p.id === range) + '">' + p.long + '</button>').join('') + '</div></div>' +
      '<div class="fig' + (canCandles ? ' tap' : '') + '" id="chart" tabindex="0" role="img" aria-label="Gráfico de precio de ' + esc(sym) + (canCandles ? '. Toca o pulsa Enter para ver velas japonesas y un estudio sencillo' : '') + '"></div>' +
      '<div class="legend-inline" style="margin-top:8px"><span><i style="width:16px;height:2px;background:var(--accent)"></i>Precio de cierre</span>' +
      '<span><i style="width:14px;height:10px;background:var(--accent);opacity:.25"></i>Rango mínimo–máximo</span>' +
      (isNum(avg) ? '<span><i style="width:16px;border-top:2px dashed var(--ink);opacity:.7"></i>Tu precio promedio</span>' : '') + '</div>' +
      (canCandles ? '<button type="button" class="candle-cta" data-act="candles" data-sym="' + esc(sym) + '">' + ICON.candles +
        '<span><b>Ver velas y estudio</b><small>Toca el gráfico: velas japonesas por hora, día o semana y una lectura sencilla de la tendencia</small></span><span class="go" aria-hidden="true">›</span></button>' : '') +
      '</section>';
    h += '<section><div class="sec-t">Mínimos y máximos</div><div class="scroll"><table class="tbl"><thead><tr><th class="l">Periodo</th><th>Mínimo</th><th class="l">Rango</th><th class="l">Máximo</th><th>Variación</th></tr></thead><tbody>';
    for (const p of calc.PERIODS) {
      const st = r.per ? r.per[p.id] : null;
      h += '<tr><td class="l">' + p.long + '</td><td>' + L('rlo|' + sym + '|' + p.id) + '</td><td class="l">' + charts.rangeBar(st, avg, 'r|' + sym + '|' + p.id, store.prefs.privacy) +
        '</td><td class="l">' + L('rhi|' + sym + '|' + p.id) + '</td><td>' + L('rchg|' + sym + '|' + p.id, 'chg') + marks(st) + '</td></tr>';
    }
    h += '</tbody></table></div><p class="muted small" style="margin-top:8px">● precio actual dentro del rango' + (isNum(avg) ? ' · | tu precio promedio' : '') + '. Variación = precio actual frente a la apertura del periodo.</p></section>';
    if (pos) {
      const stat = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
      h += '<section id="d-pos"><div class="sec-t">Tu posición</div><dl class="stats-grid">' +
        stat('Monedas', '<span class="pv">' + esc(fmt.qty(pos.qty) + ' ' + sym) + '</span>') +
        stat('Invertido', '<span class="pv">' + esc(fmt.usd(pos.invested)) + '</span>') +
        stat('Precio promedio', '<span class="pv">' + esc(fmt.price(avg)) + '</span>') +
        stat('Valor actual', L('value|' + sym, 'pv')) +
        stat('Ganancia / pérdida', L('pnl|' + sym, 'pv') + ' ' + L('pnlPct|' + sym)) +
        stat('Punto de equilibrio', L('be|' + sym)) + '</dl></section>';
      h += detailOrders(sym);
      h += '<section><div class="sec-t">Escenarios con tu posición</div><div class="scen">';
      for (const [pid, w, label] of [['d365', 'hi', 'Si vuelve al máximo de 1 año'], ['d30', 'hi', 'Si llega al máximo de 30 días'], ['d30', 'lo', 'Si cae al mínimo de 30 días'], ['d365', 'lo', 'Si cae al mínimo de 1 año']]) {
        if (!r.per || !r.per[pid]) continue;
        const k = sym + '|' + pid + '|' + w;
        h += '<div class="row"><span>' + label + ' (' + L('scx|' + k) + ')</span><span>' + L('scv|' + k, 'pv') + ' · ' + L('scp|' + k, 'pv') + '</span></div>';
      }
      h += '</div></section>';
      h += '<div class="sheet-actions"><button type="button" class="btn primary" data-act="buy" data-sym="' + esc(sym) + '">' + ICON.plus + 'Comprar más</button>' +
        '<button type="button" class="btn" data-act="sell" data-sym="' + esc(sym) + '">' + ICON.minus + 'Vender</button>' +
        '<button type="button" class="btn" data-act="edit" data-sym="' + esc(sym) + '">' + ICON.pencil + 'Corregir posición</button>' +
        '<button type="button" class="btn" data-act="order" data-sym="' + esc(sym) + '">' + ICON.target + 'Orden de trading</button>' +
        '<button type="button" class="btn danger" data-act="remove" data-sym="' + esc(sym) + '">' + ICON.trash + 'Eliminar</button></div>';
    } else {
      h += detailOrders(sym);
      h += '<div class="sheet-actions"><button type="button" class="btn primary" data-act="buy" data-sym="' + esc(sym) + '">' + ICON.plus + 'Registrar compra</button>' +
        '<button type="button" class="btn" data-act="order" data-sym="' + esc(sym) + '">' + ICON.target + 'Orden de trading</button>' +
        '<button type="button" class="btn" data-act="unwatch" data-sym="' + esc(sym) + '">Dejar de seguir</button></div>';
    }
    h += '</div>' + sheetFootHTML();
    $('#detail-in').innerHTML = h;
  }

  function detailOrders(sym) {
    const os = (store.state.orders || []).filter((o) => o.sym === sym);
    if (!os.length) return '';
    return '<section><div class="sec-t">Órdenes pendientes</div><div class="scen">' + os.map((o) => '<div class="row"><span>' + esc(orderKind(o)) + ': ' +
      '<span class="pv">' + esc(fmt.qty(o.qty) + ' ' + sym) + '</span> a <b class="pv">' + esc(fmt.price(o.price)) + '</b></span><span style="display:flex;gap:8px;align-items:center">' +
      (o.hitAt ? ordStateHTML(o) : L('odist|' + o.id, 'ord-dist')) + ordActs(o) + '</span></div>').join('') + '</div></section>';
  }

  async function loadChart() {
    const sym = detailSym;
    const el = $('#chart');
    if (!sym || !el) return;
    const range = store.prefs.chartRange || 'd30';
    const req = ++chartReq;
    $$('#chart-tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.crange === range)));
    el.classList.add('loading');
    try {
      const pts = await market.chartSeries(sym, range);
      if (req !== chartReq || !el.isConnected) return;
      if (chartCtl) chartCtl.destroy();
      chartCtl = charts.priceChart(el, pts, { range, avg: avgOf(sym), privacy: store.prefs.privacy });
      chartAt = Date.now();
    } catch (e) {
      if (req !== chartReq || !el.isConnected) return;
      if (chartCtl) { chartCtl.destroy(); chartCtl = null; }
      el.innerHTML = '<div class="fig-msg">No se pudo cargar el gráfico (' + esc(e.message) + '). Intenta de nuevo en unos segundos.</div>';
    } finally {
      if (req === chartReq) el.classList.remove('loading');
    }
  }
  $('#dlg-detail').addEventListener('close', () => {
    detailSym = null;
    if (chartCtl) { chartCtl.destroy(); chartCtl = null; }
    $('#detail-in').innerHTML = '';
  });
  // Enter sobre el gráfico de precio abre las velas
  $('#detail-in').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.id === 'chart' && e.target.classList.contains('tap') && detailSym) { e.preventDefault(); openCandles(detailSym); }
  });

  /* ---------- Velas japonesas y estudio sencillo ---------- */
  let candleSym = null;
  let candleCtl = null;
  let candleReq = 0;
  let candleAt = 0;
  let candleTry = 0;
  let candleData = null; // { tf, list, approx, res, need }
  let candleDrawn = 0;

  const candleTf = () => study.tf(store.prefs.candleTf || '1d').id;
  /* Fecha del calendario (AAAA-MM-DD) ↔ medianoche local en ms */
  const ymd = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const fromYmd = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN; };
  /* Periodo a estudiar elegido (uno de la lista o «desde una fecha»), ya ajustado a la duración de la vela */
  function candlePeriod(tf) {
    const T = study.tf(tf);
    const from = fromYmd(store.prefs.candleFrom);
    if (store.prefs.candlePer === 'custom' && isNum(from) && from < Date.now()) {
      return { custom: true, from, need: Math.min(study.MAX_N, Math.ceil((Date.now() - from) / T.ms) + 1) };
    }
    const P = study.periodOf(tf, store.prefs.candlePer);
    return { custom: false, P, need: Math.round(P.ms / T.ms) };
  }

  function openCandles(sym) {
    if (!sym || !store.tracked().includes(sym)) return;
    candleSym = sym;
    candleData = null;
    renderCandlesShell();
    openSheet('dlg-candles');
    loadCandles();
  }

  function renderCandlesShell() {
    const sym = candleSym;
    makeSnap();
    const meta = store.coinMeta(sym);
    const tf = candleTf();
    const hasPos = isNum(avgOf(sym));
    let h = '<div class="sheet-top">' + sheetNavHTML(sym) + '<div class="sheet-h">' + coinCell(sym, 'Velas japonesas · ' + meta.name) +
      '<div class="px">' + L('price|' + sym, 'live-price', 'b') + '<span>' + L('chg24|' + sym, 'chg') + ' <span class="muted small">24h</span></span></div>' +
      '</div></div><div class="sheet-b">';
    h += '<section><div class="c-ctrl">' +
      '<div class="c-ctrl-g"><span class="c-lab" id="tf-lab">Cada vela dura</span><div class="seg tf-seg" id="tf-tabs" role="group" aria-labelledby="tf-lab">' +
      study.TFS.map((t) => '<button type="button" data-tf="' + t.id + '" aria-pressed="' + (t.id === tf) + '">' + t.label + '</button>').join('') +
      '</div></div>' +
      '<div class="c-ctrl-g"><label class="c-lab" for="per-sel">Periodo a estudiar</label><div class="per-row">' +
      '<select id="per-sel"></select><input type="date" id="per-from" aria-label="Estudiar desde esta fecha" hidden></div></div>' +
      '</div><p class="muted small c-sub" id="tf-sub"></p>' +
      '<div class="fig cfig" id="cchart" tabindex="0" role="img" aria-label="Gráfico de velas japonesas de ' + esc(sym) + '. Usa las flechas para recorrer las velas"></div>' +
      '<div class="c-levels" id="c-levels" aria-live="polite"></div>' +
      '<div class="legend-inline c-legend">' +
      '<span><i class="lg-c" style="background:var(--up)"></i>Subió</span><span><i class="lg-c" style="background:var(--down)"></i>Bajó</span>' +
      '<span><i style="width:16px;height:2px;background:var(--accent)"></i>Media 20</span><span><i style="width:16px;height:2px;background:var(--warn)"></i>Media 50</span>' +
      '<span><i style="width:16px;border-top:2px dashed var(--up)"></i>Soporte</span><span><i style="width:16px;border-top:2px dashed var(--down)"></i>Resistencia</span>' +
      (hasPos ? '<span><i style="width:16px;border-top:2px dashed var(--ink);opacity:.75"></i>Tu promedio</span>' : '') +
      '<span><b class="up" style="font-size:11px">▲</b><b class="down" style="font-size:11px;margin-right:5px">▼</b>Patrón</span></div>' +
      '<details class="how"><summary>¿Cómo leer una vela?</summary><div class="how-in">' + candleHowSVG() +
      '<p>Cada vela resume el precio durante un tiempo (15 minutos, 1 hora, 1 día…). <b class="up">Verde</b>: cerró más arriba de lo que abrió (subió). <b class="down">Roja</b>: cerró más abajo (bajó). ' +
      'El cuerpo va de la apertura al cierre; las líneas finas (mechas) marcan el precio más alto y el más bajo de ese tiempo. Toca o desliza el dedo sobre el gráfico para ver cada vela.</p></div></details></section>';
    h += '<section id="c-study" aria-live="polite"><p class="muted small">Preparando el estudio…</p></section></div>' + sheetFootHTML(sym);
    $('#candles-in').innerHTML = h;
  }

  function candleHowSVG() {
    const t = (x, y, s, anchor) => '<text x="' + x + '" y="' + y + '" font-size="11" fill="var(--ink-2)"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + ' dy="0.35em">' + s + '</text>';
    const tick = (x1, x2, y) => '<line x1="' + x1 + '" x2="' + x2 + '" y1="' + y + '" y2="' + y + '" stroke="var(--line-2)" stroke-width="1"/>';
    return '<svg class="how-svg" viewBox="0 0 250 132" width="250" height="132" role="img" aria-label="Vela verde: abre abajo y cierra arriba. Vela roja: abre arriba y cierra abajo.">' +
      '<line x1="34" x2="34" y1="10" y2="122" stroke="var(--up)" stroke-width="2"/><rect x="24" y="32" width="20" height="62" rx="2" fill="var(--up)"/>' +
      tick(46, 54, 10) + t(58, 10, 'Máximo') + tick(46, 54, 32) + t(58, 32, 'Cierre') + tick(46, 54, 94) + t(58, 94, 'Apertura') + tick(46, 54, 122) + t(58, 122, 'Mínimo') +
      '<line x1="160" x2="160" y1="10" y2="122" stroke="var(--down)" stroke-width="2"/><rect x="150" y="32" width="20" height="62" rx="2" fill="var(--down)"/>' +
      tick(172, 180, 10) + t(184, 10, 'Máximo') + tick(172, 180, 32) + t(184, 32, 'Apertura') + tick(172, 180, 94) + t(184, 94, 'Cierre') + tick(172, 180, 122) + t(184, 122, 'Mínimo') +
      '</svg>';
  }

  /* Pone el precio en vivo en la vela en curso (si es de los últimos 2 minutos) */
  function liveIntoLast(list) {
    const q = market.quote(candleSym);
    const last = list && list[list.length - 1];
    if (!last || !q || !isNum(q.price) || q.price <= 0 || Date.now() - q.ts > 120000) return false;
    if (!(isNum(last.end) && last.end > Date.now()) || last.c === q.price) return false;
    last.c = q.price;
    if (q.price > last.h) last.h = q.price;
    if (q.price < last.l) last.l = q.price;
    return true;
  }

  async function loadCandles(force) {
    const sym = candleSym;
    const el = $('#cchart');
    if (!sym || !el) return;
    const tf = candleTf();
    const req = ++candleReq;
    candleTry = Date.now();
    $$('#tf-tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === tf)));
    const per = candlePeriod(tf);
    syncPeriodCtl(tf, per);
    const quiet = candleData && candleData.tf === tf && candleData.need === per.need; // actualización de fondo: sin parpadeo
    if (!quiet) el.classList.add('loading');
    try {
      const d = await market.candles(sym, tf, force, per.need);
      if (req !== candleReq || !el.isConnected) return;
      if (!d.list.length) {
        if (candleCtl) { candleCtl.destroy(); candleCtl = null; }
        candleData = null;
        el.innerHTML = '<div class="fig-msg">' + (d.src === 'fixed' ? esc(sym) + ' es una moneda estable (≈ 1 USD): su precio casi no se mueve, así que no hay velas que estudiar.' : 'No hay datos de velas para esta moneda.') + '</div>';
        $('#c-study').innerHTML = '';
        return;
      }
      const list = d.list.map((c) => Object.assign({}, c));
      liveIntoLast(list);
      candleData = { tf, list, approx: d.approx, res: null, need: per.need };
      restudy();
      candleAt = Date.now();
    } catch (e) {
      if (req !== candleReq || !el.isConnected) return;
      if (candleCtl) { candleCtl.destroy(); candleCtl = null; }
      el.innerHTML = '<div class="fig-msg"><div>No se pudieron cargar las velas (' + esc(e.message) + ').<br><button type="button" class="btn sm" data-act="candleretry" style="margin-top:10px">Intentar de nuevo</button></div></div>';
      if (!candleData) $('#c-study').innerHTML = '';
    } finally {
      if (req === candleReq) el.classList.remove('loading');
    }
  }

  /* Opciones del periodo a estudiar para esta duración de vela */
  function syncPeriodCtl(tf, per) {
    const sel = $('#per-sel');
    const inp = $('#per-from');
    if (!sel || !inp) return;
    const opts = study.periodsFor(tf).map((P) => '<option value="' + P.id + '">' + esc(P.label) + '</option>').join('') +
      '<option value="custom">Desde una fecha…</option>';
    if (sel.dataset.tf !== tf) { sel.innerHTML = opts; sel.dataset.tf = tf; }
    sel.value = per.custom ? 'custom' : per.P.id;
    inp.hidden = !per.custom;
    inp.max = ymd(Date.now());
    if (per.custom && inp.value !== store.prefs.candleFrom) inp.value = store.prefs.candleFrom;
  }

  /* Línea de ayuda bajo los controles: cuántas velas se estudian y avisos */
  function periodSub() {
    const sub = $('#tf-sub');
    const r = candleData && candleData.res;
    if (!sub) return;
    if (!r || !r.ok) { sub.textContent = ''; return; }
    let t = r.n + ' velas de ' + r.tf.name + ' · ' + r.period;
    if (r.capped) t += '. Son demasiadas velas para un estudio: se toman las últimas ' + study.MAX_N + '. Para estudiar desde esa fecha, elige velas más largas.';
    else if (r.short) t += '. No hay datos más antiguos de esta moneda' + (candleData.approx ? ' en CoinGecko' : '') + '.';
    else if (r.n > 250) t += '. Con tantas velas se ven finas: ' + (r.tf.id === '1w' ? 'con un periodo más corto' : 'con velas más largas') + ' se ven mejor.';
    sub.textContent = t;
  }

  /* Calcula el estudio con las velas cargadas y redibuja gráfico y texto */
  function restudy() {
    if (!candleData || !candleSym) return;
    const per = candlePeriod(candleData.tf);
    candleData.res = study.analyze(candleData.list, {
      tf: candleData.tf, avg: avgOf(candleSym), now: Date.now(),
      per: per.custom ? null : per.P.id, from: per.custom ? per.from : null,
    });
    drawCandles();
    periodSub();
    renderLevels();
    renderStudy();
  }

  /* Soporte y resistencia, bien visibles justo debajo del gráfico */
  function renderLevels() {
    const box = $('#c-levels');
    const r = candleData && candleData.res;
    if (!box) return;
    if (!r || !r.ok) { box.innerHTML = ''; return; }
    const card = (list, sup) => {
      const L = list[0];
      const k = sup ? 'Soporte' : 'Resistencia';
      if (!L) {
        return '<div class="clv ' + (sup ? 'sup' : 'res') + '"><span class="clv-k">' + k + '</span><b>—</b><small>' +
          (sup ? 'El precio está en el punto más bajo del periodo: no hay un piso a la vista.' : 'El precio está en el punto más alto del periodo: no hay un techo a la vista.') + '</small></div>';
      }
      const L2 = list[1];
      return '<div class="clv ' + (sup ? 'sup' : 'res') + '"><span class="clv-k">' + k + '</span>' +
        '<b>' + esc(fmt.price(L.price)) + '</b>' +
        '<small><span class="clv-d">' + esc(fmt.pct(Math.abs(L.dist), { sign: false })) + (sup ? ' por debajo' : ' por encima') + ' del precio</span> · ' + esc(L.why) + '</small>' +
        (L2 ? '<small class="clv-2">' + k + ' 2: <b>' + esc(fmt.price(L2.price)) + '</b> (' + esc(fmt.pct(L2.dist)) + ')</small>' : '') + '</div>';
    };
    box.innerHTML = card(r.levels.sup, true) + card(r.levels.res, false);
  }

  function drawCandles() {
    const el = $('#cchart');
    const r = candleData && candleData.res;
    if (!el || !r) return;
    if (candleCtl) { candleCtl.destroy(); candleCtl = null; }
    if (!r.ok) { el.innerHTML = '<div class="fig-msg">' + esc(r.msg) + '</div>'; return; }
    candleCtl = CC.candles.chart(el, {
      view: r.view, ma20: r.ma20, ma50: r.ma50, levels: r.levels, patterns: r.patterns,
      avg: avgOf(candleSym), privacy: store.prefs.privacy, tf: candleData.tf,
    });
  }

  function renderStudy() {
    const box = $('#c-study');
    const r = candleData && candleData.res;
    if (!box || !r) return;
    if (!r.ok) { box.innerHTML = ''; return; }
    const T = r.tf;
    const dcls = (d) => (d > 0 ? 'up' : d < 0 ? 'down' : '');
    const tile = (k, v, sub, cls) => '<div class="sum-tile"><span>' + k + '</span><b' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</b><small>' + sub + '</small></div>';
    const per = r.period;
    const title = per.indexOf('desde') === 0 ? per : per.indexOf('el ') === 0 ? 'del ' + per.slice(3) : 'de ' + per;
    let h = '<div class="sec-t">Estudio ' + esc(title) + '<span class="grow"></span><span class="muted small">Velas de ' + esc(T.name) + (candleData.approx ? ' · aprox. (CoinGecko)' : '') + '</span></div>';
    h += '<p class="study-note">' + ICON.info + 'Lectura automática y educativa del gráfico. No es asesoría financiera ni una recomendación de compra o venta.</p>';
    h += '<div class="study-sum">' +
      tile('Tendencia', esc(r.trend.short), esc(r.trend.count), dcls(r.trend.dir)) +
      tile('Cambio del periodo', esc(fmt.pct(r.chg)), 'de ' + esc(fmt.price(r.first)) + ' a ' + esc(fmt.price(r.price)), fmt.dir(r.chg, 0.0005).replace('flat', '')) +
      tile('Volatilidad', esc(r.vol.label), '≈ ' + esc(fmt.pct(r.vol.pct, { sign: false })) + ' por vela') +
      (r.rsi ? tile('Fuerza (RSI)', String(r.rsi.v), esc(r.rsi.label), r.rsi.v >= 58 ? 'up' : r.rsi.v <= 42 ? 'down' : '') : tile('Fuerza (RSI)', '—', 'faltan velas')) +
      '</div>';
    h += '<p class="study-lead">' + esc(r.lead) + '</p>';
    if (r.avg) h += '<p class="study-avg pv">' + esc(r.avg.text) + '</p>';
    h += '<div class="study-cards">';
    // Tendencia
    h += '<article class="scard"><h3>Tendencia <span class="tag ' + dcls(r.trend.dir) + '">' + esc(r.trend.label) + '</span></h3>' +
      '<p class="what">Hacia dónde va el precio en el periodo. Se miran cuatro señales sencillas:</p>' +
      '<ul class="sig">' + r.trend.signals.map((s) => '<li data-d="' + (s.d > 0 ? 'up' : s.d < 0 ? 'down' : 'flat') + '">' + esc(s.text) + '</li>').join('') + '</ul>' +
      (r.rsi ? '<p><b>Fuerza del movimiento: ' + esc(r.rsi.label) + '</b> (RSI ' + r.rsi.v + ' de 100). ' + esc(r.rsi.text) + '</p><p class="what">El RSI compara las subidas con las bajadas de las últimas 14 velas: sobre 70 subió muy rápido; bajo 30 cayó muy rápido.</p>' : '') +
      '</article>';
    // Soportes y resistencias
    const lvRow = (L, k) => '<div class="lvl-row ' + (L.kind === 's' ? 'sup' : 'res') + '"><span><b>' + (L.kind === 's' ? 'Soporte' : 'Resistencia') + (k ? ' 2' : '') + ': ' + esc(fmt.price(L.price)) + '</b> <span class="muted">(' + esc(fmt.pct(L.dist)) + ')</span></span><span class="muted">' + esc(L.why) + '</span></div>';
    h += '<article class="scard"><h3>Soportes y resistencias</h3>' +
      '<p class="what"><b>Soporte</b>: precio donde antes aparecieron compradores y el precio rebotó hacia arriba (un piso). <b>Resistencia</b>: precio donde antes aparecieron vendedores y se frenó (un techo). Si se rompen, suelen cambiar de papel.</p>' +
      '<div class="lvl">' + r.levels.res.slice().reverse().map((L) => lvRow(L, r.levels.res.indexOf(L))).join('') +
      '<div class="lvl-now">Precio actual ' + esc(fmt.price(r.price)) + '</div>' +
      r.levels.sup.map((L, k) => lvRow(L, k)).join('') + '</div>' +
      r.levels.text.map((t) => '<p>' + esc(t) + '</p>').join('') + '</article>';
    // Volatilidad
    h += '<article class="scard"><h3>Volatilidad <span class="tag">' + esc(r.vol.label) + '</span></h3>' +
      '<p class="what">Cuánto sube y baja el precio. A más volatilidad, movimientos más bruscos en ambos sentidos.</p>' +
      r.vol.text.map((t) => '<p>' + esc(t) + '</p>').join('') + '</article>';
    // Medias móviles
    h += '<article class="scard"><h3>Medias móviles</h3>' +
      '<p class="what">Una media móvil es el precio promedio de las últimas velas (20, 50 o 200): suaviza los saltos y muestra la dirección de fondo. Si el precio está por encima de sus medias suele indicar fuerza; por debajo, debilidad.</p>' +
      r.ma.text.map((t) => '<p>' + esc(t) + '</p>').join('') + '</article>';
    // Patrones
    h += '<article class="scard scard-wide"><h3>Patrones de velas</h3>' +
      '<p class="what">Formas de una a tres velas que suelen anticipar un giro o confirmar la fuerza. Son pistas, no certezas: pesan más cerca de un soporte o una resistencia.</p>';
    if (r.recent.length) {
      h += '<div class="pats">' + r.recent.map((p) => '<div class="pat"><span class="pat-ic ' + dcls(p.bias) + '">' + (p.bias > 0 ? '▲' : p.bias < 0 ? '▼' : '●') + '</span><div><b>' + esc(p.name) + '</b> <span class="muted small">· vela ' + esc(p.when) + (p.latest ? ' (la última cerrada)' : '') + '</span><p>' + esc(p.text) + '</p></div></div>').join('') + '</div>';
    } else {
      h += '<p>Sin patrones claros en las últimas velas cerradas. Es normal: aparecen de vez en cuando.</p>';
    }
    const older = r.patterns.length - r.recent.length;
    const cw = ($('#cchart') || {}).clientWidth || 0;
    const thin = cw && (cw - 80) / r.n < 3; // velas muy finas: el gráfico solo marca los patrones recientes
    if (older > 0) {
      h += '<p class="what">Más atrás en el periodo hay ' + older + ' patr' + (older === 1 ? 'ón' : 'ones') +
        (thin ? '. Con tantas velas, en el gráfico solo se marcan los recientes; con velas más largas o un periodo más corto los verás todos.' : ' marcado' + (older === 1 ? '' : 's') + ' en el gráfico (▲ alcista, ▼ bajista, ● indecisión). Tócalos para ver su nombre.') + '</p>';
    }
    if (r.live) h += '<p class="what">La última vela todavía se está formando: los patrones se buscan solo en velas ya cerradas.</p>';
    h += '</article></div>';
    h += '<p class="muted small study-foot">Datos públicos de ' + (candleData.approx ? 'CoinGecko (velas aproximadas, sin volumen)' : 'Binance (pares USDT; 1 USDT ≈ 1 USD)') + '. Se actualiza cada minuto mientras esta vista está abierta. El estudio describe lo que pasó en el gráfico; no predice el futuro.</p>';
    box.innerHTML = h;
  }

  /* Precio en vivo → la vela en curso se mueve sin volver a pedir datos */
  function candleTick() {
    if (!candleSym || !candleData || !candleCtl || !$('#dlg-candles').open) return;
    const list = candleData.list;
    const last = list[list.length - 1];
    if (last && isNum(last.end) && Date.now() > last.end) {
      if (Date.now() - candleTry > 5000) loadCandles(true); // empezó una vela nueva
      return;
    }
    if (Date.now() - candleDrawn < 1000) return; // como mucho, un redibujo por segundo
    if (liveIntoLast(list)) { candleDrawn = Date.now(); candleCtl.update(); }
  }

  /* Periodo a estudiar: lista o fecha de inicio */
  $('#candles-in').addEventListener('change', (e) => {
    const t = e.target;
    if (!candleSym) return;
    if (t.id === 'per-sel') {
      if (t.value === 'custom') {
        const f = fromYmd(store.prefs.candleFrom);
        if (!(isNum(f) && f < Date.now())) {
          const P = candlePeriod(candleTf()).P || study.periodOf(candleTf());
          store.setPref('candleFrom', ymd(Date.now() - P.ms));
        }
      }
      store.setPref('candlePer', t.value);
      loadCandles();
      if (t.value === 'custom') { const inp = $('#per-from'); if (inp) inp.focus(); }
    } else if (t.id === 'per-from') {
      const f = fromYmd(t.value);
      if (!isNum(f) || f >= Date.now()) { toast('Elige una fecha anterior a hoy.', { err: true }); return; }
      store.setPref('candleFrom', t.value);
      loadCandles();
    }
  });

  $('#dlg-candles').addEventListener('close', () => {
    candleSym = null;
    candleReq++;
    candleData = null;
    if (candleCtl) { candleCtl.destroy(); candleCtl = null; }
    $('#candles-in').innerHTML = '';
  });

  /* ---------- Ajustes, respaldo, CSV ---------- */
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const today = () => localInput(Date.now()).slice(0, 10);

  function buildCSV() {
    const es = fmt.getStyle() === 'es';
    const sep = es ? ';' : ',';
    const n = (x, d) => (isNum(x) ? (es ? x.toFixed(d).replace('.', ',') : x.toFixed(d)) : '');
    const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
    const row = (a) => a.join(sep);
    const L2 = [];
    const T = makeSnap().T;
    L2.push(row([q('Posiciones al ' + fmt.dateTime(Date.now()))]));
    L2.push(row(['Moneda', 'Nombre', 'Monedas', 'Invertido USD', 'Precio promedio', 'Precio actual', 'Valor actual USD', 'Ganancia/pérdida USD', 'Ganancia/pérdida %'].map(q)));
    for (const sym of Object.keys(store.state.positions)) {
      const r = snap.rows.get(sym);
      const m = r.m;
      L2.push(row([q(sym), q(store.coinMeta(sym).name), n(m.qty, 10), n(m.invested, 2), n(m.avg, 10), n(r.q.price, 10), n(m.value, 2), n(m.pnl, 2), n(m.pnlPct * 100, 2)]));
    }
    L2.push(row([q('Disponible USD'), '', '', '', '', '', n(T.cash, 2)]));
    L2.push(row([q('Total'), '', '', n(T.invested, 2), '', '', n(T.total, 2), n(T.pnl, 2), n(T.pnlPct * 100, 2)]));
    L2.push('');
    if ((store.state.orders || []).length) {
      L2.push(row([q('Órdenes de trading pendientes')]));
      L2.push(row(['Moneda', 'Tipo', 'Precio objetivo', 'Cantidad', 'Total USD', 'Estado', 'Creada', 'Nota'].map(q)));
      for (const o of store.state.orders) {
        L2.push(row([q(o.sym), q(orderKind(o)), n(o.price, 10), n(o.qty, 10), n(o.usd, 2), q(o.hitAt ? 'Precio alcanzado ' + fmt.dateTime(o.hitAt) : 'Esperando'), q(localInput(o.created).replace('T', ' ')), q(o.note || '')]));
      }
      L2.push('');
    }
    L2.push(row([q('Movimientos')]));
    L2.push(row(['Fecha', 'Tipo', 'Moneda', 'Cantidad', 'Precio USD', 'Total USD', 'Ganancia realizada USD', 'Nota'].map(q)));
    for (const e of store.state.history) {
      L2.push(row([q(localInput(e.ts).replace('T', ' ')), q((TYPE[e.type] || [e.type])[0]), q(e.sym || 'USD'), n(e.qty, 10), n(e.price, 10), n(e.usd, 2), e.type === 'sell' ? n(e.pnl, 2) : '', q(e.note || '')]));
    }
    return '﻿' + L2.join('\r\n');
  }

  function openSettings(toSync) {
    $$('#set-theme input').forEach((i) => { i.checked = i.value === (store.prefs.theme || 'auto'); });
    $$('#set-num input').forEach((i) => { i.checked = i.value === (store.prefs.numStyle || 'en'); });
    $('#sync-err').textContent = '';
    renderSync();
    renderInstall();
    openDlg('dlg-settings');
    if (!CC.sync.connected) {
      CC.sync.flujoConfig().then((c) => { $('#sync-flujo').hidden = !c; });
    }
    if (toSync === 'install') setTimeout(() => $('#install-sec').scrollIntoView({ block: 'start' }), 60);
    else if (toSync) setTimeout(() => { $('#sync-sec').scrollIntoView({ block: 'start' }); if (!CC.sync.connected) $('#sync-key').focus(); }, 60);
  }

  /* ---------------- Instalar la app (ícono en el escritorio) ----------------
     El botón «Instalar app» está siempre a la vista (menos dentro de la app instalada). Si el navegador ya avisó que
     se puede instalar («beforeinstallprompt», Chrome y Edge), abre su ventana de instalación; si no (todavía no avisa,
     Safari, Firefox…), muestra los pasos exactos para ese navegador. */
  let installEvt = null;
  const INSTALLED_KEY = 'cc:installed:v1';
  function wasInstalled() { try { return localStorage.getItem(INSTALLED_KEY) === '1'; } catch (e) { return false; } }
  function setInstalled(v) { try { if (v) localStorage.setItem(INSTALLED_KEY, '1'); else localStorage.removeItem(INSTALLED_KEY); } catch (e) { /* sin espacio */ } }
  function isStandalone() {
    const mm = (q) => !!(window.matchMedia && matchMedia(q).matches);
    let app = mm('(display-mode: standalone)') || mm('(display-mode: window-controls-overlay)') || navigator.standalone === true;
    try {
      // Pantalla completa (F11) solo cuenta si esta misma ventana ya era la app instalada.
      if (app) sessionStorage.setItem('cc:app', '1');
      else if (mm('(display-mode: fullscreen)') && sessionStorage.getItem('cc:app') === '1') app = true;
    } catch (e) { /* sin sessionStorage */ }
    return app;
  }
  function browserKind() {
    const u = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Edg\//.test(u)) return 'edge';
    if (/Firefox\//.test(u)) return /Android/.test(u) ? 'otro-movil' : 'firefox';
    if (/OPR\/|SamsungBrowser/.test(u)) return /Android/.test(u) ? 'otro-movil' : 'otro';
    if (/Chrome\//.test(u)) return /Android/.test(u) ? 'chrome-android' : 'chrome';
    if (/Safari\//.test(u) && /Macintosh/.test(u)) return 'safari-mac';
    return 'otro';
  }
  const isWin = () => /Windows/.test(navigator.userAgent || '');
  const DRAG_TIP = '<p class="muted">Otra forma rápida (sin instalar): arrastra el ícono que está a la izquierda de la dirección (el candado o el de información del sitio) hasta el escritorio. Se crea un acceso directo que abre la página en el navegador.</p>';
  // En iPhone, iPad y Safari de Mac la app del ícono guarda sus datos aparte del navegador.
  function apartNote() {
    return '<p class="install-warn"><b>Importante:</b> aquí la app del ícono guarda sus datos aparte ' + (browserKind() === 'safari-mac' ? 'de Safari' : 'del navegador') + ' y se abre vacía. ' +
      (CC.sync && CC.sync.connected
        ? 'Como ya guardas en GitHub, al abrir el ícono ve a <b>Ajustes → Guardar en GitHub</b>, escribe tu clave única de Flujo y aparecen tus datos.'
        : 'Primero conecta <b>Guardar en GitHub</b> (más abajo) aquí; después, al abrir el ícono, ve a <b>Ajustes → Guardar en GitHub</b>, escribe tu clave única de Flujo y aparecen tus datos.') + '</p>';
  }
  const ol = (items) => '<ol>' + items.map((x) => '<li>' + x + '</li>').join('') + '</ol>';
  // Plan B en Windows: acceso directo creado con Windows (no instala nada ni pide permisos; sirve en laptops del trabajo
  // donde la empresa bloquea instalar apps desde el navegador). Con --app se abre en su propia ventana.
  const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');
  function winShortcut() {
    const url = appUrl();
    const chrome = browserKind() === 'chrome';
    const code = (t) => '<span class="copy-row"><code>' + esc(t) + '</code><button type="button" class="btn sm" data-act="copytxt" data-copy="' + esc(t) + '">Copiar</button></span>';
    const app = (exe) => code('"' + exe + '" --app=' + url);
    const target = chrome
      ? 'En «Escriba la ubicación del elemento» pega esto (abre la app en su propia ventana, con Chrome y tus mismos datos):' + app('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe') +
        '<span class="muted">Si al pulsar <b>Siguiente</b> Windows dice que no encuentra el archivo, prueba con esta (Chrome instalado solo para tu usuario):</span>' + app('%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe') +
        '<span class="muted">¿Tampoco? En Chrome abre <b>chrome://version</b>, copia la «Ruta del ejecutable» y úsala entre comillas, seguida de <code>--app=' + esc(url) + '</code>. O pega solo la dirección (abre la app como pestaña de Chrome):</span>' + code(url)
      : 'En «Escriba la ubicación del elemento» pega esto (abre la app en su propia ventana, con Edge y tus mismos datos):' + app('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe') +
        '<span class="muted">Si al pulsar <b>Siguiente</b> Windows dice que no encuentra el archivo, pega solo la dirección (abre la app como pestaña del navegador):</span>' + code(url);
    return '<div class="install-planb"><p><b>¿No te deja instalar o no aparece la opción?</b> (pasa en laptops del trabajo). Crea el ícono con Windows; no pide permisos de administrador.</p>' + ol([
      '<a class="btn sm" href="icons/control-cripto.ico" download="Control Cripto.ico">Descargar el ícono</a> y muévelo de Descargas a <b>Documentos</b> (para que no se borre).',
      'En el escritorio: clic derecho → <b>Nuevo</b> → <b>Acceso directo</b>.',
      target,
      '<b>Siguiente</b> → nombre: <b>Control Cripto</b> → <b>Finalizar</b>.',
      'Para poner el ícono: clic derecho en el acceso directo → <b>Propiedades</b> → <b>Cambiar icono…</b> → <b>Examinar…</b> → elige <b>Control Cripto.ico</b> en Documentos → <b>Aceptar</b> → <b>Aceptar</b>.',
      'Opcional, para la barra de tareas: clic derecho en el ícono → <b>Anclar a la barra de tareas</b> (en Windows 11 primero «Mostrar más opciones»).',
    ]) + '<p class="muted"><b>Si Windows no te deja crear accesos directos en el escritorio:</b> arrastra el ícono que está a la izquierda de la dirección hasta el escritorio; o guárdala en la barra de favoritos (<b>Ctrl+D</b>) y, para que ' + (chrome ? 'Chrome' : 'el navegador') + ' la abra solo al iniciar: <b>Configuración</b> → <b>Al iniciar</b> → <b>Abrir una página específica o un conjunto de páginas</b> → <b>Agregar una página nueva</b> → pega la dirección.</p></div>';
  }
  function installHow() {
    const how = installSteps();
    const k = browserKind();
    return isWin() && (k === 'edge' || k === 'chrome' || k === 'firefox' || k === 'otro') ? how + winShortcut() : how;
  }
  function installSteps() {
    switch (browserKind()) {
      case 'edge': return '<p><b>En Edge:</b></p>' + ol([
        'Pulsa <b>Instalar app</b> (arriba a la derecha) o, en Edge, menú <b>…</b> → <b>Aplicaciones</b> → <b>Instalar este sitio como aplicación</b>.',
        'En la ventana de Edge pulsa <b>Instalar</b>.',
        'Enseguida aparece otra ventana: <b>marca «Crear acceso directo en el escritorio»</b> (y «Anclar a la barra de tareas») y pulsa <b>Permitir</b>.',
      ]) + '<p class="muted">¿Ya la instalaste y no está en el escritorio? Escribe <b>edge://apps</b> en la barra de direcciones, en Control Cripto pulsa <b>…</b> o <b>Detalles</b> → <b>Crear acceso directo en el escritorio</b> (ahí también está «Anclar a la barra de tareas»).</p>' + DRAG_TIP;
      case 'chrome': return '<p><b>En Chrome:</b></p>' + ol([
        'Pulsa <b>Instalar app</b> (arriba a la derecha), o el ícono de <b>instalar</b> al final de la barra de direcciones (una pantalla con una flecha), o menú <b>⋮</b> → <b>Transmitir, guardar y compartir</b> → <b>Instalar Control Cripto…</b>',
        'En la ventana de Chrome pulsa <b>Instalar</b>.',
      ]) + (isWin()
        ? '<p class="muted">Queda en el menú Inicio. Si no ves el ícono en el escritorio: escribe <b>chrome://apps</b> en la barra de direcciones, clic derecho en Control Cripto → <b>Crear accesos directos…</b> → marca <b>Escritorio</b> → <b>Crear</b>. Para la barra de tareas: con la app abierta, clic derecho en su ícono de la barra → <b>Anclar a la barra de tareas</b>.</p>'
        : '<p class="muted">Queda en tus aplicaciones. Para dejarla en el Dock: con la app abierta, clic derecho en su ícono del Dock → <b>Opciones</b> → <b>Mantener en el Dock</b>.</p>') + DRAG_TIP;
      case 'chrome-android': return '<p><b>En Chrome:</b> menú <b>⋮</b> → <b>Agregar a la pantalla principal</b> (o <b>Instalar app</b>) → <b>Instalar</b>.</p>';
      case 'safari-mac': return '<p><b>En Safari</b> (macOS Sonoma o más nuevo): menú <b>Archivo</b> → <b>Agregar al Dock…</b> → <b>Agregar</b>. Queda en el Dock y en la carpeta Aplicaciones.</p>' + apartNote() + '<p class="muted">Si la instalas desde Chrome o Edge, la app usa los mismos datos de ese navegador.</p>';
      case 'ios': return '<p><b>En Safari:</b> botón <b>Compartir</b> (cuadro con flecha; si no lo ves, toca primero <b>···</b> junto a la dirección y luego <b>Compartir</b>) → desliza hacia abajo → <b>Agregar a pantalla de inicio</b> → <b>Agregar</b>. En Chrome del iPhone/iPad: <b>Compartir</b> → <b>Agregar a pantalla de inicio</b>.</p>' + apartNote();
      case 'firefox': return '<p><b>En Firefox:</b> ' + (isWin()
        ? 'pulsa el ícono de <b>alfiler</b> («Agregar pestaña a la barra de tareas») a la derecha de la barra de direcciones (Firefox 143 o más nuevo): queda el ícono en la barra de tareas y se abre en su propia ventana. Si no aparece (versión vieja o Firefox de Microsoft Store), abre esta misma dirección en <b>Edge</b> (viene con Windows) y pulsa <b>Instalar app</b>.'
        : 'no instala aplicaciones. Abre esta misma dirección en <b>Chrome</b>, <b>Edge</b> o <b>Safari</b> e instálala desde allí.') + '</p>' + DRAG_TIP;
      case 'otro-movil': return '<p>Busca en el menú de tu navegador <b>Agregar a la pantalla de inicio</b> o <b>Instalar</b>.</p>';
      default: return '<p>Busca en el menú de tu navegador la opción <b>Instalar</b>. Edge y Chrome la tienen.</p>' + DRAG_TIP;
    }
  }
  function renderInstall() {
    const inst = isStandalone();
    if (inst) setInstalled(true);
    const direct = !!installEvt && !inst;
    const done = !inst && !direct && wasInstalled();
    $('#btn-install').hidden = inst;
    $('#install-go').hidden = !direct;
    $('#install-status').innerHTML = inst
      ? '<b>Ya estás usando la app instalada.</b> Ábrela desde su ícono en el escritorio, la barra de tareas, el Dock o la pantalla de inicio.'
      : done
        ? '<b>Ya instalaste Control Cripto en este navegador.</b> Ábrela desde su ícono. Si no lo encuentras, mira abajo cómo crearlo de nuevo.'
        : direct
          ? 'Pulsa <b>Instalar Control Cripto</b> y confirma en la ventana del navegador. Queda un ícono que abre la app en su propia ventana, sin pestañas.'
          : 'Crea un ícono que abre la app en su propia ventana, como un programa. Sigue los pasos para tu navegador:';
    $('#install-how').innerHTML = inst ? '' : installHow();
    renderBanners();
  }
  async function doInstall() {
    const e = installEvt;
    if (!e) { openSettings('install'); return; }
    try {
      await e.prompt();
      const r = await e.userChoice;
      if (r && r.outcome === 'accepted') setInstalled(true);
    } catch (ex) { openSettings('install'); }
    installEvt = null; // cada aviso sirve una sola vez; si se puede ofrecer de nuevo, el navegador vuelve a avisar
    renderInstall();
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvt = e;
    setInstalled(false); // si el navegador ofrece instalar, no está instalada (p. ej. la desinstalaste)
    renderInstall();
  });
  window.addEventListener('appinstalled', () => {
    installEvt = null;
    setInstalled(true);
    renderInstall();
    toast(browserKind() === 'edge'
      ? 'Listo: Control Cripto quedó instalada. Si Edge muestra otra ventana, marca «Crear acceso directo en el escritorio» y pulsa Permitir.'
      : 'Listo: Control Cripto quedó instalada. Ábrela desde su ícono (menú Inicio, escritorio, barra de tareas o Dock).', { ms: 15000 });
  });
  if (window.matchMedia) {
    ['standalone', 'fullscreen'].forEach((m) => {
      try { matchMedia('(display-mode: ' + m + ')').addEventListener('change', () => renderInstall()); } catch (e) { /* navegadores viejos */ }
    });
  }

  /* ---------------- Sincronización con GitHub ---------------- */
  const SYNC_TXT = { off: 'No conectado', ok: 'Guardado en GitHub', pending: 'Cambios por subir…', syncing: 'Sincronizando…', error: 'Error al sincronizar', conflict: 'Elige qué versión conservar' };
  function renderSync() {
    const sy = CC.sync;
    const st = sy.status;
    const b = $('#btn-sync');
    b.dataset.s = st.state;
    b.innerHTML = st.state === 'off' ? ICON.cloudOff : st.state === 'ok' ? ICON.cloudOk : ICON.cloud;
    const t = SYNC_TXT[st.state] + (st.state === 'ok' && st.last ? ' · ' + fmt.time(st.last) : '') + (st.msg && st.state !== 'ok' ? ': ' + st.msg : '');
    b.title = t;
    b.setAttribute('aria-label', t);
    const w = sy.where;
    $('#sync-off').hidden = !!w;
    $('#sync-on').hidden = !w;
    $('#sync-status').innerHTML = w
      ? '<span class="sync-dot" data-s="' + st.state + '"></span><b>' + esc(SYNC_TXT[st.state]) + '</b>' + (st.last ? ' · ' + esc(fmt.dateTime(st.last)) : '') +
        '<br><span class="muted">Repositorio privado <b>' + esc(w.owner + '/' + w.repo) + '</b>, archivo <code>' + esc(w.path) + '</code>. Cada cambio se sube solo y queda en el historial de GitHub; en tus otros dispositivos se baja al abrir la app.</span>' +
        (st.msg ? '<br><span class="' + (st.state === 'error' ? 'down' : 'muted') + '">' + esc(st.msg) + '</span>' : '')
      : 'Conecta este dispositivo una vez y tus posiciones, órdenes y movimientos quedan guardados en tu repositorio privado de GitHub (el mismo de Flujo). En el iPhone o iPad abre esta misma página y conecta con tu clave única.';
    if (st.notice) {
      toast(st.notice, { undo: true });
      st.notice = '';
    }
    if (st.state === 'conflict' && st.conflict && !$('#dlg-conflict').open) {
      const c = st.conflict;
      const row = (a, v) => '<div class="row"><span>' + esc(a) + '</span><span>' + esc(v) + '</span></div>';
      $('#conflict-info').innerHTML = row('En GitHub (' + c.remoteInfo.device + (c.remoteInfo.updated ? ', ' + fmt.dateTime(Date.parse(c.remoteInfo.updated)) : '') + ')', c.remoteInfo.summary) +
        row('En este dispositivo (' + c.localInfo.device + ')', c.localInfo.summary);
      openDlg('dlg-conflict');
    }
    renderBanners();
  }

  async function syncConnect(fn, btn) {
    const err = $('#sync-err');
    err.textContent = '';
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Conectando…';
    try {
      await fn();
      $('#sync-key').value = '';
      $('#sync-token').value = '';
      renderSync();
      toast('Conectado: tus datos se guardan en GitHub');
    } catch (e) {
      err.textContent = e && e.message ? e.message : 'No se pudo conectar.';
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  }
  $('#sync-key-go').addEventListener('click', (e) => syncConnect(() => CC.sync.connectWithKey($('#sync-key').value), e.currentTarget));
  $('#sync-key').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#sync-key-go').click(); } });
  $('#sync-use-flujo').addEventListener('click', (e) => syncConnect(async () => {
    const c = await CC.sync.flujoConfig();
    if (!c) throw new Error('No encontré la conexión de Flujo en este dispositivo.');
    await CC.sync.connect(c);
  }, e.currentTarget));
  $('#sync-token-go').addEventListener('click', (e) => syncConnect(() => CC.sync.connect({
    owner: $('#sync-owner').value.trim(), repo: $('#sync-repo').value.trim(), branch: '', token: $('#sync-token').value.trim(),
  }), e.currentTarget));
  $('#sync-now').addEventListener('click', () => CC.sync.syncNow());
  $('#sync-disconnect').addEventListener('click', async () => {
    if (!(await confirmDlg('Desconectar este dispositivo', 'Este dispositivo deja de guardar en GitHub. Tus datos siguen aquí y en GitHub; puedes volver a conectar cuando quieras.', 'Desconectar'))) return;
    CC.sync.disconnect();
    renderSync();
  });
  $('#conflict-remote').addEventListener('click', () => { $('#dlg-conflict').close(); CC.sync.resolve('remote').then(() => { market.retrack(); toast('Listo: se usaron los datos de GitHub', { undo: true }); }); });
  $('#conflict-local').addEventListener('click', () => { $('#dlg-conflict').close(); CC.sync.resolve('local').then(() => toast('Listo: se subieron los datos de este dispositivo')); });
  $('#dlg-conflict').addEventListener('cancel', (e) => e.preventDefault());
  $('#set-theme').addEventListener('change', (e) => store.setPref('theme', e.target.value));
  $('#set-num').addEventListener('change', (e) => store.setPref('numStyle', e.target.value));
  $('#set-export').addEventListener('click', () => { download('control-cripto-respaldo-' + today() + '.json', store.exportJSON(), 'application/json'); toast('Respaldo descargado'); });
  $('#set-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(store.exportJSON()); toast('Respaldo copiado. Pégalo en un archivo o correo para guardarlo.'); } catch (e) { toast('No se pudo copiar; usa «Exportar respaldo».', { err: true }); }
  });
  $('#set-import').addEventListener('click', () => $('#set-file').click());
  $('#set-file').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const text = await f.text();
    if (!(await confirmDlg('Importar respaldo', 'Esto reemplaza las posiciones, el disponible y los movimientos de este navegador por los del archivo «' + f.name + '». Podrás deshacerlo.', 'Importar'))) return;
    try { store.importJSON(text); ordChecked.clear(); market.retrack(); toast('Respaldo importado', { undo: true }); } catch (ex) { toast(ex.message, { err: true }); }
  });
  $('#set-csv').addEventListener('click', () => download('control-cripto-' + today() + '.csv', buildCSV(), 'text/csv;charset=utf-8'));
  $('#set-demo').addEventListener('click', () => askDemo());
  $('#set-reset').addEventListener('click', async () => {
    const where = CC.sync && CC.sync.connected ? ' y también de GitHub (en todos tus dispositivos; la versión anterior queda en el historial de GitHub)' : ' de este navegador';
    if (!(await confirmDlg('Borrar todo', 'Se borran tus posiciones, disponible, órdenes y movimientos' + where + '. Te recomendamos exportar un respaldo antes. Podrás deshacerlo mientras no recargues la página.', 'Borrar todo'))) return;
    store.reset();
    market.retrack();
    $('#dlg-settings').close();
    toast('Datos borrados', { undo: true });
  });

  async function askDemo() {
    const has = Object.keys(store.state.positions).length || store.state.history.length;
    if (has && !(await confirmDlg('Cargar datos de ejemplo', 'Los datos de ejemplo reemplazan tus posiciones actuales. Podrás deshacerlo.', 'Cargar ejemplo'))) return;
    store.loadDemo();
    market.retrack();
    if ($('#dlg-settings').open) $('#dlg-settings').close();
    toast('Datos de ejemplo cargados con precios reales', { undo: true });
  }

  /* ================= Órdenes de trading ================= */
  const reservedCash = (exceptId) => (store.state.orders || [])
    .filter((o) => o.side === 'buy' && o.cash && o.id !== exceptId).reduce((a, o) => a + (o.usd || 0), 0);
  const buyOrdersUsd = () => (store.state.orders || []).filter((o) => o.side === 'buy').reduce((a, o) => a + (o.usd || 0), 0);
  const orderKind = (o) => (o.side === 'buy' ? (o.when === 'below' ? 'Compra límite' : 'Compra stop') : (o.when === 'above' ? 'Venta límite' : 'Stop-loss'));
  const whenText = (o) => (o.when === 'below' ? 'si baja a' : 'si sube a');
  const BASE_TITLE = document.title;

  function ordTag(sym) {
    const os = (store.state.orders || []).filter((o) => o.sym === sym);
    if (!os.length) return '';
    const hit = os.filter((o) => o.hitAt).length;
    const t = hit ? hit + (hit === 1 ? ' orden llegó a su precio: confírmala' : ' órdenes llegaron a su precio: confírmalas') : os.length + (os.length === 1 ? ' orden pendiente' : ' órdenes pendientes');
    return '<span class="ord-tag' + (hit ? ' hit' : '') + '" title="' + t + '" aria-label="' + t + '">' + (hit ? '!' : '◎') + '</span>';
  }

  function ordStateHTML(o) {
    return o.hitAt
      ? '<span class="ord-state hit" title="El precio llegó al objetivo el ' + esc(fmt.dateTime(o.hitAt)) + '">¡Llegó!</span><span class="sub-line muted">' + esc(fmt.dateTime(o.hitAt)) + '</span>'
      : '<span class="ord-state">Esperando</span>';
  }

  function ordActs(o, big) {
    const id = esc(o.id);
    return '<div class="ord-acts">' +
      '<button type="button" class="btn sm ' + (o.hitAt ? 'ok' : '') + '" data-act="ofill" data-id="' + id + '" title="' + (o.hitAt ? 'Confirmar: registrar la ' + (o.side === 'buy' ? 'compra' : 'venta') : 'Ya se ejecutó en mi exchange: registrarla ahora') + '">' + ICON.check + (o.hitAt ? 'Confirmar' : big ? 'Ya se ejecutó' : 'Ejecutada') + '</button>' +
      '<button type="button" class="icon-btn" data-act="oedit" data-id="' + id + '" title="Editar orden" aria-label="Editar orden de ' + esc(o.sym) + '">' + ICON.pencil + '</button>' +
      '<button type="button" class="icon-btn" data-act="ocancel" data-id="' + id + '" title="Cancelar orden" aria-label="Cancelar orden de ' + esc(o.sym) + '">' + ICON.x + '</button></div>';
  }

  function sellEst(o) {
    const p = store.state.positions[o.sym];
    if (o.side !== 'sell' || !p || !(p.qty > 0)) return '';
    const pnl = (o.price - p.invested / p.qty) * Math.min(o.qty, p.qty);
    return '<span class="sub-line pv ' + D(pnl) + '">G/P est. ' + esc(fmt.usd(pnl, { sign: true })) + '</span>';
  }

  /* ---------- Promedio si se ejecutan las compras pendientes (solo simulación) ---------- */
  function renderProj() {
    const st = store.state;
    const orders = st.orders || [];
    const syms = [...new Set(orders.filter((o) => o.side === 'buy').map((o) => o.sym))];
    const projs = syms.map((sym) => { const q = market.quote(sym); return calc.projectBuys(st.positions[sym], orders, sym, q && q.price); }).filter(Boolean);
    $('#sec-proj').hidden = !projs.length;
    if (!projs.length) { $('#proj-body').innerHTML = ''; return; }
    // Bajar el promedio es lo que se busca al comprar más barato: se muestra en verde.
    const chgTag = (x) => (isNum(x) ? '<span class="proj-chg pv ' + (x < -1e-7 ? 'up' : x > 1e-7 ? 'down' : 'flat') + '">' + esc(fmt.pct(x)) + '</span>' : '');
    let h = '';
    for (const p of projs) {
      const sym = p.sym;
      const hasNow = isNum(p.start.avg);
      h += '<div class="proj">' +
        '<div class="proj-now">' + coinCell(sym, hasNow ? 'Promedio hoy' : 'Sin posición aún') +
        '<div class="proj-v">' + (hasNow ? '<b class="pv">' + esc(fmt.price(p.start.avg)) + '</b><span class="sub-line pv">' + esc(fmt.qty(p.start.qty) + ' ' + sym) + '</span>' : '<span class="muted">—</span>') + '</div></div>' +
        '<ol class="proj-steps">';
      p.steps.forEach((s, i) => {
        const o = s.order;
        h += '<li><span class="proj-n" aria-hidden="true">' + (i + 1) + '</span>' +
          '<span class="proj-what">Compra <b class="pv">' + esc(fmt.usd(o.usd)) + '</b> a <b class="pv">' + esc(fmt.price(o.price)) + '</b>' +
          (o.hitAt ? ' <span class="ord-state hit">¡Llegó!</span>' : '') + '</span>' +
          '<span class="proj-avg"><span class="muted">promedio</span> <b class="pv">' + esc(fmt.price(s.avg)) + '</b>' + chgTag(s.chg) + '</span></li>';
      });
      h += '</ol>' +
        '<div class="proj-end"><span class="proj-end-l">Promedio final</span> <b class="pv proj-end-v">' + esc(fmt.price(p.end.avg)) + '</b>' + chgTag(p.chg) +
        '<span class="proj-end-d pv">' + esc(fmt.qty(p.end.qty) + ' ' + sym) + ' · ' + esc(fmt.usd(p.end.invested)) + ' invertidos' + (p.start.invested > 0 ? ' (+' + esc(fmt.usd(p.usd)) + ')' : '') + '</span></div>' +
        '</div>';
    }
    $('#proj-body').innerHTML = h + '<p class="proj-note">Primero la compra más cercana al precio actual. Las ventas pendientes no cambian el promedio. Es solo un cálculo: tus datos cambian cuando confirmas cada orden.</p>';
  }

  function renderOrders() {
    renderProj();
    const list = (store.state.orders || []).slice();
    const body = $('#ord-body');
    const hits = list.filter((o) => o.hitAt).length;
    document.title = (hits ? '🔔 (' + hits + ') ' : '') + BASE_TITLE;
    $('#ord-sub').textContent = list.length
      ? list.length + (list.length === 1 ? ' orden' : ' órdenes') + (hits ? ' · ' + hits + (hits === 1 ? ' lista' : ' listas') + ' para confirmar' : ' esperando el precio')
      : 'Compra o venta a un precio objetivo: cuando llegue, solo confirmas';
    const nb = $('#btn-notify');
    nb.hidden = !(list.length && 'Notification' in window && Notification.permission === 'default');
    if (!list.length) {
      body.innerHTML = '<div class="ord-empty"><p>¿Pusiste una orden en tu exchange? Regístrala aquí con su precio objetivo. La app vigila el precio (también mientras estuvo cerrada) y cuando llegue te avisa: confirmas con un toque y las monedas se suman o se restan de tu posición.</p>' +
        '<button type="button" class="btn" data-act="order">' + ICON.target + 'Nueva orden</button></div>';
      return;
    }
    const dist = (o) => { const q = market.quote(o.sym); const d = calc.orderDistance(o, q && q.price); return isNum(d) ? Math.abs(d) : 9; };
    list.sort((a, b) => (b.hitAt ? 1 : 0) - (a.hitAt ? 1 : 0) || (a.hitAt && b.hitAt ? a.hitAt - b.hitAt : dist(a) - dist(b)));
    let tr = '';
    let cards = '';
    for (const o of list) {
      const sym = o.sym;
      const cashNote = o.cash ? '<span class="sub-line muted">' + (o.side === 'buy' ? 'con disponible' : 'al disponible') + '</span>'
        : o.side === 'buy' && store.state.cash > 0 ? '<span class="sub-line muted">sin usar disponible</span>' : '';
      tr += '<tr class="' + (o.hitAt ? 'ord-hit' : '') + '">' +
        '<td class="l">' + coinCell(sym, orderKind(o), ' <span class="type-tag ' + o.side + '">' + (o.side === 'buy' ? 'Compra' : 'Venta') + '</span>') + '</td>' +
        '<td><b class="pv">' + esc(fmt.price(o.price)) + '</b><span class="sub-line muted">' + whenText(o) + '</span></td>' +
        '<td class="pv">' + esc(fmt.qty(o.qty) + ' ' + sym) + '</td>' +
        '<td><span class="pv">' + esc(fmt.usd(o.usd)) + '</span>' + cashNote + sellEst(o) + '</td>' +
        '<td>' + L('price|' + sym, 'live-price') + '</td>' +
        '<td>' + L('odist|' + o.id, 'ord-dist') + '</td>' +
        '<td class="l">' + ordStateHTML(o) + (o.note ? '<span class="sub-line muted" style="white-space:normal">' + esc(o.note) + '</span>' : '') + '</td>' +
        '<td>' + ordActs(o) + '</td></tr>';
      cards += '<article class="pcard' + (o.hitAt ? ' ord-hit' : '') + '">' +
        '<div class="pcard-h">' + coinCell(sym, orderKind(o)) + '<div class="px">' + L('price|' + sym, 'live-price', 'b') + L('odist|' + o.id, 'ord-dist') + '</div></div>' +
        '<dl class="pcard-g">' +
        '<div><dt>' + (o.side === 'buy' ? 'Comprar' : 'Vender') + ' ' + whenText(o) + '</dt><dd class="pv">' + esc(fmt.price(o.price)) + '</dd></div>' +
        '<div><dt>Cantidad</dt><dd class="pv">' + esc(fmt.qty(o.qty) + ' ' + sym) + '</dd></div>' +
        '<div><dt>' + (o.side === 'buy' ? 'Inviertes' : 'Recibes') + '</dt><dd><span class="pv">' + esc(fmt.usd(o.usd)) + '</span>' + sellEst(o) + '</dd></div>' +
        '<div><dt>Estado</dt><dd>' + ordStateHTML(o) + '</dd></div>' +
        '</dl>' + ordActs(o, true) + '</article>';
    }
    body.innerHTML = '<div class="scroll ord-table"><table class="tbl"><thead><tr><th class="l">Orden</th><th>Precio objetivo</th><th>Cantidad</th><th>Total USD</th><th>Precio actual</th><th>Falta</th><th class="l">Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>' +
      tr + '</tbody></table></div><div class="ord-cards">' + cards + '</div>';
  }

  /* ---------- Detección: ¿llegó el precio? ---------- */
  const ordChecked = new Map(); // id → hasta cuándo ya se revisó el historial de precios (sin activarse)
  const ordDeepFail = new Set(); // órdenes cuyo historial no se pudo revisar (sin conexión, error)
  let ordDeepBusy = false;
  let ordDeepAgain = false;
  const pendingOrders = () => (store.state.orders || []).filter((o) => !o.hitAt);

  function markHits(hits) {
    const ok = hits.filter((h) => { const o = store.state.orders.find((x) => x.id === h.id); return o && !o.hitAt && o.created === h.created; });
    if (!ok.length) return;
    store.patch((s) => {
      for (const h of ok) {
        const o = s.orders.find((x) => x.id === h.id);
        if (o && !o.hitAt) { o.hitAt = h.at; o.hitPrice = h.price; }
      }
    });
    for (const h of ok) { const o = store.state.orders.find((x) => x.id === h.id); if (o) notifyHit(o); }
  }

  function checkLive() {
    const hits = [];
    const now = Date.now();
    let deep = false;
    for (const o of pendingOrders()) {
      const q = market.quote(o.sym);
      // Solo precios observados después de crear la orden y recientes (no el caché de otra visita).
      if (q && isNum(q.price) && q.ts > o.created && now - q.ts < 120000 && calc.orderHit(o, q.price, q.price)) {
        // Si la app estuvo cerrada, la orden pudo activarse antes: primero se revisa el historial (hora real).
        if (!ordChecked.has(o.id) && !ordDeepFail.has(o.id)) { deep = true; continue; }
        hits.push({ id: o.id, created: o.created, at: now, price: q.price });
      }
    }
    markHits(hits);
    if (deep) checkHistory();
  }

  async function checkHistory() {
    if (ordDeepBusy) { ordDeepAgain = true; return; }
    if (!navigator.onLine) return;
    const list = pendingOrders();
    if (!list.length) return;
    ordDeepBusy = true;
    const hits = [];
    try {
      for (const o of list) {
        const from = Math.max(o.created, ordChecked.get(o.id) || 0);
        const now = Date.now();
        try {
          const cs = await market.rangeSince(o.sym, from);
          const c = cs.find((k) => calc.orderHit(o, k[2], k[1]));
          ordDeepFail.delete(o.id);
          if (c) hits.push({ id: o.id, created: o.created, at: Math.max(c[0], o.created), price: o.price });
          else ordChecked.set(o.id, now - 120000);
        } catch (e) { ordDeepFail.add(o.id); /* se reintenta en la próxima revisión */ }
      }
    } finally {
      ordDeepBusy = false;
    }
    markHits(hits);
    if (ordDeepAgain) { ordDeepAgain = false; checkHistory(); }
  }

  function notifyHit(o) {
    const txt = (o.side === 'buy' ? 'Compra' : 'Venta') + ' de ' + fmt.qty(o.qty) + ' ' + o.sym + ': el precio llegó a ' + fmt.price(o.price);
    toast(txt, { action: ['Confirmar', () => fillOrderUI(o.id)], ms: 20000 });
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      systemNotify('Orden alcanzada · ' + o.sym, { body: txt + '. Abre la app y confírmala.', tag: 'cc-' + o.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
    }
  }
  function systemNotify(title, opts) {
    const viaCtor = () => { try { new Notification(title, opts); } catch (e) { /* sin notificaciones */ } };
    if (navigator.serviceWorker && window.isSecureContext) {
      navigator.serviceWorker.getRegistration().then((r) => (r && r.active && r.showNotification ? r.showNotification(title, opts) : viaCtor())).catch(viaCtor);
    } else viaCtor();
  }

  function fillOrderUI(id) {
    const o = (store.state.orders || []).find((x) => x.id === id);
    if (!o) return;
    let e;
    try {
      e = store.commit((o.side === 'buy' ? 'Compra' : 'Venta') + ' de ' + o.sym + ' (orden)', (s) => calc.fillOrder(s, id, { ts: o.hitAt || Date.now() }));
    } catch (ex) {
      toast(ex.message, { err: true, action: ['Editar', () => openOrder(null, id)], ms: 12000 });
      return;
    }
    ordChecked.delete(id);
    market.retrack();
    toast(o.side === 'buy'
      ? 'Listo: +' + fmt.qty(e.qty) + ' ' + o.sym + ' a ' + fmt.price(e.price) + ' sumadas a tu posición'
      : 'Listo: vendiste ' + fmt.qty(e.qty) + ' ' + o.sym + ' · ganancia realizada ' + fmt.usd(e.pnl, { sign: true }), { undo: true });
  }

  function cancelOrderUI(id) {
    const o = (store.state.orders || []).find((x) => x.id === id);
    if (!o) return;
    store.commit('Cancelar orden de ' + o.sym, (s) => calc.cancelOrder(s, id));
    ordChecked.delete(id);
    toast('Orden de ' + o.sym + ' cancelada', { undo: true });
  }

  async function askNotify() {
    if (!('Notification' in window)) return;
    try { await Notification.requestPermission(); } catch (e) { /* ignorado */ }
    renderOrders();
    if (Notification.permission === 'granted') toast('Listo: te avisaré cuando una orden llegue a su precio (con la app abierta, aunque esté en otra pestaña).');
  }

  /* ---------- Formulario de orden ---------- */
  const ordF = { id: null, sym: null, side: 'buy', live: NaN };
  const ordLink = linked($('#form-order'), { usd: '#order-usd', price: '#order-price', qty: '#order-qty' }, ['price', 'usd'], orderUpdate, { pin: 'price', keepUsd: () => ordF.side === 'buy' });
  coinPicker($('#order-coin'), $('#order-coin-list'), async (it) => {
    try { pickOrder(await resolvePick(it)); } catch (e) { $('#order-err').textContent = e.message; }
  });
  const pricePlain = (x) => fmt.plain(x, Math.min(10, Math.max(2, fmt.priceDecimals(x) + 1)));

  function setSide(side, recompute) {
    ordF.side = side;
    $$('#order-side button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === side)));
    $('#order-usd-l').firstChild.textContent = side === 'buy' ? 'Dólares a invertir (USD)' : 'Total a recibir (USD)';
    $('#order-qty-l').firstChild.textContent = side === 'buy' ? 'Monedas que recibirás' : 'Monedas a vender';
    $('#order-cash-l').textContent = side === 'buy' ? 'Pagar con mi disponible USD al confirmar (queda reservado)' : 'Sumar lo recibido a mi disponible USD al confirmar';
    $('#order-qpcts').hidden = side !== 'sell';
    if (recompute) {
      ordLink.reset(side === 'buy' ? ['price', 'usd'] : ['price', 'qty']);
      // Las compras salen del disponible salvo que se desmarque en esa orden (no se recuerda: así no se cuela sin reservar).
      $('#order-cash').checked = side === 'buy' ? store.state.cash > 0 : store.prefs.toCash !== false;
      ordLink.compute();
    }
    renderOrderPcts();
    orderUpdate();
  }

  function renderOrderPcts() {
    const live = ordF.live;
    const el = $('#order-pcts');
    if (!ordF.sym || !isNum(live)) { el.innerHTML = ''; return; }
    const steps = ordF.side === 'buy' ? [-0.01, -0.02, -0.03, -0.05, -0.1] : [0.01, 0.02, 0.03, 0.05, 0.1];
    el.innerHTML = steps.map((p) => '<button type="button" class="chip-btn plain" data-opct="' + p + '">' + (p > 0 ? '+' : '−') + Math.abs(p * 100) + '%</button>').join('');
    const pos = store.state.positions[ordF.sym];
    if (ordF.side === 'sell' && pos && pos.qty > 0) {
      el.innerHTML += [0.05, 0.1, 0.2].map((p) => '<button type="button" class="chip-btn plain" data-oavg="' + p + '" title="Tu precio promedio + ' + p * 100 + '%">Prom. +' + p * 100 + '%</button>').join('');
    }
  }

  function openOrder(sym, id, side) {
    const o = id ? (store.state.orders || []).find((x) => x.id === id) : null;
    if (id && !o) return;
    $('#form-order').reset();
    ordF.id = o ? o.id : null;
    ordF.sym = null;
    ordF.live = NaN;
    $('#order-err').textContent = '';
    $('#order-title').textContent = o ? 'Editar orden' : 'Nueva orden';
    $('#order-submit').textContent = o ? 'Guardar cambios' : 'Guardar orden';
    $('#order-quick').innerHTML = coins.QUICK.map((s) => '<button type="button" class="chip-btn" data-opick="' + s + '">' + coinImg(s) + s + '</button>').join('');
    $('#order-coin-field').hidden = false;
    $('#order-picked').hidden = true;
    const sd = o ? o.side : side || (sym && store.state.positions[sym] && side === 'sell' ? 'sell' : 'buy');
    setSide(sd, !o);
    if (o) {
      $('#order-price').value = pricePlain(o.price);
      $('#order-qty').value = fmt.plain(o.qty, 10);
      $('#order-usd').value = fmt.plain(o.usd, 2);
      $('#order-cash').checked = o.cash;
      $('#order-note').value = o.note || '';
      ordLink.reset(['price', 'qty']);
      ordLink.mark();
    }
    openDlg('dlg-order');
    if (o || sym) pickOrder(o ? o.sym : sym, !!o);
    else setTimeout(() => $('#order-coin').focus(), 40);
  }

  async function pickOrder(sym, keep) {
    ordF.sym = sym;
    const q = market.quote(sym);
    ordF.live = q && isNum(q.price) ? q.price : NaN;
    $('#order-coin-field').hidden = true;
    const card = $('#order-picked');
    card.hidden = false;
    card.innerHTML = pickedCard(sym, ordF.id ? '' : '<button type="button" class="link-btn" data-act="orderchange">Cambiar</button>');
    $('#order-err').textContent = '';
    renderOrderPcts();
    orderUpdate();
    paintLive();
    if (!keep) setTimeout(() => $('#order-price').focus(), 40);
    try {
      const p = await market.peekPrice(sym);
      if (ordF.sym !== sym || !isNum(p)) return;
      ordF.live = p;
      card.innerHTML = pickedCard(sym, ordF.id ? '' : '<button type="button" class="link-btn" data-act="orderchange">Cambiar</button>');
      renderOrderPcts();
      orderUpdate();
      paintLive();
    } catch (e) { /* sin precio actual: el usuario escribe el objetivo */ }
  }

  /* Orden que se está editando, si el precio objetivo, el tipo y la moneda no cambiaron (conserva su dirección). */
  function sameEdited(side, price) {
    const o = ordF.id && (store.state.orders || []).find((x) => x.id === ordF.id);
    return o && o.side === side && o.sym === ordF.sym && isNum(price) && $('#order-price').value.trim() === pricePlain(o.price) ? o : null;
  }
  function freshLive(sym) {
    const q = market.quote(sym);
    return q && isNum(q.price) && q.price > 0 && Date.now() - q.ts < 120000 ? q.price : ordF.live;
  }
  function orderUpdate() {
    const sym = ordF.sym;
    const side = ordF.side;
    const price = fmt.parse($('#order-price').value);
    const qty = fmt.parse($('#order-qty').value);
    const usd = fmt.parse($('#order-usd').value);
    const live = ordF.live;
    const same = sameEdited(side, price);
    const when = same ? same.when : calc.orderWhen(side, price, live);
    let ph = sym && isNum(live) ? 'Precio actual ' + fmt.price(live) : '';
    if (price > 0 && isNum(live) && live > 0) ph += ' · objetivo ' + fmt.pct(price / live - 1) + ' → se activa cuando ' + sym + (when === 'below' ? ' baje a ' + fmt.price(price) + ' o menos' : ' suba a ' + fmt.price(price) + ' o más');
    $('#order-price-hint').textContent = ph;
    $('#order-usd-hint').textContent = isNum(usd) ? '= ' + fmt.usd(usd) : '';
    const pos = sym && store.state.positions[sym];
    if (side === 'sell') {
      $('#order-qty-hint').innerHTML = pos ? 'Tienes <b class="pv">' + esc(fmt.qty(pos.qty) + ' ' + sym) + '</b> · tu promedio <b class="pv">' + esc(fmt.price(pos.qty > 0 ? pos.invested / pos.qty : NaN)) + '</b>' : (sym ? 'No tienes ' + esc(sym) + ' registrado para vender.' : '');
    } else {
      $('#order-qty-hint').textContent = isNum(qty) && sym ? '= ' + fmt.qty(qty) + ' ' + sym + '. Si tu exchange te dará otra cantidad (comisión), corrígela: el precio objetivo y los USD no cambian.' : '';
    }
    const out = [];
    if (sym && price > 0 && qty > 0) {
      out.push(['Orden', (side === 'buy' ? 'Comprar ' : 'Vender ') + fmt.qty(qty) + ' ' + sym + ' a ' + fmt.price(price)]);
      if (isNum(live) || same) out.push(['Se activa', when === 'below' ? 'cuando baje a ' + fmt.price(price) + ' o menos' : 'cuando suba a ' + fmt.price(price) + ' o más']);
      if (side === 'buy') {
        if (pos && pos.qty > 0 && usd >= 0) out.push(['Tu precio promedio', fmt.price(pos.invested / pos.qty) + ' → ' + fmt.price((pos.invested + usd) / (pos.qty + qty))]);
        if ($('#order-cash').checked && usd >= 0) {
          const free = store.state.cash - reservedCash(ordF.id) - usd;
          out.push(['Disponible libre después de reservar', fmt.usd(free) + (free < -0.004 ? ' (no alcanza)' : '')]);
        }
      } else if (pos && pos.qty > 0) {
        const avg = pos.invested / pos.qty;
        const pnl = (price - avg) * Math.min(qty, pos.qty);
        out.push(['Ganancia estimada', fmt.usd(pnl, { sign: true }) + ' (' + fmt.pct(price / avg - 1) + ' vs. tu promedio)']);
        out.push(['Te quedarán', fmt.qty(Math.max(0, pos.qty - qty)) + ' ' + sym]);
      }
    }
    $('#order-summary').innerHTML = out.map((r) => '<div class="row"><span>' + esc(r[0]) + '</span><span class="pv">' + esc(r[1]) + '</span></div>').join('');
  }
  $('#order-cash').addEventListener('change', orderUpdate);
  $('#order-live').addEventListener('click', () => {
    if (!isNum(ordF.live)) return;
    $('#order-price').value = pricePlain(ordF.live);
    ordLink.touch('price');
  });
  $('#form-order').addEventListener('click', (e) => {
    const t = e.target;
    const sb = t.closest('[data-side]');
    if (sb) { if (sb.dataset.side !== ordF.side) setSide(sb.dataset.side, true); return; }
    const op = t.closest('[data-opick]');
    if (op) { pickOrder(op.dataset.opick); return; }
    const pc = t.closest('[data-opct]');
    if (pc && isNum(ordF.live)) { $('#order-price').value = pricePlain(ordF.live * (1 + +pc.dataset.opct)); ordLink.touch('price'); return; }
    const av = t.closest('[data-oavg]');
    const pos = ordF.sym && store.state.positions[ordF.sym];
    if (av && pos && pos.qty > 0) { $('#order-price').value = pricePlain((pos.invested / pos.qty) * (1 + +av.dataset.oavg)); ordLink.touch('price'); return; }
    const qp = t.closest('[data-qpct]');
    if (qp && pos) { $('#order-qty').value = fmt.plain(+qp.dataset.qpct === 1 ? pos.qty : pos.qty * +qp.dataset.qpct, 10); ordLink.touch('qty'); }
  });

  $('#form-order').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = (m) => { $('#order-err').textContent = m; };
    const sym = ordF.sym;
    if (!sym) return err('Elige una moneda.');
    let price = fmt.parse($('#order-price').value);
    const same = sameEdited(ordF.side, price);
    if (same) price = same.price; // el campo muestra el precio redondeado: no cuenta como cambio
    // La dirección (se activa al bajar o al subir) sale del precio actual: nunca se adivina.
    let cur = freshLive(sym);
    if (!same && !isNum(cur)) {
      try { const p = await market.peekPrice(sym); if (isNum(p) && p > 0) cur = ordF.live = p; } catch (ex) { /* sin precio */ }
      if (!isNum(cur)) return err('No pude obtener el precio actual de ' + sym + ' para saber si la orden se activa al bajar o al subir. Revisa tu conexión e inténtalo de nuevo.');
    }
    let qty = fmt.parse($('#order-qty').value);
    const usd = fmt.parse($('#order-usd').value);
    const pos = store.state.positions[sym];
    if (ordF.side === 'sell' && pos && qty > pos.qty && qty <= pos.qty * (1 + 1e-6)) qty = pos.qty;
    const cash = $('#order-cash').checked;
    const data = {
      sym, side: ordF.side, price, qty, usd: isNum(usd) && usd >= 0 ? usd : qty * price,
      cash, note: $('#order-note').value.trim(), cur,
    };
    if (same) data.when = same.when;
    const editing = ordF.id;
    let saved = null;
    try {
      if (editing) store.commit('Editar orden de ' + sym, (s) => { saved = calc.updateOrder(s, editing, data); });
      else store.commit('Orden de ' + sym, (s) => { saved = calc.addOrder(s, data); });
    } catch (ex) { return err(ex.message); }
    if (editing) ordChecked.delete(editing);
    if (ordF.side === 'sell') store.setPref('toCash', cash);
    $('#dlg-order').close();
    market.retrack();
    const when = saved ? saved.when : calc.orderWhen(ordF.side, price, cur);
    toast((editing ? 'Orden actualizada: ' : 'Orden guardada: ') + (ordF.side === 'buy' ? 'comprar ' : 'vender ') + fmt.qty(qty) + ' ' + sym + ' cuando ' + (when === 'below' ? 'baje a ' : 'suba a ') + fmt.price(price), { undo: true });
  });

  /* ================= Posiciones iniciales (varias a la vez) ================= */
  let initRows = [];
  let initSeq = 0;
  const initMode = () => { const c = $('#init-mode input:checked'); return c ? c.value : 'usd'; };

  function initRowHTML(n) {
    return '<div class="init-row" data-row="' + n + '">' +
      '<div class="field init-coin"><label for="init-coin-' + n + '">Moneda</label>' +
      '<div class="combo" data-combo><input id="init-coin-' + n + '" type="text" autocomplete="off" spellcheck="false" placeholder="BTC, ETH, Solana…" role="combobox" aria-expanded="false" aria-controls="init-coin-' + n + '-list" aria-autocomplete="list"><ul id="init-coin-' + n + '-list" role="listbox" hidden></ul></div>' +
      '<div class="coin-picked" data-picked hidden></div></div>' +
      '<div class="field"><label for="init-qty-' + n + '">Monedas que tengo</label><input id="init-qty-' + n + '" data-f="qty" type="text" inputmode="decimal" autocomplete="off" placeholder="Ej. 0.05"></div>' +
      '<div class="field"><label for="init-val-' + n + '" data-vl></label><input id="init-val-' + n + '" data-f="val" type="text" inputmode="decimal" autocomplete="off" data-money></div>' +
      '<button type="button" class="icon-btn rm" data-rmrow="' + n + '" title="Quitar fila" aria-label="Quitar fila">' + ICON.x + '</button>' +
      '<div class="row-hint" data-hint></div></div>';
  }

  function initLabels() {
    const usd = initMode() === 'usd';
    $$('#init-rows [data-vl]').forEach((l) => { l.textContent = usd ? 'USD invertidos (total)' : 'Precio promedio (USD)'; });
    $$('#init-rows [data-f="val"]').forEach((i) => { i.placeholder = usd ? 'Ej. 3500 o 2000+1500' : 'Ej. 65000'; });
  }

  function addInitRow(sym) {
    const n = ++initSeq;
    $('#init-rows').insertAdjacentHTML('beforeend', initRowHTML(n));
    const el = $('#init-rows [data-row="' + n + '"]');
    const r = { n, sym: null, el };
    initRows.push(r);
    mathOps($('[data-f="val"]', el));
    coinPicker($('#init-coin-' + n), $('#init-coin-' + n + '-list'), async (it) => {
      try { setInitSym(r, await resolvePick(it)); } catch (e) { $('#init-err').textContent = e.message; }
    });
    initLabels();
    if (sym) setInitSym(r, sym);
    return r;
  }

  function setInitSym(r, sym) {
    $('#init-err').textContent = '';
    if (initRows.some((x) => x !== r && x.sym === sym)) { $('#init-err').textContent = sym + ' ya está en otra fila.'; return; }
    r.sym = sym;
    $('[data-combo]', r.el).hidden = true;
    const pk = $('[data-picked]', r.el);
    pk.hidden = false;
    pk.innerHTML = coinCell(sym) + '<button type="button" class="link-btn" data-rowchange="' + r.n + '">Cambiar</button>';
    renderInitQuick();
    initUpdate();
    setTimeout(() => $('[data-f="qty"]', r.el).focus(), 30);
    market.peekPrice(sym).then(initUpdate).catch(() => { /* sin precio */ });
  }

  function renderInitQuick() {
    const used = new Set(initRows.map((r) => r.sym));
    const list = coins.QUICK.filter((s) => !used.has(s));
    $('#init-quick').innerHTML = list.length ? '<span class="muted small">Agregar rápido:</span>' + list.map((s) => '<button type="button" class="chip-btn" data-initpick="' + s + '">' + coinImg(s) + s + '</button>').join('') : '';
  }

  function initRead() {
    const avg = initMode() === 'avg';
    return initRows.map((r) => {
      const qs = $('[data-f="qty"]', r.el).value.trim();
      const vs = $('[data-f="val"]', r.el).value.trim();
      const qty = fmt.parse(qs);
      const val = fmt.parse(vs);
      const usd = avg ? (isNum(val) && isNum(qty) ? val * qty : NaN) : val;
      return { r, sym: r.sym, qty, usd, empty: !r.sym && !qs && !vs };
    });
  }

  function initUpdate() {
    const avg = initMode() === 'avg';
    let inv = 0;
    let val = 0;
    let n = 0;
    let miss = 0;
    for (const x of initRead()) {
      const hint = $('[data-hint]', x.r.el);
      const pos = x.sym && store.state.positions[x.sym];
      const posTxt = pos && !store.state.demo ? 'se suma a los ' + esc(fmt.qty(pos.qty) + ' ' + x.sym) + ' que ya tienes' : '';
      if (!x.sym || !(x.qty > 0)) { hint.innerHTML = posTxt ? 'Ya tienes esta moneda: lo que escribas ' + posTxt.replace('se suma a los', 'se sumará a los') : ''; continue; }
      const parts = [];
      const hasUsd = isNum(x.usd) && x.usd >= 0;
      if (hasUsd) {
        if (!avg && fmt.isExpr($('[data-f="val"]', x.r.el).value)) parts.push('Invertido <b class="pv">' + esc(fmt.usd(x.usd)) + '</b>');
        parts.push(avg ? 'Invertido <b class="pv">' + esc(fmt.usd(x.usd)) + '</b>' : 'Precio promedio <b class="pv">' + esc(fmt.price(x.usd / x.qty)) + '</b>');
        inv += x.usd;
        n++;
      }
      const q = market.quote(x.sym);
      if (q && isNum(q.price)) {
        const v = x.qty * q.price;
        parts.push('Valor hoy <b class="pv">' + esc(fmt.usd(v)) + '</b>');
        if (hasUsd) {
          val += v;
          const pnl = v - x.usd;
          parts.push('<span class="pv ' + D(pnl) + '">' + esc(fmt.usd(pnl, { sign: true }) + (x.usd > 0 ? ' (' + fmt.pct(pnl / x.usd) + ')' : '')) + '</span>');
        }
      } else if (hasUsd) miss++;
      if (!hasUsd && $('[data-f="val"]', x.r.el).value.trim()) parts.push('<span class="down">' + (avg ? 'Precio' : 'Monto') + ' no válido</span>');
      if (posTxt) parts.push(posTxt);
      hint.innerHTML = parts.join(' · ');
    }
    const out = [];
    if (n) {
      out.push(['Monedas', String(n)]);
      out.push(['Total invertido', fmt.usd(inv)]);
      if (val > 0) {
        out.push(['Valor actual', fmt.usd(val) + (miss ? ' (sin precio: ' + miss + ')' : '')]);
        out.push(['Ganancia / pérdida', fmt.usd(val - inv, { sign: true }) + (inv > 0 ? ' (' + fmt.pct((val - inv) / inv) + ')' : '')]);
      }
    }
    const cv = $('#init-cash').value.trim();
    if (cv) out.push(['Disponible USD', isNum(fmt.parse(cv)) ? fmt.usd(fmt.parse(cv)) : 'no válido']);
    if (store.state.demo) out.push(['Datos de ejemplo', 'se borrarán al guardar']);
    $('#init-summary').innerHTML = out.map((r) => '<div class="row"><span>' + esc(r[0]) + '</span><span class="pv">' + esc(r[1]) + '</span></div>').join('');
  }

  function openInit() {
    $('#form-init').reset();
    $('#init-rows').innerHTML = '';
    initRows = [];
    $('#init-err').textContent = '';
    $('#init-cash').value = !store.state.demo && store.state.cash ? fmt.plain(store.state.cash, 2) : '';
    $('#init-date').value = '';
    addInitRow();
    renderInitQuick();
    initUpdate();
    openDlg('dlg-init');
    setTimeout(() => { const i = $('#init-coin-' + initRows[0].n); if (i) i.focus(); }, 40);
  }

  $('#init-mode').addEventListener('change', () => { initLabels(); initUpdate(); });
  $('#init-rows').addEventListener('input', initUpdate);
  $('#init-cash').addEventListener('input', initUpdate);
  $('#init-add').addEventListener('click', () => { const r = addInitRow(); renderInitQuick(); setTimeout(() => $('#init-coin-' + r.n).focus(), 30); });
  $('#form-init').addEventListener('click', (e) => {
    const t = e.target;
    const qp = t.closest('[data-initpick]');
    if (qp) {
      const free = initRows.find((r) => !r.sym && !$('[data-f="qty"]', r.el).value.trim() && !$('[data-f="val"]', r.el).value.trim());
      if (free) setInitSym(free, qp.dataset.initpick); else addInitRow(qp.dataset.initpick);
      return;
    }
    const rm = t.closest('[data-rmrow]');
    if (rm) {
      const r = initRows.find((x) => String(x.n) === rm.dataset.rmrow);
      if (r) { r.el.remove(); initRows = initRows.filter((x) => x !== r); }
      if (!initRows.length) addInitRow();
      renderInitQuick();
      initUpdate();
      return;
    }
    const ch = t.closest('[data-rowchange]');
    if (ch) {
      const r = initRows.find((x) => String(x.n) === ch.dataset.rowchange);
      if (!r) return;
      r.sym = null;
      $('[data-picked]', r.el).hidden = true;
      $('[data-combo]', r.el).hidden = false;
      renderInitQuick();
      initUpdate();
      $('#init-coin-' + r.n).focus();
    }
  });

  $('#form-init').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = (m) => { $('#init-err').textContent = m; };
    const rows = initRead().filter((x) => !x.empty);
    const cs = $('#init-cash').value.trim();
    const cash = cs ? fmt.parse(cs) : NaN;
    if (cs && !(cash >= 0)) return err('Disponible USD no válido.');
    if (!rows.length && !isNum(cash)) return err('Agrega al menos una moneda (o tu disponible USD).');
    const ts = $('#init-date').value ? readDate('#init-date') : Date.now();
    const wasDemo = store.state.demo;
    try {
      store.commit('Cargar posiciones', (s) => {
        if (s.demo) { s.positions = {}; s.history = []; s.cash = 0; s.realized = 0; s.demo = false; }
        return calc.initPositions(s, rows.map((x) => ({ sym: x.sym, qty: x.qty, usd: x.usd })), { ts, cash: isNum(cash) ? cash : (wasDemo ? 0 : NaN) });
      });
    } catch (ex) { return err(ex.message); }
    $('#dlg-init').close();
    market.retrack();
    toast(rows.length ? 'Guardado: ' + rows.length + (rows.length === 1 ? ' posición' : ' posiciones') + (isNum(cash) ? ' y disponible ' + fmt.usd(cash) : '') : 'Disponible USD: ' + fmt.usd(cash), { undo: true });
  });

  /* ================= Operaciones en campos de dólares ================= */
  // Escribe 300+200, 1500/3 o 1000-10%: el resultado se ve en la pista y queda en el campo al salir.
  function moneyHint(input) {
    const f = input.closest('.field');
    return f ? f.querySelector('.hint') : null;
  }
  function showMath(input) {
    const v = input.value;
    const expr = fmt.isExpr(v);
    const r = expr ? fmt.parse(v) : NaN;
    input.classList.toggle('bad', expr && !isNum(r));
    const h = moneyHint(input);
    if (h && expr && !isNum(r)) h.textContent = 'Operación incompleta o no válida';
  }
  function resolveMath(input) {
    if (!fmt.isExpr(input.value)) return;
    const r = fmt.parse(input.value);
    if (!isNum(r)) return;
    input.value = fmt.plain(r, input.hasAttribute('data-money') ? 2 : 10);
    input.classList.toggle('bad', false);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function mathOps(input) {
    if (!input || input.dataset.ops) return;
    input.dataset.ops = '1';
    const bar = document.createElement('div');
    bar.className = 'math-ops';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Operaciones');
    bar.innerHTML = [['+', '+'], ['−', '-'], ['×', '*'], ['÷', '/'], ['(', '('], [')', ')'], ['%', '%'], ['=', '=']]
      .map(([l, v]) => '<button type="button" tabindex="-1" data-op="' + v + '" aria-label="' + (v === '=' ? 'Calcular' : l) + '">' + l + '</button>').join('');
    const anchor = input.closest('.input-row') || input;
    anchor.after(bar);
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-op]');
      if (!b) return;
      if (b.dataset.op === '=') { resolveMath(input); input.focus(); return; }
      const a = input.selectionStart == null ? input.value.length : input.selectionStart;
      const z = input.selectionEnd == null ? a : input.selectionEnd;
      input.value = input.value.slice(0, a) + b.dataset.op + input.value.slice(z);
      input.focus();
      try { input.setSelectionRange(a + 1, a + 1); } catch (ex) { /* algunos navegadores */ }
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const isNumInput = (t) => t && t.matches && t.matches('input[inputmode="decimal"]');
  document.addEventListener('input', (e) => { if (isNumInput(e.target)) showMath(e.target); });
  document.addEventListener('focusout', (e) => { if (isNumInput(e.target) && !e.target.classList.contains('inline-input')) resolveMath(e.target); });
  document.addEventListener('keydown', (e) => {
    if (e.key === '=' && isNumInput(e.target)) { e.preventDefault(); resolveMath(e.target); }
  });
  $$('input[data-money]').forEach(mathOps);

  /* ---------------- Preferencias ---------------- */
  function effectiveTheme() {
    const t = store.prefs.theme;
    if (t === 'dark' || t === 'light') return t;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function applyPrefs() {
    const p = store.prefs;
    fmt.setStyle(p.numStyle);
    if (p.theme === 'dark' || p.theme === 'light') document.documentElement.setAttribute('data-theme', p.theme);
    else document.documentElement.removeAttribute('data-theme');
    document.body.classList.toggle('privacy', !!p.privacy);
    const bp = $('#btn-privacy');
    bp.setAttribute('aria-pressed', String(!!p.privacy));
    bp.innerHTML = p.privacy ? ICON.eyeOff : ICON.eye;
    bp.title = p.privacy ? 'Mostrar montos (P)' : 'Ocultar montos (P)';
    const dark = effectiveTheme() === 'dark';
    $('#btn-theme').innerHTML = dark ? ICON.sun : ICON.moon;
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#070d1a' : '#eef2f8');
  }
  const togglePrivacy = () => store.setPref('privacy', !store.prefs.privacy);
  function refreshNow() { $('#btn-refresh').classList.add('spin'); market.refresh(); }

  /* ---------------- Eventos globales ---------------- */
  document.addEventListener('click', async (e) => {
    const t = e.target;
    const close = t.closest('[data-close]');
    if (close) { close.closest('dialog').close(); return; }
    const back = t.closest('[data-back]');
    if (back) {
      if (back.dataset.back === 'all') { toPortfolio(); return; }
      const dlg = back.closest('dialog');
      dlg.close();
      // Desde las velas, «Mi posición» te deja en tu posición dentro del detalle de la moneda
      const pos = dlg.id === 'dlg-candles' && $('#d-pos');
      if (pos) pos.scrollIntoView({ block: 'start' });
      return;
    }
    const sortB = t.closest('[data-sort]');
    if (sortB) {
      const k = sortB.dataset.sort;
      const cur = store.prefs.sort || {};
      store.setPref('sort', { key: k, dir: cur.key === k ? -cur.dir : (k === 'sym' ? 1 : -1) });
      return;
    }
    const ed = t.closest('[data-edit]');
    if (ed) { startInlineEdit(ed); return; }
    const pick = t.closest('[data-pick]');
    if (pick) { pickBuy(pick.dataset.pick); return; }
    const wq = t.closest('[data-watch]');
    if (wq) { watchSym(wq.dataset.watch); $('#dlg-watch').close(); return; }
    const tab = t.closest('#rng-tabs [data-tab]');
    if (tab) { store.setPref('rangeTab', tab.dataset.tab); return; }
    const cr = t.closest('[data-crange]');
    if (cr) { store.prefs.chartRange = cr.dataset.crange; store.setPref('chartRange', cr.dataset.crange); loadChart(); return; }
    const tfB = t.closest('#tf-tabs [data-tf]');
    if (tfB) { if (tfB.dataset.tf !== candleTf()) { store.setPref('candleTf', tfB.dataset.tf); loadCandles(); } return; }
    // Tocar el gráfico de precio del detalle abre las velas japonesas
    const fig = t.closest('#chart.tap');
    if (fig && detailSym && !t.closest('button')) { openCandles(detailSym); return; }
    const act = t.closest('[data-act]');
    if (act) {
      const sym = act.dataset.sym;
      switch (act.dataset.act) {
        case 'buy': openBuy(sym); break;
        case 'sell': openSell(sym); break;
        case 'edit': openEdit(sym); break;
        case 'open': openDetail(sym); break;
        case 'candles': openCandles(sym); break;
        case 'candleretry': loadCandles(true); break;
        case 'demo': askDemo(); break;
        case 'watchdlg': openWatch(); break;
        case 'histall': store.setPref('histAll', !store.prefs.histAll); break;
        case 'csv': download('control-cripto-' + today() + '.csv', buildCSV(), 'text/csv;charset=utf-8'); break;
        case 'buychange': buyF.sym = null; $('#buy-picked').hidden = true; $('#buy-coin-field').hidden = false; $('#buy-title').textContent = 'Agregar compra'; buyUpdate(); $('#buy-coin').focus(); break;
        case 'pricedate': {
          const ts = readDate('#buy-date');
          act.disabled = true;
          try {
            const p = await market.priceAt(buyF.sym, ts);
            if (isNum(p)) { $('#buy-price').value = fmt.plain(p, 10); buyF.priceTouched = true; buyLink.touch('price'); toast('Precio de ' + buyF.sym + ' el ' + fmt.dateTime(ts) + ': ' + fmt.price(p)); }
            else toast('No hay precio para esa fecha.', { err: true });
          } catch (ex) { toast('No se pudo obtener el precio de esa fecha.', { err: true }); }
          act.disabled = false;
          break;
        }
        case 'unwatch':
          store.commit('Dejar de seguir ' + sym, (s) => { s.watch = s.watch.filter((x) => x !== sym); });
          if ($('#dlg-detail').open && detailSym === sym) $('#dlg-detail').close();
          market.retrack();
          toast('Ya no sigues ' + sym, { undo: true });
          break;
        case 'remove':
          if (!(await confirmDlg('Eliminar ' + sym, 'Se borra la posición de ' + sym + ' sin registrar una venta (úsalo si la agregaste por error). Para vender usa «Vender». Podrás deshacerlo.', 'Eliminar'))) return;
          store.commit('Eliminar ' + sym, (s) => calc.remove(s, sym));
          $('#dlg-detail').close();
          market.retrack();
          toast('Posición de ' + sym + ' eliminada', { undo: true });
          break;
        case 'init': openInit(); break;
        case 'order': openOrder(sym, null, store.state.positions[sym] && act.dataset.side === 'sell' ? 'sell' : undefined); break;
        case 'oedit': openOrder(null, act.dataset.id); break;
        case 'ofill': fillOrderUI(act.dataset.id); break;
        case 'ocancel': cancelOrderUI(act.dataset.id); break;
        case 'orderchange': ordF.sym = null; ordF.live = NaN; $('#order-picked').hidden = true; $('#order-coin-field').hidden = false; renderOrderPcts(); orderUpdate(); $('#order-coin').focus(); break;
        case 'appupdate': location.reload(); break;
        case 'cleardemo':
          if (CC.sync && CC.sync.connected) {
            const had = await CC.sync.reloadFromGitHub();
            if (had === undefined) { toast('No se pudo leer GitHub. Revisa tu conexión e inténtalo de nuevo.'); break; }
            if (!had) store.reset();
            market.retrack();
            toast(had ? 'Listo: volviste a tus datos guardados en GitHub' : 'Listo: registra tu primera compra');
            break;
          }
          if (!(await confirmDlg('Empezar con mis datos', 'Se borran los datos de ejemplo para que registres tus propias compras.', 'Borrar ejemplo'))) return;
          store.reset();
          market.retrack();
          toast('Listo: registra tu primera compra', { undo: true });
          break;
        case 'syncsetup': openSettings(true); break;
        case 'copytxt':
          try { await navigator.clipboard.writeText(act.dataset.copy || ''); toast('Copiado. Pégalo con Ctrl+V.'); } catch (ex) { toast('No se pudo copiar: selecciónalo y copia con Ctrl+C.', { err: true }); }
          break;
        case 'install': doInstall(); break;
        case 'installnag': store.setPref('installNagOff', true); break;
        case 'syncnag': store.setPref('syncNagOff', true); break;
        default: break;
      }
      return;
    }
    const row = t.closest('[data-open]');
    if (row && !t.closest('button, input, a, label, select')) openDetail(row.dataset.open);
  });

  for (const d of $$('dialog')) {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => setTimeout(toastHost, 0));
  }

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (k === 'n') { e.preventDefault(); openBuy(); }
    else if (k === 'p') { e.preventDefault(); togglePrivacy(); }
    else if (k === 'r') { e.preventDefault(); refreshNow(); }
    else if (k === 'o') { e.preventDefault(); openOrder(); }
    else if ((k === 'enter' || k === ' ') && t && t.matches && t.matches('[data-open]')) { e.preventDefault(); openDetail(t.dataset.open); }
  });

  $('#pos-q').addEventListener('input', (e) => { posQuery = e.target.value; renderPositions(); paintLive(); });

  // Recuadro «¿Cuánto comprar para bajar tu promedio?»
  $('#sec-avg').addEventListener('input', (e) => {
    if (e.target.id === 'ap-usd') apState.usd = e.target.value;
    else if (e.target.id === 'ap-tgt') apState.tgt = e.target.value;
    else return;
    paintAvgPlan();
  });
  $('#sec-avg').addEventListener('click', (e) => {
    const c = e.target.closest('[data-apsym]');
    if (c) {
      if (c.dataset.apsym !== apState.sym) { apState.sym = c.dataset.apsym; apState.usd = ''; apState.tgt = ''; renderAvgPlan(); paintAvgPlan(); }
      return;
    }
    const f = e.target.closest('[data-apfill]');
    if (f) {
      const inp = $('#ap-usd');
      inp.value = fmt.plain(parseFloat(f.dataset.apfill), 2);
      inp.classList.remove('bad');
      apState.usd = inp.value;
      paintAvgPlan();
    }
  });

  /* ---------------- Inicio ---------------- */
  let trackedKey = '';
  function init() {
    store.load();
    applyPrefs();
    $('#btn-buy').innerHTML = ICON.plus + 'Agregar compra';
    $('#btn-init').innerHTML = ICON.list + 'Cargar posiciones';
    $('#btn-order').innerHTML = ICON.target + 'Nueva orden';
    $('#btn-notify').innerHTML = ICON.bell + 'Activar avisos';
    $('#init-add').innerHTML = ICON.plus + 'Agregar otra moneda';
    $('#btn-init').addEventListener('click', openInit);
    $('#btn-order').addEventListener('click', () => openOrder());
    $('#btn-notify').addEventListener('click', askNotify);
    $('#btn-watch').innerHTML = ICON.eyePlus + 'Seguir moneda';
    $('#btn-refresh').innerHTML = ICON.refresh;
    $('#btn-settings').innerHTML = ICON.gear;
    $('#set-export').innerHTML = ICON.download + 'Exportar respaldo';
    $('#set-copy').innerHTML = ICON.copy + 'Copiar respaldo';
    $('#set-import').innerHTML = ICON.upload + 'Importar respaldo';
    $('#set-csv').innerHTML = ICON.table + 'Exportar a Excel (CSV)';
    $$('dialog .modal-h [data-close]').forEach((b) => { b.innerHTML = ICON.x; });
    $('#btn-buy').addEventListener('click', () => openBuy());
    $('#btn-watch').addEventListener('click', openWatch);
    $('#btn-privacy').addEventListener('click', togglePrivacy);
    $('#btn-theme').addEventListener('click', () => store.setPref('theme', effectiveTheme() === 'dark' ? 'light' : 'dark'));
    $('#btn-refresh').addEventListener('click', refreshNow);
    $('#btn-settings').addEventListener('click', () => openSettings());
    $('#btn-sync').addEventListener('click', () => openSettings(true));
    $('#btn-install').innerHTML = ICON.install + '<span>Instalar app</span>';
    $('#btn-install').addEventListener('click', doInstall);
    $('#install-go').addEventListener('click', doInstall);
    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyPrefs);

    store.on((kind) => {
      if (kind === 'prefs') applyPrefs();
      if (kind === 'remote' || kind === 'external') { ordChecked.clear(); setTimeout(checkHistory, 500); }
      const key = store.tracked().sort().join(',');
      if (key !== trackedKey) { trackedKey = key; market.retrack(); }
      renderAll();
      if (candleSym && $('#dlg-candles').open) {
        if (!store.tracked().includes(candleSym)) $('#dlg-candles').close();
        else if (kind !== 'prefs' && kind !== 'patch') restudy(); // p. ej. cambió tu precio promedio
      }
      if (detailSym && $('#dlg-detail').open) {
        if (!store.tracked().includes(detailSym)) $('#dlg-detail').close();
        else if (kind !== 'prefs') { renderDetail(); if (kind !== 'patch') loadChart(); }
      }
    });
    market.on('tick', () => {
      paintLive();
      checkLive();
      candleTick();
      if (ordF.sym && $('#dlg-order').open) {
        const q = market.quote(ordF.sym);
        if (q && isNum(q.price) && q.price > 0 && q.price !== ordF.live && Date.now() - q.ts < 120000) { ordF.live = q.price; orderUpdate(); }
      }
    });
    market.on('data', () => {
      checkLive();
      scheduleRender();
      if (detailSym && $('#dlg-detail').open && Date.now() - chartAt > 60000) loadChart();
    });
    market.on('status', renderStatus);
    trackedKey = store.tracked().sort().join(',');
    renderAll();
    renderStatus();
    market.start();
    CC.sync.on(renderSync);
    CC.sync.start();
    renderSync();
    setInterval(() => { if (!document.hidden && !editing) scheduleRender(); }, 60000);
    // Vista de velas abierta: velas y estudio nuevos cada minuto
    setInterval(() => { if (candleSym && $('#dlg-candles').open && !document.hidden && Date.now() - candleTry > 60000) loadCandles(true); }, 10000);
    setInterval(() => { if (pendingRender && !editing) renderAll(); }, 1000);
    setTimeout(checkHistory, 4000);
    setInterval(checkHistory, 180000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkHistory, 1500); });
    renderInstall();
    // Versión nueva publicada: se recarga sola (ver checkVersion)
    setTimeout(checkVersion, 6000);
    setInterval(checkVersion, 10 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkVersion, 800); });
    // Service worker: permite instalar la app y abrirla sin conexión (siempre usa la versión más nueva si hay red).
    if ('serviceWorker' in navigator && window.isSecureContext) {
      const reg = () => navigator.serviceWorker.register('sw.js', { scope: './' }).catch((e) => console.warn('Service worker:', e && e.message));
      if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg, { once: true });
    }
    // Accesos directos del ícono instalado (clic derecho en el ícono): ?a=compra, ?a=orden
    const act = new URLSearchParams(location.search).get('a');
    if (act) {
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* sin historial */ }
      setTimeout(() => { if (act === 'compra') openBuy(); else if (act === 'orden') openOrder(); }, 250);
    }
    window.CC.ui = { renderAll, paintLive, openBuy, openDetail, openOrder, openInit, checkHistory, checkLive, renderInstall, doInstall };
  }
  init();
})(window.CC = window.CC || {});
