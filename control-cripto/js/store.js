/* Estado del portafolio: se guarda en localStorage de este navegador.
   Incluye Deshacer, respaldo (exportar/importar), preferencias y sincronización entre pestañas. */
(function (CC) {
  'use strict';
  const { calc, coins } = CC;
  const KEY = 'cc:data:v1';
  const PKEY = 'cc:prefs:v1';
  const isNum = calc.isNum;

  // Marca de «compras ya pasadas a pagarse con el disponible» (ver normalize). Va en la fracción de `created` (.5 ms,
  // invisible) y no en un campo nuevo: una versión vieja de la app que siga abierta en otro dispositivo descarta los
  // campos que no conoce y reescribe v:1, pero conserva `created` tal cual.
  const CASH_MARK = 0.5;
  const cashMarked = (t) => isNum(t) && Math.abs(t - Math.floor(t) - CASH_MARK) < 1e-6;
  const withCashMark = (t) => Math.floor(isNum(t) ? t : Date.now()) + CASH_MARK;

  const blank = () => ({
    v: 2, cash: 0, realized: 0, positions: {}, watch: ['BTC', 'ETH', 'SOL'], coins: {}, history: [], orders: [], demo: false, created: withCashMark(Date.now()),
  });
  const DEFAULT_PREFS = {
    theme: 'auto', numStyle: 'en', rangeTab: 'all', privacy: false, sort: { key: 'value', dir: -1 },
    fromCash: false, toCash: true, chartRange: 'd30', histAll: false,
  };

  let state = blank();
  let prefs = Object.assign({}, DEFAULT_PREFS);
  let storageOk = true;
  const undoStack = [];
  const listeners = new Set();

  function safeGet(k) {
    try { return localStorage.getItem(k); } catch (e) { storageOk = false; return null; }
  }
  function safeSet(k, v) {
    try { localStorage.setItem(k, v); return true; } catch (e) { storageOk = false; return false; }
  }

  const SYM_RE = /^[A-Z0-9]{1,15}$/;
  function cleanSym(x) { const s = String(x || '').toUpperCase().trim(); return SYM_RE.test(s) ? s : ''; }
  function num(x, d) { const n = typeof x === 'number' ? x : parseFloat(x); return isFinite(n) ? n : d; }

  /* Valida y normaliza un estado leído de localStorage o de un respaldo importado. */
  function normalize(raw) {
    const s = blank();
    if (!raw || typeof raw !== 'object') return s;
    s.cash = num(raw.cash, 0);
    s.realized = num(raw.realized, 0);
    s.demo = !!raw.demo;
    s.created = num(raw.created, Date.now());
    const pos = raw.positions && typeof raw.positions === 'object' ? raw.positions : {};
    for (const k of Object.keys(pos)) {
      const sym = cleanSym(k);
      const p = pos[k] || {};
      const qty = num(p.qty, NaN);
      const invested = num(p.invested, NaN);
      if (!sym || !(qty >= 0) || !(invested >= 0)) continue;
      s.positions[sym] = { qty, invested, created: num(p.created, Date.now()), updated: num(p.updated, Date.now()), note: String(p.note || '').slice(0, 200) };
    }
    s.watch = Array.isArray(raw.watch) ? [...new Set(raw.watch.map(cleanSym).filter((x) => x && !s.positions[x]))] : [];
    const cs = raw.coins && typeof raw.coins === 'object' ? raw.coins : {};
    for (const k of Object.keys(cs)) {
      const sym = cleanSym(k);
      const c = cs[k] || {};
      if (!sym) continue;
      s.coins[sym] = {
        sym, name: String(c.name || sym).slice(0, 60),
        pair: /^[A-Z0-9]{2,20}$/.test(c.pair || '') ? c.pair : null,
        cg: /^[a-z0-9-]{1,80}$/.test(c.cg || '') ? c.cg : null,
        img: /^https:\/\/[^\s"'<>]+$/.test(c.img || '') ? c.img : '',
      };
    }
    s.history = Array.isArray(raw.history) ? raw.history.filter((h) => h && typeof h === 'object' && h.type).slice(0, 2000).map((h) => ({
      id: String(h.id || calc.uid()), ts: num(h.ts, Date.now()), type: String(h.type).slice(0, 12),
      sym: cleanSym(h.sym), qty: num(h.qty, NaN), usd: num(h.usd, NaN), price: num(h.price, NaN),
      pnl: num(h.pnl, NaN), cost: num(h.cost, NaN), cash: num(h.cash, 0), note: String(h.note || '').slice(0, 200),
      init: !!h.init, closed: !!h.closed, order: h.order ? String(h.order).slice(0, 40) : undefined,
      from: h.from && typeof h.from === 'object' ? h.from : undefined, to: h.to && typeof h.to === 'object' ? h.to : undefined,
    })) : [];
    s.orders = Array.isArray(raw.orders) ? raw.orders.filter((o) => o && typeof o === 'object').slice(0, 500).map((o) => {
      const r = {
        id: String(o.id || calc.uid()).slice(0, 40), sym: cleanSym(o.sym), side: o.side === 'sell' ? 'sell' : 'buy',
        price: num(o.price, NaN), qty: num(o.qty, NaN), usd: num(o.usd, NaN), when: o.when === 'above' ? 'above' : 'below',
        cash: !!o.cash, created: num(o.created, Date.now()), note: String(o.note || '').slice(0, 200),
      };
      if (isNum(num(o.hitAt, NaN))) { r.hitAt = num(o.hitAt, NaN); r.hitPrice = num(o.hitPrice, r.price); }
      if (!isNum(r.usd)) r.usd = r.qty * r.price;
      return r;
    }).filter((o) => o.sym && o.price > 0 && o.qty > 0) : [];
    // Hasta la v1 la casilla «Pagar con mi disponible» de las órdenes de compra venía desmarcada, así que casi ninguna
    // quedaba reservada y el «en órdenes» del disponible salía menor que la suma real. Una sola vez por conjunto de datos
    // las compras pendientes pasan a pagarse con el disponible; desde ahí se respeta lo que la persona marque en cada
    // orden. «Ya pasó» = v ≥ 2 o la marca en `created`, que sobrevive aunque una versión vieja reescriba los datos como v:1.
    const migrated = num(raw.v, 1) >= 2 || cashMarked(s.created);
    if (!migrated && s.cash > 0) for (const o of s.orders) if (o.side === 'buy') o.cash = true;
    s.created = withCashMark(s.created);
    return s;
  }

  function load() {
    const raw = safeGet(KEY);
    if (raw) {
      try { state = normalize(JSON.parse(raw)); } catch (e) { state = blank(); }
    } else {
      state = blank();
    }
    const rp = safeGet(PKEY);
    if (rp) {
      try { prefs = Object.assign({}, DEFAULT_PREFS, JSON.parse(rp)); } catch (e) { /* ignore */ }
    }
    return state;
  }

  function save() { return safeSet(KEY, JSON.stringify(state)); }
  function savePrefs() { return safeSet(PKEY, JSON.stringify(prefs)); }

  function emit(kind) { for (const fn of listeners) { try { fn(kind || 'state'); } catch (e) { console.error(e); } } }

  /* Aplica un cambio con posibilidad de Deshacer. */
  function commit(label, fn) {
    const snap = JSON.stringify(state);
    const draft = JSON.parse(snap);
    const res = fn(draft); // si lanza error, el estado no cambia
    state = draft;
    undoStack.push({ label, snap });
    if (undoStack.length > 40) undoStack.shift();
    save();
    emit('state');
    return res;
  }

  /* Cambio automático (p. ej. marcar una orden como alcanzada): se guarda sin entrar a Deshacer. */
  function patch(fn) {
    const res = fn(state);
    save();
    emit('patch');
    return res;
  }

  /* Reemplaza todo con datos que llegaron de GitHub (otro dispositivo). Se puede deshacer. */
  function replace(raw, label) {
    const next = normalize(raw);
    undoStack.push({ label: label || 'Datos de GitHub', snap: JSON.stringify(state) });
    if (undoStack.length > 40) undoStack.shift();
    state = next;
    save();
    emit('remote');
    return state;
  }

  function undo() {
    const u = undoStack.pop();
    if (!u) return null;
    state = normalize(JSON.parse(u.snap));
    save();
    emit('state');
    return u.label;
  }

  function coinMeta(sym) {
    return coins.BY_SYM[sym] || state.coins[sym] || { sym, name: sym, pair: sym + 'USDT', cg: null, img: '' };
  }

  function addCoin(meta) {
    const sym = cleanSym(meta && meta.sym);
    if (!sym || coins.BY_SYM[sym]) return;
    state.coins[sym] = { sym, name: String(meta.name || sym).slice(0, 60), pair: meta.pair || null, cg: meta.cg || null, img: meta.img || '' };
    save();
  }

  function tracked() {
    const set = new Set(Object.keys(state.positions));
    for (const s of state.watch) set.add(s);
    for (const o of state.orders || []) set.add(o.sym);
    return [...set];
  }

  function exportJSON() {
    return JSON.stringify({ app: 'control-cripto', version: 1, exported: new Date().toISOString(), data: state }, null, 2);
  }

  function importJSON(text) {
    let obj;
    try { obj = JSON.parse(text); } catch (e) { throw new Error('El archivo no es un JSON válido.'); }
    const raw = obj && obj.data && typeof obj.data === 'object' ? obj.data : obj;
    if (!raw || typeof raw !== 'object' || typeof raw.positions !== 'object') throw new Error('No parece un respaldo de Control Cripto.');
    const next = normalize(raw);
    commit('Importar respaldo', (s) => { Object.keys(s).forEach((k) => delete s[k]); Object.assign(s, next); });
    return next;
  }

  function reset() {
    commit('Borrar todo', (s) => { Object.keys(s).forEach((k) => delete s[k]); Object.assign(s, blank()); });
  }

  /* Datos de ejemplo para conocer la app. Montos ilustrativos, no son recomendaciones. */
  function loadDemo() {
    const now = Date.now();
    const d = (days) => now - days * calc.DAY;
    const demo = blank();
    demo.demo = true;
    demo.watch = ['BNB', 'DOGE'];
    const buys = [
      { sym: 'BTC', usd: 2000, qty: 0.0322, ts: d(150) },
      { sym: 'ETH', usd: 1300, qty: 0.95, ts: d(120) },
      { sym: 'BTC', usd: 1500, qty: 0.0331, ts: d(40) },
      { sym: 'SOL', usd: 1200, qty: 22, ts: d(35) },
      { sym: 'ETH', usd: 1000, qty: 0.85, ts: d(20) },
      { sym: 'XRP', usd: 1100, qty: 1500, ts: d(12) },
      { sym: 'KAS', usd: 700, qty: 20000, ts: d(8) },
    ];
    demo.cash = 1250;
    for (const b of buys) calc.buy(demo, b);
    demo.history.sort((a, b) => b.ts - a.ts);
    commit('Cargar ejemplo', (s) => { Object.keys(s).forEach((k) => delete s[k]); Object.assign(s, demo); });
  }

  function setPref(k, v) {
    prefs[k] = v;
    savePrefs();
    emit('prefs');
  }

  // Otra pestaña cambió los datos → recargar
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key === KEY) { load(); emit('external'); }
    });
  }

  CC.store = {
    load, save, commit, patch, replace, normalize, undo, canUndo: () => undoStack.length > 0, on: (fn) => listeners.add(fn),
    get state() { return state; }, get prefs() { return prefs; }, setPref,
    coinMeta, addCoin, tracked, exportJSON, importJSON, reset, loadDemo, storageOk: () => storageOk, cleanSym,
  };
})(window.CC = window.CC || {});
