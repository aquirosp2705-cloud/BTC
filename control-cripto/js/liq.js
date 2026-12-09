/* Mapa de liquidaciones ESTIMADO de BTC. Lógica pura, sin dependencias.
   Funciona en el navegador (window.CC.liq) y en Node (module.exports) para las pruebas.

   Los mapas de liquidaciones "reales" (Coinglass y similares) son de pago. Este los estima con datos públicos:
   1. Cada hora que el interés abierto (contratos de futuros abiertos en Binance + Bybit) SUBE, entraron posiciones
      nuevas al precio de esa hora (entre su mínimo y su máximo).
   2. Se reparten entre longs y shorts según quién empujó más en esa hora (compradores o vendedores agresivos).
   3. A cada una se le asignan apalancamientos típicos (5x a 100x) y se calcula a qué precio se liquidaría:
      long → entrada × (1 − 1/apalancamiento + margen de mantenimiento); short → entrada × (1 + 1/apal. − margen).
   4. Si después el precio pasa por ese nivel, esas posiciones se dan por liquidadas y se borran del mapa.
      Cuando el interés abierto BAJA, se cierran posiciones (más shorts si dominaron las compras, más longs si las
      ventas) y además se desvanecen poco a poco (vida media de 10 días) por los cierres que no se ven.
   Resultado: cuánto dinero (USD) quedaría liquidado en cada nivel de precio, hora por hora. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.CC = root.CC || {}).liq = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HOUR = 3600000;
  /* Apalancamientos típicos en futuros de BTC y qué parte del dinero usa cada uno (suman 1). */
  const LEVERAGE = [
    { x: 5, w: 0.08 },
    { x: 10, w: 0.22 },
    { x: 20, w: 0.22 },
    { x: 25, w: 0.16 },
    { x: 50, w: 0.20 },
    { x: 100, w: 0.12 },
  ];
  const MMR = 0.005; // margen de mantenimiento aproximado (0,4 %–0,5 % en BTC)
  const HALF_LIFE_H = 240; // 10 días
  const TAKER_K = 3; // cuánto pesa el lado agresor al repartir longs/shorts
  const SHARE_MIN = 0.2;
  const SHARE_MAX = 0.8;

  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  /* Distancia (fracción del precio de entrada) a la que se liquida una posición con apalancamiento x. */
  const liqDist = (x) => 1 / x - MMR;
  const liqPrice = (entry, x, side) => entry * (side === 'long' ? 1 - liqDist(x) : 1 + liqDist(x));

  /* Paso "redondo" de la grilla de precios, hacia arriba: 47 → 50, 120 → 200. */
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n > 5 ? 10 : n > 2 ? 5 : n > 1 ? 2 : 1) * mag;
  }

  /* Parte de las posiciones nuevas que son longs: 50 % ± lo que dominó la compra (o la venta) agresiva. */
  function longShare(c) {
    const b = c && c.v > 0 && isNum(c.tb) ? c.tb / c.v : 0.5;
    return clamp(0.5 + TAKER_K * (b - 0.5), SHARE_MIN, SHARE_MAX);
  }

  /* Cambio del interés abierto (en BTC) en cada vela horaria, sumando los exchanges disponibles.
     oi: { binance: Map(hora → BTC), bybit: Map(...) } con la foto al inicio de cada hora.
     live: { binance: BTC, bybit: BTC } interés abierto de ahora (cubre la última hora que aún no tiene foto). */
  function deltas(cs, oi, live) {
    const out = new Float64Array(cs.length);
    const tot = new Float64Array(cs.length); // interés abierto al empezar la hora (de los exchanges que aportan)
    const used = [];
    let start = 0; // interés abierto al empezar la primera hora (o el primero que se conozca)
    for (const ex of Object.keys(oi || {})) {
      const m = oi[ex];
      if (!m || !m.size) continue;
      let lastTs = -Infinity;
      let firstTs = Infinity;
      for (const k of m.keys()) { if (k > lastTs) lastTs = k; if (k < firstTs && cs.length && k >= cs[0].t) firstTs = k; }
      const lv = live && isNum(live[ex]) ? live[ex] : NaN;
      let n = 0;
      for (let i = 0; i < cs.length; i++) {
        const t = cs[i].t;
        const a = m.get(t);
        if (!isNum(a)) continue;
        const b = m.get(t + HOUR);
        if (isNum(b)) { out[i] += b - a; tot[i] += a; n++; } else if (t === lastTs && isNum(lv)) { out[i] += lv - a; tot[i] += a; n++; }
      }
      if (n) { used.push(ex); if (isNum(m.get(firstTs))) start += m.get(firstTs); }
    }
    return { d: out, tot, used, start };
  }

  /* Arma el mapa.
     inp.candles: velas de 1 hora en orden { t (apertura, ms), o, h, l, c, v (volumen BTC), tb (compra agresiva BTC) };
                  la última puede estar en curso.
     inp.oi, inp.live: ver deltas().
     inp.pre: velas de 1 hora ANTERIORES a candles (opcional). El interés abierto que ya existía al empezar no se sabe
              a qué precio entró: se reparte entre esas velas según su volumen (lo que se negocia más, pesa más).
     opt.keep: cuántas horas (las últimas) se guardan para dibujar; opt.binSize: tamaño de cada franja de precio. */
  function build(inp, opt) {
    const o = opt || {};
    const cs = (inp && inp.candles) || [];
    const pre = ((inp && inp.pre) || []).filter((c) => cs.length && c.t < cs[0].t);
    const T = cs.length;
    if (!T) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of cs) { if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; }
    for (const c of pre) { if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; }
    const price = cs[T - 1].c;
    const step = o.binSize || niceStep(price * 0.001);
    const pMin = Math.max(step, Math.floor((lo * 0.78) / step) * step);
    const pMax = Math.ceil((hi * 1.25) / step) * step;
    const nB = Math.max(1, Math.round((pMax - pMin) / step));
    const L = new Float64Array(nB); // longs por liquidar (USD) en cada franja
    const S = new Float64Array(nB); // shorts por liquidar (USD)
    const keep = Math.max(1, Math.min(T, o.keep || T));
    const colL = new Float32Array(keep * nB);
    const colS = new Float32Array(keep * nB);
    const decay = Math.pow(0.5, 1 / (o.halfLife || HALF_LIFE_H));
    const { d: dOI, tot: oiTot, used, start: oi0 } = deltas(cs, inp.oi, inp.live);
    const pos = (p) => (p - pMin) / step; // posición continua en la grilla

    // Reparte `amt` en partes iguales entre los precios a y b (a ≤ b).
    function spread(arr, a, b, amt) {
      if (!(amt > 0)) return;
      let x0 = pos(a);
      let x1 = pos(b);
      if (x1 < 0 || x0 >= nB) return;
      if (x1 - x0 < 1e-9) { const j = Math.floor(x0); if (j >= 0 && j < nB) arr[j] += amt; return; }
      const per = amt / (x1 - x0);
      x0 = Math.max(0, x0);
      x1 = Math.min(nB, x1);
      for (let j = Math.floor(x0); j < Math.ceil(x1); j++) {
        const ov = Math.min(j + 1, x1) - Math.max(j, x0);
        if (ov > 0) arr[j] += per * ov;
      }
    }
    // El precio bajó hasta p: se liquidan los longs con nivel en p o más arriba.
    function hitLongs(p) {
      let s = 0;
      for (let j = Math.max(0, Math.ceil(pos(p) - 0.5)); j < nB; j++) { s += L[j]; L[j] = 0; }
      return s;
    }
    // El precio subió hasta p: se liquidan los shorts con nivel en p o más abajo.
    function hitShorts(p) {
      let s = 0;
      for (let j = Math.min(nB - 1, Math.floor(pos(p) - 0.5)); j >= 0; j--) { s += S[j]; S[j] = 0; }
      return s;
    }
    const scale = (arr, f) => { if (f >= 1) return; const g = Math.max(0, f); for (let j = 0; j < nB; j++) arr[j] *= g; };
    const fade = () => { for (let j = 0; j < nB; j++) { L[j] *= decay; S[j] *= decay; } };
    // Abre posiciones por `usd` en la hora c: longs y shorts con cada apalancamiento típico.
    // Las entradas se concentran cerca del precio típico de la hora (60 %) y el resto se reparte en todo su rango.
    function open(c, usd, s) {
      const tp = (c.h + c.l + c.c) / 3;
      const r = (c.h - c.l) * 0.2;
      const a = Math.max(c.l, tp - r);
      const b = Math.min(c.h, tp + r);
      for (const lv of LEVERAGE) {
        const k = liqDist(lv.x);
        const ul = usd * s * lv.w;
        const us = usd * (1 - s) * lv.w;
        spread(L, a * (1 - k), b * (1 - k), ul * 0.6);
        spread(L, c.l * (1 - k), c.h * (1 - k), ul * 0.4);
        spread(S, a * (1 + k), b * (1 + k), us * 0.6);
        spread(S, c.l * (1 + k), c.h * (1 + k), us * 0.4);
      }
    }

    // 0) Lo que ya estaba abierto al empezar: entradas repartidas en las horas previas según su volumen
    //    (las que el precio ya liquidó no cuentan) y escaladas al interés abierto de ese momento.
    if (pre.length && oi0 > 0) {
      for (const c of pre) {
        fade();
        hitLongs(c.l);
        hitShorts(c.h);
        if (c.v > 0) { open(c, c.v * ((c.h + c.l + c.c) / 3), longShare(c)); hitLongs(c.c); hitShorts(c.c); }
      }
      hitLongs(cs[0].o);
      hitShorts(cs[0].o);
      let tot = 0;
      for (let j = 0; j < nB; j++) tot += L[j] + S[j];
      if (tot > 0) { const f = (oi0 * cs[0].o) / tot; for (let j = 0; j < nB; j++) { L[j] *= f; S[j] *= f; } }
    }

    let liquidated = 0;
    for (let i = 0; i < T; i++) {
      const c = cs[i];
      fade();
      // 1) Lo que el rango de esta hora alcanzó a tocar queda liquidado.
      let gone = hitLongs(c.l) + hitShorts(c.h);
      // 2) Posiciones nuevas o cerradas según el cambio del interés abierto.
      const d = dOI[i];
      const s = longShare(c);
      if (d > 0) {
        open(c, (d * (c.h + c.l + c.c)) / 3, s);
        // Las que abrieron en esta hora y ya quedaron del otro lado del cierre, cayeron en la misma hora.
        gone += hitLongs(c.c) + hitShorts(c.c);
      } else if (d < 0 && oiTot[i] > 0) {
        // Bajó el interés abierto: parte es por las liquidaciones de arriba; el resto son cierres voluntarios,
        // repartidos entre TODAS las posiciones abiertas (más longs si dominaron las ventas, más shorts si las compras).
        const f = Math.max(0, (-d * c.c - gone) / (oiTot[i] * c.c));
        scale(L, 1 - f * 2 * (1 - s));
        scale(S, 1 - f * 2 * s);
      }
      liquidated += gone;
      const k = i - (T - keep);
      if (k >= 0) { colL.set(L, k * nB); colS.set(S, k * nB); }
    }

    return {
      price,
      step,
      pMin,
      nB,
      keep,
      t: cs.slice(T - keep).map((c) => c.t),
      o: cs.slice(T - keep).map((c) => c.o),
      h: cs.slice(T - keep).map((c) => c.h),
      l: cs.slice(T - keep).map((c) => c.l),
      c: cs.slice(T - keep).map((c) => c.c),
      colL,
      colS,
      L,
      S,
      used,
      liquidated,
    };
  }

  const center = (m, j) => m.pMin + (j + 0.5) * m.step;
  const binOf = (m, p) => Math.floor((p - m.pMin) / m.step);

  /* Monto acumulado que se liquidaría si el precio fuera desde el actual hasta p
     (shorts si p está arriba, longs si está abajo). */
  function cumulative(m, p) {
    let s = 0;
    if (p >= m.price) { for (let j = 0; j < m.nB; j++) { const x = center(m, j); if (x > m.price && x <= p) s += m.S[j]; } }
    else { for (let j = 0; j < m.nB; j++) { const x = center(m, j); if (x < m.price && x >= p) s += m.L[j]; } }
    return s;
  }

  function smooth(arr, r) {
    const n = arr.length;
    const out = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      let s = 0;
      let w = 0;
      for (let k = -r; k <= r; k++) {
        const q = j + k;
        if (q < 0 || q >= n) continue;
        const ww = r + 1 - Math.abs(k);
        s += arr[q] * ww;
        w += ww;
      }
      out[j] = w ? s / w : 0;
    }
    return out;
  }

  /* Las zonas más fuertes a cada lado del precio actual (hasta ±range), ordenadas por cercanía.
     Cada zona: { side: 'short'|'long', lo, hi, mid, usd, dist (fracción), share (vs. la más fuerte) }. */
  function zones(m, opt) {
    const o = opt || {};
    const range = o.range || 0.15;
    const max = o.max || 3;
    const r = Math.max(2, Math.round((m.price * 0.002) / m.step));
    const out = { above: [], below: [] };
    for (const side of ['short', 'long']) {
      const raw = side === 'short' ? m.S : m.L;
      const sm = smooth(raw, r);
      const a = side === 'short' ? binOf(m, m.price) + 1 : Math.max(0, binOf(m, m.price * (1 - range)));
      const b = side === 'short' ? Math.min(m.nB - 1, binOf(m, m.price * (1 + range))) : binOf(m, m.price) - 1;
      const used = new Uint8Array(m.nB);
      let top = 0;
      for (let j = Math.max(0, a); j <= b; j++) if (sm[j] > top) top = sm[j];
      const list = [];
      while (list.length < max && top > 0) {
        let pk = -1;
        for (let j = Math.max(0, a); j <= b; j++) if (!used[j] && (pk < 0 || sm[j] > sm[pk])) pk = j;
        if (pk < 0 || sm[pk] < top * 0.15) break;
        let x0 = pk;
        let x1 = pk;
        while (x0 - 1 >= Math.max(0, a) && !used[x0 - 1] && sm[x0 - 1] >= sm[pk] * 0.6) x0--;
        while (x1 + 1 <= b && !used[x1 + 1] && sm[x1 + 1] >= sm[pk] * 0.6) x1++;
        let usd = 0;
        let wp = 0;
        for (let j = x0; j <= x1; j++) { used[j] = 1; usd += raw[j]; wp += raw[j] * center(m, j); }
        // también se marcan las franjas vecinas que bajan desde el pico, para no repetir la misma zona
        for (let j = x0 - 1; j >= Math.max(0, a) && !used[j] && sm[j] <= sm[j + 1]; j--) used[j] = 1;
        for (let j = x1 + 1; j <= b && !used[j] && sm[j] <= sm[j - 1]; j++) used[j] = 1;
        if (!(usd > 0)) continue;
        const mid = wp / usd;
        list.push({ side, lo: m.pMin + x0 * m.step, hi: m.pMin + (x1 + 1) * m.step, mid, usd, dist: (mid - m.price) / m.price });
      }
      const best = list.reduce((s, z) => Math.max(s, z.usd), 0);
      for (const z of list) z.share = best ? z.usd / best : 0;
      list.sort((p, q) => Math.abs(p.dist) - Math.abs(q.dist));
      if (side === 'short') out.above = list; else out.below = list;
    }
    out.up5 = cumulative(m, m.price * 1.05);
    out.up10 = cumulative(m, m.price * 1.1);
    out.dn5 = cumulative(m, m.price * 0.95);
    out.dn10 = cumulative(m, m.price * 0.9);
    return out;
  }

  return { HOUR, LEVERAGE, MMR, HALF_LIFE_H, liqDist, liqPrice, niceStep, longShare, deltas, build, cumulative, zones, smooth };
});
