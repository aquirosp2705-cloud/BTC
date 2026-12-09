/* Estudio sencillo de un gráfico de velas japonesas: tendencia, fuerza (RSI), soportes y resistencias,
   volatilidad, medias móviles y patrones de velas, explicado en lenguaje simple.
   Funciones puras: en el navegador quedan en CC.study y en Node sirven para las pruebas.
   Es una lectura automática y educativa del gráfico, no una recomendación de inversión.

   Una vela es { t: apertura (ms), o, h, l, c, v: volumen en USD (puede faltar), end: cierre (ms) }. */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./format.js') : (root.CC || {}).fmt);
  if (node) module.exports = mod;
  else (root.CC = root.CC || {}).study = mod;
})(typeof self !== 'undefined' ? self : this, function (fmt) {
  'use strict';

  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const HOUR = 3600000;
  const DAY = 24 * HOUR;

  /* Temporalidades: cuánto dura cada vela y el periodo a estudiar que se propone de entrada (def). */
  const TFS = [
    { id: '15m', label: '15 min', ms: 15 * 60000, def: '1d', name: '15 minutos', each: 'de 15 minutos' },
    { id: '1h', label: '1 h', ms: HOUR, def: '3d', name: '1 hora', each: 'de 1 hora' },
    { id: '4h', label: '4 h', ms: 4 * HOUR, def: '2w', name: '4 horas', each: 'de 4 horas' },
    { id: '1d', label: '1 día', ms: DAY, def: '3m', name: '1 día', each: 'diaria' },
    { id: '1w', label: '1 sem', ms: 7 * DAY, def: '1y', name: '1 semana', each: 'semanal' },
  ];
  const tf = (id) => TFS.find((t) => t.id === id) || TFS[3];
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  /* Periodos a estudiar (los elige la usuaria). Para cada duración de vela se ofrecen los que dan
     entre MIN_N y MAX_N velas: menos no alcanza para un estudio; más no se lee en el celular. */
  const PERIODS = [
    { id: '6h', ms: 6 * HOUR, label: '6 horas', text: 'las últimas 6 horas' },
    { id: '12h', ms: 12 * HOUR, label: '12 horas', text: 'las últimas 12 horas' },
    { id: '1d', ms: DAY, label: '1 día', text: 'las últimas 24 horas' },
    { id: '3d', ms: 3 * DAY, label: '3 días', text: 'los últimos 3 días' },
    { id: '1w', ms: 7 * DAY, label: '1 semana', text: 'la última semana' },
    { id: '2w', ms: 14 * DAY, label: '2 semanas', text: 'las últimas 2 semanas' },
    { id: '1m', ms: 30 * DAY, label: '1 mes', text: 'el último mes' },
    { id: '3m', ms: 91 * DAY, label: '3 meses', text: 'los últimos 3 meses' },
    { id: '6m', ms: 182 * DAY, label: '6 meses', text: 'los últimos 6 meses' },
    { id: '1y', ms: 365 * DAY, label: '1 año', text: 'el último año' },
    { id: '2y', ms: 730 * DAY, label: '2 años', text: 'los últimos 2 años' },
    { id: '3y', ms: 1095 * DAY, label: '3 años', text: 'los últimos 3 años' },
    { id: '5y', ms: 1826 * DAY, label: '5 años', text: 'los últimos 5 años' },
  ];
  const MIN_N = 12;
  const MAX_N = 800;
  const candlesIn = (tfId, ms) => Math.round(ms / tf(tfId).ms);
  function periodsFor(tfId) {
    return PERIODS.filter((P) => { const n = candlesIn(tfId, P.ms); return n >= MIN_N && n <= MAX_N; });
  }
  /* El periodo elegido; si con esa duración de vela no se puede (muy pocas o demasiadas velas),
     el más parecido que sí se pueda. Sin elección: el que se propone para esa vela. */
  function periodOf(tfId, pid) {
    const list = periodsFor(tfId);
    const want = PERIODS.find((P) => P.id === pid) || PERIODS.find((P) => P.id === tf(tfId).def);
    const gap = (P) => Math.abs(Math.log(P.ms / want.ms));
    return list.find((P) => P.id === want.id) || list.reduce((b, P) => (gap(P) < gap(b) ? P : b), list[0]);
  }

  /* ---------------- Indicadores ---------------- */
  function sma(vals, n) {
    const out = new Array(vals.length).fill(NaN);
    let s = 0;
    for (let i = 0; i < vals.length; i++) {
      s += vals[i];
      if (i >= n) s -= vals[i - n];
      if (i >= n - 1) out[i] = s / n;
    }
    return out;
  }

  /* RSI de Wilder (0–100): fuerza de las subidas frente a las bajadas. */
  function rsi(closes, n) {
    const p = n || 14;
    const out = new Array(closes.length).fill(NaN);
    if (closes.length <= p) return out;
    const val = (g, l) => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
    let g = 0;
    let l = 0;
    for (let i = 1; i <= p; i++) {
      const d = closes[i] - closes[i - 1];
      if (d > 0) g += d; else l -= d;
    }
    g /= p;
    l /= p;
    out[p] = val(g, l);
    for (let i = p + 1; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      g = (g * (p - 1) + Math.max(d, 0)) / p;
      l = (l * (p - 1) + Math.max(-d, 0)) / p;
      out[i] = val(g, l);
    }
    return out;
  }

  /* ATR de Wilder: cuánto se mueve en promedio cada vela (rango verdadero). */
  function atr(cs, n) {
    const p = n || 14;
    const out = new Array(cs.length).fill(NaN);
    const tr = cs.map((c, i) => {
      const pc = i ? cs[i - 1].c : c.o;
      return Math.max(c.h - c.l, Math.abs(c.h - pc), Math.abs(c.l - pc));
    });
    if (cs.length < p) {
      // Pocas velas: promedio simple de lo que hay
      let s = 0;
      for (let i = 0; i < tr.length; i++) { s += tr[i]; out[i] = s / (i + 1); }
      return out;
    }
    let a = 0;
    for (let i = 0; i < p; i++) a += tr[i];
    a /= p;
    out[p - 1] = a;
    for (let i = p; i < cs.length; i++) { a = (a * (p - 1) + tr[i]) / p; out[i] = a; }
    return out;
  }

  function median(arr) {
    const s = arr.filter(isNum).sort((a, b) => a - b);
    if (!s.length) return NaN;
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function stdev(arr) {
    const v = arr.filter(isNum);
    if (v.length < 2) return NaN;
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    return Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / (v.length - 1));
  }

  /* ---------------- Velas a partir de precios sueltos (respaldo CoinGecko) ----------------
     points: [[t, precio], ...]. Agrupa por la duración de la vela en tu hora local
     (las semanas empiezan el lunes). Cada vela abre en el cierre de la anterior. */
  function fromPoints(points, ms, offsetMs) {
    const off = offsetMs || 0;
    const anchor = ms >= 7 * DAY ? 4 * DAY : 0; // 5-ene-1970 fue lunes
    const out = [];
    let cur = null;
    for (const pt of points || []) {
      const t = pt && pt[0];
      const p = pt && pt[1];
      if (!isNum(t) || !isNum(p) || p <= 0) continue;
      const b = Math.floor((t + off - anchor) / ms) * ms + anchor - off;
      if (!cur || b !== cur.t) {
        if (cur && b < cur.t) continue; // puntos desordenados
        const o = cur ? cur.c : p;
        if (cur) out.push(cur);
        cur = { t: b, o, h: Math.max(o, p), l: Math.min(o, p), c: p, v: NaN, end: b + ms - 1 };
      } else {
        if (p > cur.h) cur.h = p;
        if (p < cur.l) cur.l = p;
        cur.c = p;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  /* ---------------- Fechas para el texto ---------------- */
  const DTF = {};
  const dtf = (k, o) => DTF[k] || (DTF[k] = new Intl.DateTimeFormat('es', o));
  function when(t, id) {
    if (!isNum(t)) return '';
    const old = Date.now() - t > 300 * DAY; // de hace casi un año o más: con el año
    const dm = old ? dtf('dmy', { day: 'numeric', month: 'short', year: 'numeric' }) : dtf('dm', { day: 'numeric', month: 'short' });
    if (id === '1w') return 'semana del ' + dm.format(t);
    if (id === '1d') return dm.format(t);
    return dtf('dmhm', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(t);
  }

  /* ---------------- Patrones de velas ---------------- */
  const body = (c) => Math.abs(c.c - c.o);
  const rng = (c) => c.h - c.l;
  const upper = (c) => c.h - Math.max(c.o, c.c);
  const lower = (c) => Math.min(c.o, c.c) - c.l;
  const bull = (c) => c.c > c.o;
  const bear = (c) => c.c < c.o;

  /* Dirección del precio en las ~6 velas anteriores a i: 'up' | 'down' | 'flat' */
  function context(cs, i, A) {
    const j = i - 1;
    const k = i - 6;
    if (k < 0) return 'flat';
    const a = isNum(A[j]) && A[j] > 0 ? A[j] : rng(cs[j]);
    if (!(a > 0)) return 'flat';
    const d = cs[j].c - cs[k].c;
    return d > 1.2 * a ? 'up' : d < -1.2 * a ? 'down' : 'flat';
  }

  const PAT = {
    morning: { name: 'Estrella de la mañana', bias: 1, text: 'Tras una caída, tres velas muestran que los compradores retomaron el control: posible giro al alza.' },
    evening: { name: 'Estrella de la tarde', bias: -1, text: 'Tras una subida, tres velas muestran que los vendedores retomaron el control: posible giro a la baja.' },
    soldiers: { name: 'Tres soldados blancos', bias: 1, text: 'Tres velas verdes seguidas, cada una cerrando más arriba: compradores firmes.' },
    crows: { name: 'Tres cuervos negros', bias: -1, text: 'Tres velas rojas seguidas, cada una cerrando más abajo: vendedores firmes.' },
    bullEng: { name: 'Envolvente alcista', bias: 1, text: 'Una vela verde que «envuelve» por completo a la roja anterior: los compradores se impusieron; posible rebote.' },
    bearEng: { name: 'Envolvente bajista', bias: -1, text: 'Una vela roja que «envuelve» por completo a la verde anterior: los vendedores se impusieron; posible caída.' },
    hammer: { name: 'Martillo', bias: 1, text: 'Tras una caída, el precio bajó mucho pero se recuperó y cerró arriba (mecha larga abajo): posible rebote.' },
    hanging: { name: 'Hombre colgado', bias: -1, text: 'Tras una subida, una vela con mecha larga abajo: aparecieron vendedores con fuerza; la subida podría estar cansándose.' },
    invHammer: { name: 'Martillo invertido', bias: 1, text: 'Tras una caída, el precio intentó subir (mecha larga arriba): posible rebote si la siguiente vela lo confirma.' },
    star: { name: 'Estrella fugaz', bias: -1, text: 'Tras una subida, el precio subió mucho pero lo devolvió (mecha larga arriba): posible freno o caída.' },
    doji: { name: 'Doji', bias: 0, text: 'Abrió y cerró casi en el mismo precio: indecisión entre compradores y vendedores.' },
    bigUp: { name: 'Vela fuerte alcista', bias: 1, text: 'Una vela verde mucho más grande de lo normal: los compradores dominaron con claridad.' },
    bigDown: { name: 'Vela fuerte bajista', bias: -1, text: 'Una vela roja mucho más grande de lo normal: los vendedores dominaron con claridad.' },
  };

  /* Busca patrones en las velas cerradas cs[from..to]. Uno por vela (el más importante). */
  function patterns(cs, from, to, A) {
    const out = [];
    for (let i = Math.max(from, 2); i <= to; i++) {
      const c = cs[i];
      const p = cs[i - 1];
      const q = cs[i - 2];
      const a = isNum(A[i]) && A[i] > 0 ? A[i] : rng(c);
      let ab = 0;
      let cnt = 0;
      for (let j = Math.max(0, i - 10); j < i; j++) { ab += body(cs[j]); cnt++; }
      ab = cnt ? ab / cnt : body(c);
      const ctx = context(cs, i, A);
      const ctx1 = context(cs, i - 1, A);
      const ctx2 = context(cs, i - 2, A);
      const r = rng(c);
      let key = null;
      const three = [q, p, c];
      // De tres velas
      if (bear(q) && body(q) >= ab && body(p) <= 0.5 * body(q) && bull(c) && c.c > (q.o + q.c) / 2 && ctx2 === 'down') key = 'morning';
      else if (bull(q) && body(q) >= ab && body(p) <= 0.5 * body(q) && bear(c) && c.c < (q.o + q.c) / 2 && ctx2 === 'up') key = 'evening';
      else if (three.every(bull) && three.every((x) => body(x) >= 0.6 * ab && upper(x) <= 0.5 * body(x)) &&
        p.c > q.c && c.c > p.c && p.o >= q.o && p.o <= q.c && c.o >= p.o && c.o <= p.c && ctx2 !== 'up') key = 'soldiers';
      else if (three.every(bear) && three.every((x) => body(x) >= 0.6 * ab && lower(x) <= 0.5 * body(x)) &&
        p.c < q.c && c.c < p.c && p.o <= q.o && p.o >= q.c && c.o <= p.o && c.o >= p.c && ctx2 !== 'down') key = 'crows';
      // De dos velas
      else if (bear(p) && bull(c) && body(p) >= 0.3 * ab && c.c >= p.o && c.o <= p.c && body(c) > body(p) && ctx1 === 'down') key = 'bullEng';
      else if (bull(p) && bear(c) && body(p) >= 0.3 * ab && c.c <= p.o && c.o >= p.c && body(c) > body(p) && ctx1 === 'up') key = 'bearEng';
      // De una vela
      else if (r >= 0.8 * a && lower(c) >= 0.6 * r && upper(c) <= 0.15 * r && ctx !== 'flat') key = ctx === 'down' ? 'hammer' : 'hanging';
      else if (r >= 0.8 * a && upper(c) >= 0.6 * r && lower(c) <= 0.15 * r && ctx !== 'flat') key = ctx === 'down' ? 'invHammer' : 'star';
      else if (r >= 0.8 * a && body(c) <= 0.08 * r && ctx !== 'flat') key = 'doji';
      else if (body(c) >= 3 * ab && body(c) >= 0.7 * r && body(c) >= 1.5 * a) key = bull(c) ? 'bigUp' : 'bigDown';
      if (key) out.push({ i, key, name: PAT[key].name, bias: PAT[key].bias, text: PAT[key].text, ctx: key === 'doji' ? ctx : '' });
    }
    return out;
  }

  /* ---------------- Soportes y resistencias ---------------- */
  /* Puntos de giro (máximos y mínimos locales) entre from y to, más el máximo y mínimo del periodo. */
  function swingPoints(cs, from, to, k) {
    const pts = [];
    for (let i = from; i <= to; i++) {
      if (i + k > to) break; // sin velas suficientes a la derecha para confirmarlo
      let ph = true;
      let pl = true;
      for (let j = i - k; j <= i + k; j++) {
        if (j === i || j < 0) continue;
        if (j < i ? cs[j].h > cs[i].h : cs[j].h >= cs[i].h) ph = false;
        if (j < i ? cs[j].l < cs[i].l : cs[j].l <= cs[i].l) pl = false;
      }
      if (ph) pts.push({ p: cs[i].h, i, k: 'h' });
      if (pl) pts.push({ p: cs[i].l, i, k: 'l' });
    }
    let hi = from;
    let lo = from;
    for (let i = from; i <= to; i++) { if (cs[i].h > cs[hi].h) hi = i; if (cs[i].l < cs[lo].l) lo = i; }
    const has = (i, kk) => pts.find((x) => x.i === i && x.k === kk);
    const eh = has(hi, 'h') || (pts.push({ p: cs[hi].h, i: hi, k: 'h' }), pts[pts.length - 1]);
    const el = has(lo, 'l') || (pts.push({ p: cs[lo].l, i: lo, k: 'l' }), pts[pts.length - 1]);
    eh.ext = 'max';
    el.ext = 'min';
    return pts;
  }

  /* Junta los puntos de giro que caen en la misma zona de precio (tolerancia tol). */
  function clusterLevels(points, tol) {
    const s = points.slice().sort((a, b) => a.p - b.p);
    const groups = [];
    for (const pt of s) {
      const g = groups[groups.length - 1];
      if (g && pt.p - g.hi <= tol && pt.p - g.lo <= 2 * tol) { g.pts.push(pt); g.hi = pt.p; }
      else groups.push({ pts: [pt], lo: pt.p, hi: pt.p });
    }
    return groups.map((g) => ({
      price: g.pts.reduce((a, b) => a + b.p, 0) / g.pts.length,
      touches: g.pts.length,
      last: Math.max(...g.pts.map((x) => x.i)),
      ext: (g.pts.find((x) => x.ext) || {}).ext || '',
    }));
  }

  /* El más cercano y, además, el más probado (más toques) de los que siguen, si está claramente aparte. */
  function pickLevels(list, tol) {
    if (!list.length) return [];
    const first = list[0];
    const rest = list.slice(1).filter((L) => Math.abs(L.price - first.price) >= 2 * tol)
      .sort((a, b) => b.touches - a.touches || Math.abs(a.dist) - Math.abs(b.dist));
    return rest.length ? [first, rest[0]] : [first];
  }

  /* ---------------- Estudio completo ---------------- */
  function analyze(list, o) {
    const opts = o || {};
    const T = tf(opts.tf);
    const now = isNum(opts.now) ? opts.now : Date.now();
    const cs = (list || []).filter((c) => c && isNum(c.t) && isNum(c.o) && isNum(c.h) && isNum(c.l) && isNum(c.c) && c.l > 0 && c.h >= c.l);
    const N = cs.length;
    if (N < 2) return { ok: false, tf: T, msg: 'Aún no hay velas suficientes para esta moneda.' };
    // Periodo a estudiar: uno de la lista (per) o desde una fecha (from)
    const P = periodOf(T.id, opts.per);
    let want;
    let v0;
    let capped = false;
    if (isNum(opts.from)) {
      v0 = cs.findIndex((c) => (isNum(c.end) ? c.end : c.t + T.ms - 1) >= opts.from);
      if (v0 < 0) v0 = N - 1;
      want = isNum(cs[0].t) && opts.from < cs[0].t ? Infinity : N - v0;
      if (N - v0 > MAX_N) { v0 = N - MAX_N; capped = true; want = MAX_N; }
    } else {
      want = isNum(opts.n) && opts.n > 0 ? Math.round(opts.n) : P ? candlesIn(T.id, P.ms) : 60;
      v0 = Math.max(0, N - want);
    }
    v0 = Math.min(v0, N - 2);
    const n = N - v0;
    const isShort = n < want; // hay menos historia que la pedida
    const last = N - 1;
    const view = cs.slice(v0);
    const live = isNum(cs[last].end) && cs[last].end > now;
    const lastClosed = live ? last - 1 : last;
    const price = cs[last].c;
    const since = 'desde el ' + dtf('dmy', { day: 'numeric', month: 'short', year: 'numeric' }).format(view[0].t);
    const period = (isNum(opts.from) || isShort || capped) ? since : (opts.text || (P ? P.text : 'las últimas ' + n + ' velas'));
    const inP = /^desde/.test(period) ? period : 'en ' + period; // «en el último mes» / «desde el 3 mar 2025»
    const closes = cs.map((c) => c.c);
    const M20 = sma(closes, 20);
    const M50 = sma(closes, 50);
    const M200 = sma(closes, 200);
    const R = rsi(closes, 14);
    const A = atr(cs, 14);

    // Resumen del periodo
    const first = view[0].o;
    const chg = price / first - 1;
    let hiI = 0;
    let loI = 0;
    for (let i = 1; i < n; i++) { if (view[i].h > view[hiI].h) hiI = i; if (view[i].l < view[loI].l) loI = i; }
    const hi = view[hiI].h;
    const lo = view[loI].l;

    // Volatilidad
    const aI = Math.max(0, lastClosed);
    const atrNow = isNum(A[aI]) ? A[aI] : rng(cs[aI]);
    const atrPct = atrNow / price;
    const hist = [];
    for (let i = 0; i <= lastClosed - 14; i++) if (isNum(A[i]) && cs[i].c > 0) hist.push(A[i] / cs[i].c);
    let base = hist.length >= 30 ? median(hist) : NaN;
    if (!isNum(base)) {
      const all = [];
      for (let i = 0; i <= lastClosed; i++) if (isNum(A[i]) && cs[i].c > 0) all.push(A[i] / cs[i].c);
      if (all.length >= 20) base = median(all);
    }
    const ratio = isNum(base) && base > 0 ? atrPct / base : NaN;
    const volLabel = !isNum(ratio) ? '' : ratio >= 1.35 ? 'Alta' : ratio <= 0.75 ? 'Baja' : 'Normal';
    const rangePct = hi / lo - 1;
    const vol = {
      atr: atrNow, pct: atrPct, ratio, label: volLabel || 'Sin comparar', rangePct,
      text: [
        'Cada vela ' + T.each + ' se mueve en promedio ' + fmt.pct(atrPct, { sign: false }) + ' (≈ ' + fmt.price(atrNow) + ').',
        cap(inP) + ' osciló entre ' + fmt.price(lo) + ' y ' + fmt.price(hi) + ': un rango de ' + fmt.pct(rangePct, { sign: false }) + '.',
      ],
    };
    if (volLabel === 'Alta') vol.text.push('Está más agitada de lo normal para esta moneda (unas ' + ratio.toFixed(1).replace('.', fmt.getStyle() === 'es' ? ',' : '.') + ' veces su movimiento habitual): los saltos pueden ser bruscos en ambos sentidos.');
    else if (volLabel === 'Baja') vol.text.push('Está más tranquila de lo normal para esta moneda (' + fmt.pct(1 - ratio, { sign: false }) + ' menos movimiento de lo habitual). Las calmas largas a veces terminan en un movimiento fuerte.');
    else if (volLabel === 'Normal') vol.text.push('Es un nivel de movimiento normal para esta moneda.');

    // Tendencia: cuatro señales sencillas
    const rets = [];
    for (let i = v0 + 1; i <= last; i++) rets.push(Math.log(cs[i].c / cs[i - 1].c));
    const sd = stdev(rets);
    const thr = Math.max(0.004, isNum(sd) ? 0.8 * sd * Math.sqrt(n) : 0.02);
    const signals = [];
    const pctTxt = fmt.pct(chg);
    const absTxt = fmt.pct(Math.abs(chg), { sign: false });
    let s1 = 0;
    if (chg > thr) { s1 = 1; signals.push({ d: 1, text: cap(inP) + ' subió ' + absTxt + '.' }); }
    else if (chg < -thr) { s1 = -1; signals.push({ d: -1, text: cap(inP) + ' bajó ' + absTxt + '.' }); }
    else signals.push({ d: 0, text: cap(inP) + ' casi no cambió (' + pctTxt + ') frente a lo que suele moverse.' });
    const m20 = M20[last];
    const m50 = M50[last];
    const m200 = M200[last];
    let s2 = null;
    if (isNum(m20)) {
      s2 = price >= m20 ? 1 : -1;
      signals.push({ d: s2, text: 'Está ' + (s2 > 0 ? 'por encima' : 'por debajo') + ' de su media de 20 velas.' });
    }
    let s3 = null;
    if (isNum(m20) && isNum(m50)) {
      s3 = m20 >= m50 ? 1 : -1;
      signals.push({ d: s3, text: 'La media de 20 está ' + (s3 > 0 ? 'por encima' : 'por debajo') + ' de la de 50: el corto plazo va ' + (s3 > 0 ? 'más fuerte' : 'más débil') + ' que el mediano.' });
    }
    const k3 = Math.max(2, Math.floor(n / 3));
    const ext = (arr) => ({ h: Math.max(...arr.map((c) => c.h)), l: Math.min(...arr.map((c) => c.l)) });
    const e1 = ext(view.slice(0, k3));
    const e3 = ext(view.slice(n - k3));
    let s4 = 0;
    if (n >= 6) {
      if (e3.h > e1.h && e3.l > e1.l) s4 = 1;
      else if (e3.h < e1.h && e3.l < e1.l) s4 = -1;
      signals.push({ d: s4, text: s4 > 0 ? 'Marca máximos y mínimos cada vez más altos (escalera hacia arriba).' : s4 < 0 ? 'Marca máximos y mínimos cada vez más bajos (escalera hacia abajo).' : 'Sus máximos y mínimos no forman una escalera clara.' });
    }
    const used = [s1, s2, s3, n >= 6 ? s4 : null].filter((x) => x !== null);
    const score = used.reduce((a, b) => a + b, 0);
    const avail = used.length;
    const ratioT = avail ? score / avail : 0;
    let dir = 0;
    let label = 'Lateral';
    let short = 'Lateral';
    if (ratioT >= 0.45) { dir = 1; short = 'Alcista'; label = ratioT >= 0.95 ? 'Tendencia alcista clara' : ratioT >= 0.7 ? 'Tendencia alcista' : 'Ligeramente alcista'; }
    else if (ratioT <= -0.45) { dir = -1; short = 'Bajista'; label = ratioT <= -0.95 ? 'Tendencia bajista clara' : ratioT <= -0.7 ? 'Tendencia bajista' : 'Ligeramente bajista'; }
    else label = 'Lateral, sin dirección clara';
    const ups = used.filter((x) => x > 0).length;
    const downs = used.filter((x) => x < 0).length;
    const trend = {
      dir, label, short, score, avail, signals,
      count: dir > 0 ? ups + ' de ' + avail + ' señales al alza' : dir < 0 ? downs + ' de ' + avail + ' señales a la baja' : 'señales mezcladas',
    };

    // Fuerza (RSI)
    let rsiOut = null;
    const rv = R[last];
    if (isNum(rv)) {
      const v = Math.round(rv);
      let lb;
      let tx;
      if (rv >= 70) { lb = 'Sobrecompra'; tx = 'Subió muy rápido. A veces le sigue una pausa o un retroceso.'; }
      else if (rv >= 58) { lb = 'Fuerza compradora'; tx = 'Las subidas recientes pesan más que las bajadas.'; }
      else if (rv > 42) { lb = 'Equilibrio'; tx = 'Ni compradores ni vendedores dominan con claridad.'; }
      else if (rv > 30) { lb = 'Fuerza vendedora'; tx = 'Las bajadas recientes pesan más que las subidas.'; }
      else { lb = 'Sobreventa'; tx = 'Cayó muy rápido. A veces le sigue un rebote.'; }
      rsiOut = { v, label: lb, text: tx };
    }

    // Soportes y resistencias
    const tol = Math.max(0.5 * atrNow, price * 0.002);
    const kp = n >= 200 ? 5 : n >= 48 ? 3 : 2; // en periodos largos solo cuentan los giros más marcados
    const levels = clusterLevels(swingPoints(cs, v0, last, kp), tol).map((L) => Object.assign(L, { dist: L.price / price - 1, last: L.last - v0 }));
    const sup = pickLevels(levels.filter((L) => L.price < price).sort((a, b) => b.price - a.price), tol).map((L) => Object.assign({}, L, { kind: 's' }));
    const res = pickLevels(levels.filter((L) => L.price >= price).sort((a, b) => a.price - b.price), tol).map((L) => Object.assign({}, L, { kind: 'r' }));
    const why = (L) => {
      if (L.kind === 's') return L.touches >= 2 ? 'el precio rebotó aquí ' + L.touches + ' veces' : L.ext === 'min' ? 'el punto más bajo del periodo' : 'un piso reciente: rebotó desde aquí';
      return L.touches >= 2 ? 'el precio se frenó aquí ' + L.touches + ' veces' : L.ext === 'max' ? 'el punto más alto del periodo' : 'un techo reciente: se frenó aquí';
    };
    for (const L of sup.concat(res)) {
      L.why = why(L);
      L.near = Math.abs(L.price - price) <= 0.3 * atrNow;
    }
    const lvText = [];
    const s1L = sup[0];
    const r1L = res[0];
    if (!s1L) lvText.push('El precio está en el punto más bajo del periodo: no hay un soporte a la vista.');
    if (!r1L) lvText.push('El precio está en el punto más alto del periodo: no hay una resistencia a la vista.');
    if (s1L && r1L) {
      const pos = (price - s1L.price) / (r1L.price - s1L.price);
      if (s1L.near) lvText.push('El precio está justo sobre el soporte de ' + fmt.price(s1L.price) + '.');
      else if (r1L.near) lvText.push('El precio está justo debajo de la resistencia de ' + fmt.price(r1L.price) + '.');
      else if (pos >= 0.66) lvText.push('El precio está más cerca de la resistencia que del soporte.');
      else if (pos <= 0.34) lvText.push('El precio está más cerca del soporte que de la resistencia.');
      else lvText.push('El precio está a mitad de camino entre el soporte y la resistencia.');
    }

    // Medias móviles
    const maText = [];
    const rel = (m) => fmt.pct(price / m - 1);
    const maLine = (k, m) => 'Media de ' + k + ' velas: ' + fmt.price(m) + ' (el precio está ' + (price >= m ? 'por encima, ' : 'por debajo, ') + rel(m) + ').';
    if (isNum(m20)) maText.push(maLine(20, m20));
    if (isNum(m50)) maText.push(maLine(50, m50));
    if (isNum(m200)) maText.push(maLine(200, m200) + ' ' + (price >= m200 ? 'Por encima de la de 200, la tendencia de fondo es positiva.' : 'Por debajo de la de 200, la tendencia de fondo es negativa.'));
    const crossOf = (X, Y) => {
      for (let i = last; i > v0; i--) {
        if (!isNum(X[i]) || !isNum(Y[i]) || !isNum(X[i - 1]) || !isNum(Y[i - 1])) break;
        const a = Math.sign(X[i] - Y[i]);
        const b = Math.sign(X[i - 1] - Y[i - 1]);
        if (a && b && a !== b) return { i, up: a > 0, ago: last - i };
      }
      return null;
    };
    const agoTxt = (x) => (x.ago === 0 ? 'En la vela actual' : x.ago === 1 ? 'Hace 1 vela' : 'Hace ' + x.ago + ' velas');
    const cx1 = crossOf(M20, M50);
    if (cx1) maText.push(agoTxt(cx1) + ' la media de 20 cruzó ' + (cx1.up ? 'por encima' : 'por debajo') + ' de la de 50: suele leerse como señal ' + (cx1.up ? 'alcista' : 'bajista') + ' de corto plazo.');
    const cx2 = crossOf(M50, M200);
    if (cx2) maText.push(agoTxt(cx2) + ' la media de 50 cruzó ' + (cx2.up ? 'por encima' : 'por debajo') + ' de la de 200 (' + (cx2.up ? '«cruce dorado», señal alcista de fondo' : '«cruce de la muerte», señal bajista de fondo') + ').');
    if (!isNum(m20)) maText.push('Todavía no hay velas suficientes para calcular las medias móviles.');
    else if (!isNum(m50)) maText.push('No hay velas suficientes para la media de 50.');

    // Patrones (solo velas cerradas)
    const pats = patterns(cs, Math.max(v0, 2), lastClosed, A).map((p) => {
      const c = cs[p.i];
      const pr = cs[p.i - 1] || c;
      let extra = '';
      // Un patrón de giro cerca de una zona probada al menos dos veces pesa más
      const turn = !/^(soldiers|crows|bigUp|bigDown|doji)$/.test(p.key);
      if (turn && p.bias > 0 && levels.some((L) => L.touches >= 2 && Math.abs(Math.min(c.l, pr.l) - L.price) <= tol)) extra = ' Se formó sobre una zona de soporte, lo que le da más peso.';
      else if (turn && p.bias < 0 && levels.some((L) => L.touches >= 2 && Math.abs(Math.max(c.h, pr.h) - L.price) <= tol)) extra = ' Se formó en una zona de resistencia, lo que le da más peso.';
      const tx = p.key === 'doji' ? p.text.replace(/\.$/, '') + (p.ctx === 'up' ? ' después de una subida: el impulso podría estar perdiendo fuerza.' : ' después de una caída: la presión vendedora podría estar perdiendo fuerza.') : p.text;
      return Object.assign({}, p, { i: p.i - v0, when: when(c.t, T.id), latest: p.i === lastClosed, recent: p.i >= lastClosed - 5, text: tx + extra });
    });
    const recent = pats.filter((p) => p.recent).sort((a, b) => b.i - a.i).slice(0, 3);

    // Frase de resumen
    let lead = cap(label.toLowerCase()) + ' ' + inP + ': el precio ' + (chg >= 0 ? 'subió ' : 'bajó ') + absTxt + '.';
    if (/^lateral/i.test(label)) lead = 'Sin una dirección clara ' + inP + ' (' + pctTxt + ').';
    if (volLabel === 'Alta') lead += ' Se está moviendo más de lo normal.';
    else if (volLabel === 'Baja') lead += ' Se está moviendo menos de lo normal.';
    else if (volLabel === 'Normal') lead += ' Se mueve dentro de lo normal.';
    if (s1L && r1L) {
      lead += ' Soporte más cercano: ' + fmt.price(s1L.price) + ' (' + fmt.pct(s1L.dist) + '); resistencia: ' + fmt.price(r1L.price) + ' (' + fmt.pct(r1L.dist) + ').';
    } else if (!r1L) lead += ' Está en máximos del periodo.';
    else if (!s1L) lead += ' Está en mínimos del periodo.';
    if (recent.length) lead += ' Último patrón: ' + recent[0].name.toLowerCase() + ' (' + (recent[0].bias > 0 ? 'señal alcista' : recent[0].bias < 0 ? 'señal bajista' : 'indecisión') + ').';

    // Tu precio promedio (solo descriptivo)
    let avg = null;
    if (isNum(opts.avg) && opts.avg > 0) {
      const d = opts.avg / price - 1;
      avg = { price: opts.avg, dist: d, text: 'Tu precio promedio (' + fmt.price(opts.avg) + ') está ' + fmt.pct(Math.abs(d), { sign: false }) + (d >= 0 ? ' por encima' : ' por debajo') + ' del precio actual' + (opts.avg >= lo && opts.avg <= hi ? ', dentro del rango del periodo.' : opts.avg > hi ? ', por encima del máximo del periodo.' : ', por debajo del mínimo del periodo.') };
    }

    return {
      ok: true, tf: T, per: P, n, want, short: isShort, capped, from: view[0].t, period, live, price, first, chg, hi, lo, hiI, loI,
      view,
      ma20: M20.slice(v0),
      ma50: M50.slice(v0),
      trend, rsi: rsiOut, vol,
      levels: { sup, res, tol, text: lvText },
      ma: { m20, m50, m200, text: maText },
      patterns: pats, recent,
      lead, avg,
    };
  }

  return { TFS, tf, PERIODS, periodsFor, periodOf, MIN_N, MAX_N, sma, rsi, atr, fromPoints, patterns, swingPoints, clusterLevels, analyze, when, PAT };
});
