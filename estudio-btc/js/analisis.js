/* Cálculos del estudio de BTC. Lógica pura, sin dependencias ni red.
   Funciona en el navegador (window.EB.analisis) y en Node (module.exports) para las pruebas.
   Una vela: { t (inicio, ms UTC), o, h, l, c, v (volumen en USD), tb (volumen de compras agresivas en USD o null),
   aprox (apertura y cierre aproximados), relleno (día sin datos del exchange principal), vivo (todavía no cerró) }. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.EB = root.EB || {}).analisis = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HORA = 3600000;
  const DIA = 86400000;
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const dia = (s) => Date.parse(String(s).slice(0, 10) + 'T00:00:00Z');
  const iso = (t) => new Date(t).toISOString().slice(0, 10);

  /* ---------- Datos ---------- */
  /* Archivo data/btc-diario.json → { velas, fuentes, actualizado, hasta } */
  function desdeArchivo(j) {
    if (!j || !Array.isArray(j.d) || !j.desde) throw new Error('Archivo de datos inválido');
    const t0 = dia(j.desde);
    const f0 = (j.fuentes || [])[0];
    const aproxHasta = f0 && /promedio/i.test(f0.nota || '') ? dia(f0.hasta) : -Infinity;
    const marcados = new Set([].concat(j.rellenos || [], j.huecos || []));
    const velas = new Array(j.d.length);
    for (let i = 0; i < j.d.length; i++) {
      const r = j.d[i];
      const t = t0 + i * DIA;
      velas[i] = { t, o: r[0], h: r[1], l: r[2], c: r[3], v: r[4] || 0, tb: r.length > 5 && isNum(r[5]) ? r[5] : null, aprox: t <= aproxHasta, relleno: marcados.size ? marcados.has(iso(t)) : false };
    }
    return { velas, fuentes: j.fuentes || [], actualizado: j.actualizado || null, hasta: velas.length ? velas[velas.length - 1].t : null };
  }

  /* Velas de Binance (klines) → velas. ahora: para marcar la que todavía no cerró. */
  function desdeBinance(rows, ahora) {
    const out = [];
    for (const k of rows || []) {
      if (!Array.isArray(k)) continue;
      const x = { t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[7], tb: isNum(+k[10]) ? +k[10] : null, vivo: isNum(ahora) && +k[6] >= ahora };
      if (isNum(x.t) && x.o > 0 && x.h > 0 && x.l > 0 && x.c > 0) out.push(x);
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /* Velas de Bitstamp (respaldo, sin compras agresivas). paso: duración de la vela en ms. */
  function desdeBitstamp(j, ahora, paso) {
    const out = [];
    for (const r of (j && j.data && j.data.ohlc) || []) {
      const t = +r.timestamp * 1000;
      const o = +r.open; const h = +r.high; const l = +r.low; const c = +r.close;
      if (!(isNum(t) && o > 0 && h > 0 && l > 0 && c > 0)) continue;
      out.push({ t, o, h, l, c, v: +r.volume * (h + l + c) / 3, tb: null, vivo: isNum(ahora) && t + (paso || DIA) > ahora });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /* Une dos listas de velas (b reemplaza a a en la misma hora de inicio). */
  function unir(a, b) {
    const m = new Map();
    for (const x of a || []) m.set(x.t, x);
    for (const x of b || []) m.set(x.t, x);
    return Array.from(m.values()).sort((x, y) => x.t - y.t);
  }

  /* Primer índice con t >= x · último índice con t <= x */
  function idxDesde(v, x) { let lo = 0; let hi = v.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m].t < x) lo = m + 1; else hi = m; } return lo; }
  function idxHasta(v, x) { let lo = 0; let hi = v.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m].t <= x) lo = m + 1; else hi = m; } return lo - 1; }
  function rango(v, a, b) { const i = idxDesde(v, a); const j = idxHasta(v, b); return j >= i ? v.slice(i, j + 1) : []; }

  /* Sumas y máximos acumulados de los cierres (para medias móviles y máximos históricos rápidos). */
  const CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
  function prefijos(v) {
    if (CACHE && CACHE.has(v)) return CACHE.get(v);
    const n = v.length;
    const suma = new Float64Array(n + 1);
    const maxC = new Float64Array(n);
    const maxCi = new Int32Array(n);
    const maxH = new Float64Array(n);
    const maxHi = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      suma[i + 1] = suma[i] + v[i].c;
      if (i === 0 || v[i].c >= maxC[i - 1]) { maxC[i] = v[i].c; maxCi[i] = i; } else { maxC[i] = maxC[i - 1]; maxCi[i] = maxCi[i - 1]; }
      if (i === 0 || v[i].h >= maxH[i - 1]) { maxH[i] = v[i].h; maxHi[i] = i; } else { maxH[i] = maxH[i - 1]; maxHi[i] = maxHi[i - 1]; }
    }
    const p = { suma, maxC, maxCi, maxH, maxHi };
    if (CACHE) CACHE.set(v, p);
    return p;
  }
  /* Media móvil simple de n cierres que termina en el índice i (null si no hay suficientes). */
  function media(v, i, n) {
    if (i < n - 1 || i >= v.length) return null;
    const s = prefijos(v).suma;
    return (s[i + 1] - s[i + 1 - n]) / n;
  }

  /* ---------- Duración de las velas ---------- */
  const TF = {
    '1h': { id: '1h', ms: HORA, corto: '1 h', una: 'hora', unas: 'horas', intradia: true },
    '4h': { id: '4h', ms: 4 * HORA, corto: '4 h', una: 'vela de 4 horas', unas: 'velas de 4 horas', intradia: true },
    '1d': { id: '1d', ms: DIA, corto: 'Día', una: 'día', unas: 'días' },
    '1w': { id: '1w', ms: 7 * DIA, corto: 'Semana', una: 'semana', unas: 'semanas' },
    '1M': { id: '1M', ms: 30.4375 * DIA, corto: 'Mes', una: 'mes', unas: 'meses' },
    '3M': { id: '3M', ms: 91.3 * DIA, corto: 'Trimestre', una: 'trimestre', unas: 'trimestres' },
    '1y': { id: '1y', ms: 365.25 * DIA, corto: 'Año', una: 'año', unas: 'años' },
  };
  const INICIO_BINANCE = dia('2017-08-17');
  /* ¿Se pueden pedir velas de horas para ese periodo? (Binance desde ago-2017; hasta ~1.000 velas) */
  function intradiaPosible(tf, a, b) {
    if (!TF[tf] || !TF[tf].intradia) return true;
    const dias = (b - a) / DIA + 1;
    return a >= INICIO_BINANCE && dias <= (tf === '1h' ? 41 : 166);
  }
  function tfAuto(dias, intradiaOk) {
    if (intradiaOk && dias <= 12) return '1h';
    if (intradiaOk && dias <= 60) return '4h';
    if (dias <= 420) return '1d';
    if (dias <= 2900) return '1w';
    return '1M';
  }
  function inicioDe(t, tf) {
    const d = new Date(t);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    if (tf === '1w') return Date.UTC(y, m, d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // lunes, como Binance
    if (tf === '1M') return Date.UTC(y, m, 1);
    if (tf === '3M') return Date.UTC(y, m - (m % 3), 1);
    if (tf === '1y') return Date.UTC(y, 0, 1);
    if (tf === '4h') return Math.floor(t / (4 * HORA)) * 4 * HORA;
    if (tf === '1h') return Math.floor(t / HORA) * HORA;
    return Date.UTC(y, m, d.getUTCDate());
  }
  function finDe(t0, tf) {
    const d = new Date(t0);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    if (tf === '1M') return Date.UTC(y, m + 1, 1);
    if (tf === '3M') return Date.UTC(y, m + 3, 1);
    if (tf === '1y') return Date.UTC(y + 1, 0, 1);
    return t0 + TF[tf].ms;
  }
  /* Agrupa velas diarias en semanas, meses, trimestres o años. La primera y la última pueden quedar «parciales»
     (el periodo empieza o termina a mitad de mes, o la vela todavía está en curso). */
  function agrupar(velas, tf) {
    if (!velas.length || tf === '1d' || (TF[tf] && TF[tf].intradia)) return velas.slice();
    const out = [];
    let g = null;
    for (const x of velas) {
      const k = inicioDe(x.t, tf);
      if (!g || g.t !== k) {
        g = { t: k, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v, tb: x.tb, aprox: !!x.aprox, vivo: !!x.vivo, n: 1, ultimo: x.t };
        out.push(g);
      } else {
        if (x.h > g.h) g.h = x.h;
        if (x.l < g.l) g.l = x.l;
        g.c = x.c;
        g.v += x.v;
        g.tb = g.tb == null || x.tb == null ? null : g.tb + x.tb;
        g.aprox = g.aprox || !!x.aprox;
        g.vivo = !!x.vivo;
        g.ultimo = x.t;
        g.n++;
      }
    }
    for (const g2 of out) g2.parcial = g2.n < Math.round((finDe(g2.t, tf) - g2.t) / DIA) || g2.vivo;
    return out;
  }

  /* ---------- Resumen del periodo ---------- */
  /* per: velas diarias del periodo; todas: todo el historial diario (para la recuperación de la mayor caída). */
  function resumen(per, todas) {
    const n = per.length;
    if (!n) return null;
    const a = per[0];
    const z = per[n - 1];
    const ini = a.o;
    const fin = z.c;
    let iMax = 0;
    let iMin = 0;
    for (let i = 1; i < n; i++) {
      if (per[i].h > per[iMax].h) iMax = i;
      if (per[i].l < per[iMin].l) iMin = i;
    }
    let s = 0;
    let s2 = 0;
    let nr = 0;
    let arriba = 0;
    let prev = a.o;
    for (const x of per) {
      const lr = Math.log(x.c / prev);
      if (isNum(lr) && !x.relleno) { s += lr; s2 += lr * lr; nr++; }
      if (x.c > prev) arriba++;
      prev = x.c;
    }
    const vol = nr > 2 ? Math.sqrt(Math.max(0, (s2 - (s * s) / nr) / (nr - 1))) * Math.sqrt(365) : null;
    // Mayor caída desde un máximo y mayor subida desde un mínimo (con precios de cierre)
    let pk = 0;
    let vl = 0;
    let dd = 0;
    let ddA = 0;
    let ddB = 0;
    let ru = 0;
    let ruA = 0;
    let ruB = 0;
    for (let i = 0; i < n; i++) {
      const c = per[i].c;
      if (c > per[pk].c) pk = i;
      const d = c / per[pk].c - 1;
      if (d < dd) { dd = d; ddA = pk; ddB = i; }
      if (c < per[vl].c) vl = i;
      const u = c / per[vl].c - 1;
      if (u > ru) { ru = u; ruA = vl; ruB = i; }
    }
    let recup = null;
    if (dd < 0 && todas) {
      const objetivo = per[ddA].c;
      for (let i = idxDesde(todas, per[ddB].t) + 1; i < todas.length; i++) if (todas[i].c >= objetivo) { recup = todas[i].t; break; }
    }
    let sv = 0;
    let stb = 0;
    let nd = 0;
    let dCompra = 0;
    let vtot = 0;
    for (const x of per) {
      vtot += x.v || 0;
      if (x.tb != null && x.v > 0) { sv += x.v; stb += x.tb; nd++; if (x.tb / x.v > 0.5) dCompra++; }
    }
    const dias = Math.round((z.t - a.t) / DIA) + 1;
    return {
      a: a.t, b: z.t, dias, ini, fin, cambio: fin / ini - 1, mult: fin / ini,
      cagr: dias >= 365 ? Math.pow(fin / ini, 365 / dias) - 1 : null,
      max: { v: per[iMax].h, t: per[iMax].t }, min: { v: per[iMin].l, t: per[iMin].t },
      vol, arriba, abajo: n - arriba, n,
      caida: dd < 0 ? { pct: dd, desde: { t: per[ddA].t, v: per[ddA].c }, hasta: { t: per[ddB].t, v: per[ddB].c }, recup } : null,
      subida: ru > 0 ? { pct: ru, desde: { t: per[ruA].t, v: per[ruA].c }, hasta: { t: per[ruB].t, v: per[ruB].c } } : null,
      presion: nd ? { compra: stb / sv, dias: nd, diasCompra: dCompra, desde: per.find((x) => x.tb != null).t } : null,
      volumen: vtot, aprox: per.some((x) => x.aprox), vivo: !!z.vivo,
    };
  }

  /* ---------- Mayores subidas y caídas por vela ---------- */
  /* velas: las del gráfico (cualquier duración). prevClose: cierre de la vela anterior al periodo (si se conoce). */
  function extremos(velas, prevClose, n) {
    const xs = [];
    for (let i = 0; i < velas.length; i++) {
      const x = velas[i];
      const base = i ? velas[i - 1].c : prevClose || x.o;
      xs.push({ i, t: x.t, cambio: x.c / base - 1, desde: base, hasta: x.c, rango: x.h / x.l - 1, aprox: !!x.aprox, parcial: !!x.parcial, vivo: !!x.vivo, v: x.v, tb: x.tb });
    }
    return {
      todas: xs,
      subidas: xs.filter((x) => x.cambio > 0).sort((p, q) => q.cambio - p.cambio).slice(0, n || 5),
      caidas: xs.filter((x) => x.cambio < 0).sort((p, q) => p.cambio - q.cambio).slice(0, n || 5),
    };
  }

  /* ---------- Tramos: las subidas y caídas grandes (de un mínimo a un máximo y al revés) ---------- */
  function umbralAuto(dias) { return dias <= 20 ? 0.04 : dias <= 60 ? 0.07 : dias <= 180 ? 0.12 : dias <= 500 ? 0.2 : dias <= 1600 ? 0.3 : 0.45; }
  /* Zigzag con los cierres: un tramo termina cuando el precio se da vuelta al menos `umbral` desde su extremo. */
  function tramos(per, umbral) {
    const n = per.length;
    if (n < 2) return [];
    const C = per.map((x) => x.c);
    const piv = [];
    let dir = 0;
    let hi = 0;
    let lo = 0;
    let ext = 0;
    for (let i = 1; i < n; i++) {
      const c = C[i];
      if (dir === 0) {
        if (c > C[hi]) hi = i;
        if (c < C[lo]) lo = i;
        if (lo < hi && C[hi] / C[lo] - 1 >= umbral) { piv.push(lo); dir = 1; ext = hi; } else if (hi < lo && 1 - C[lo] / C[hi] >= umbral) { piv.push(hi); dir = -1; ext = lo; }
      } else if (dir === 1) {
        if (c > C[ext]) ext = i;
        else if (1 - c / C[ext] >= umbral) { piv.push(ext); dir = -1; ext = i; }
      } else if (c < C[ext]) ext = i;
      else if (c / C[ext] - 1 >= umbral) { piv.push(ext); dir = 1; ext = i; }
    }
    if (dir !== 0) piv.push(ext);
    const out = [];
    for (let k = 0; k + 1 < piv.length; k++) {
      const A = per[piv[k]];
      const B = per[piv[k + 1]];
      out.push({ tipo: B.c > A.c ? 'subida' : 'caida', desde: { t: A.t, v: A.c }, hasta: { t: B.t, v: B.c }, cambio: B.c / A.c - 1, dias: Math.round((B.t - A.t) / DIA), ultimo: k + 2 === piv.length });
    }
    return out;
  }
  function mayoresTramos(lista, n) {
    return {
      subidas: lista.filter((x) => x.tipo === 'subida').sort((a, b) => b.cambio - a.cambio).slice(0, n || 5),
      caidas: lista.filter((x) => x.tipo === 'caida').sort((a, b) => a.cambio - b.cambio).slice(0, n || 5),
    };
  }

  /* ---------- Simulación de una inversión ---------- */
  /* op: { monto (USD), compra (ms del día), venta (ms del día o null = hasta hoy), modo: 'unica'|'periodica',
           cada: 'semana'|'mes', reparto: 'cada' (el monto es por compra) | 'total' (el monto se reparte) }
     Compra al precio de cierre de cada día de compra. La serie sigue hasta el último dato (para ver «y si la
     mantenía hasta hoy»): los puntos después de la salida llevan tras: true. */
  function simular(todas, op) {
    const monto = op && op.monto;
    if (!(monto > 0) || !todas.length) return null;
    const a = idxDesde(todas, op.compra);
    if (a >= todas.length) return null;
    const b = op.venta != null ? idxHasta(todas, op.venta) : todas.length - 1;
    if (b < a) return null;
    const comp = [];
    if (op.modo === 'periodica') {
      if (op.cada === 'semana') {
        for (let t = todas[a].t; t <= todas[b].t; t += 7 * DIA) comp.push(idxHasta(todas, t));
      } else {
        const d0 = new Date(todas[a].t);
        const dd = d0.getUTCDate();
        for (let k = 0; k < 2400; k++) {
          const y = d0.getUTCFullYear();
          const m = d0.getUTCMonth() + k;
          const ult = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
          const t = Date.UTC(y, m, Math.min(dd, ult));
          if (t > todas[b].t) break;
          comp.push(idxHasta(todas, t));
        }
      }
    } else comp.push(a);
    const idx = Array.from(new Set(comp)).filter((i) => i >= a && i <= b).sort((x, y) => x - y);
    if (!idx.length) return null;
    const porCompra = op.modo === 'periodica' && op.reparto === 'total' ? monto / idx.length : monto;
    const compras = idx.map((i) => ({ i, t: todas[i].t, precio: todas[i].c, usd: porCompra, btc: porCompra / todas[i].c }));
    const serie = [];
    let btc = 0;
    let inv = 0;
    let k = 0;
    for (let i = a; i < todas.length; i++) {
      while (k < compras.length && compras[k].i === i) { btc += compras[k].btc; inv += compras[k].usd; k++; }
      const valor = btc * todas[i].c;
      serie.push({ t: todas[i].t, i, inv, btc, valor, pnl: valor - inv, pct: valor / inv - 1, precio: todas[i].c, tras: i > b });
    }
    const hs = serie.slice(0, b - a + 1);
    const fin = hs[hs.length - 1];
    let mejor = hs[0];
    let peor = hs[0];
    let dg = 0;
    let dp = 0;
    for (const s of hs) {
      if (s.pct > mejor.pct) mejor = s;
      if (s.pct < peor.pct) peor = s;
      if (s.pct > 1e-9) dg++; else if (s.pct < -1e-9) dp++;
    }
    // La racha más larga en pérdida («bajo el agua»)
    let rIni = -1;
    let racha = null;
    for (let j = 0; j <= hs.length; j++) {
      const enPerdida = j < hs.length && hs[j].pct < -1e-9;
      if (enPerdida && rIni < 0) rIni = j;
      if (!enPerdida && rIni >= 0) {
        const len = j - rIni;
        if (!racha || len > racha.dias) racha = { desde: hs[rIni].t, hasta: j < hs.length ? hs[j].t : null, dias: len, abierta: j === hs.length };
        rIni = -1;
      }
    }
    // Recuperación después del peor momento (también después de la salida, si la hubo)
    let recup = null;
    if (peor.pct < -1e-9) for (let j = peor.i - a + 1; j < serie.length; j++) if (serie[j].pct >= 0) { recup = serie[j]; break; }
    // Caída máxima del valor desde su mejor momento (en compra única = la caída del precio desde la compra)
    let pk = hs[0];
    let ddv = 0;
    let ddA = null;
    let ddB = null;
    for (const s of hs) {
      if (s.pnl > pk.pnl) pk = s;
      const d = op.modo === 'periodica' ? (s.pnl - pk.pnl) / Math.max(pk.valor, 1e-9) : s.valor / pk.valor - 1;
      if (d < ddv) { ddv = d; ddA = pk; ddB = s; }
    }
    const ult = serie[serie.length - 1];
    let despues = null;
    if (b < todas.length - 1) {
      const tras = serie.slice(b - a + 1);
      let mx = tras[0];
      let mn = tras[0];
      for (const s of tras) { if (s.pct > mx.pct) mx = s; if (s.pct < mn.pct) mn = s; }
      despues = { hoy: ult, mejor: mx, peor: mn };
    }
    const k30 = Math.max(0, hs.length - 31);
    return {
      op, a: todas[a].t, b: todas[b].t, compras, porCompra, serie, fin, costo: fin.inv / fin.btc,
      mejor, peor, diasGanancia: dg, diasPerdida: dp, dias: hs.length, racha, recup,
      caidaValor: ddv < -1e-9 ? { pct: ddv, desde: ddA, hasta: ddB } : null,
      despues, cambio30: fin.pct - hs[k30].pct, alDia: b === todas.length - 1,
    };
  }

  /* ---------- Cómo le fue a cada tipo de inversor (mismo dinero, mismas fechas) ---------- */
  function perfiles(todas, sim, opt) {
    if (!sim) return [];
    const o = Object.assign({ panico: -0.3, toma: 1 }, opt);
    const hs = sim.serie.filter((s) => !s.tras);
    const fin = sim.fin;
    const P = [];
    P.push({ id: 'mantuvo', t: fin.t, pct: fin.pct, valor: fin.valor, inv: fin.inv });
    const p = hs.find((s) => s.pct <= o.panico);
    P.push(p ? { id: 'panico', t: p.t, pct: p.pct, valor: p.valor, inv: p.inv, vsMantener: fin.valor - p.valor - (fin.inv - p.inv), umbral: o.panico } : { id: 'panico', nunca: true, umbral: o.panico });
    const g = hs.find((s) => s.pct >= o.toma);
    P.push(g ? { id: 'toma', t: g.t, pct: g.pct, valor: g.valor, inv: g.inv, vsMantener: fin.valor - g.valor - (fin.inv - g.inv), umbral: o.toma } : { id: 'toma', nunca: true, umbral: o.toma });
    P.push({ id: 'ideal', t: sim.mejor.t, pct: sim.mejor.pct, valor: sim.mejor.valor, inv: sim.mejor.inv });
    P.push({ id: 'peor', t: sim.peor.t, pct: sim.peor.pct, valor: sim.peor.valor, inv: sim.peor.inv });
    // La otra forma de comprar con el mismo dinero total
    const total = sim.compras.reduce((s, c) => s + c.usd, 0);
    const dias = (sim.b - sim.a) / DIA;
    if (sim.op.modo === 'periodica') {
      const u = simular(todas, { monto: total, compra: sim.a, venta: sim.b, modo: 'unica' });
      if (u) P.push({ id: 'unica', t: u.fin.t, pct: u.fin.pct, valor: u.fin.valor, inv: u.fin.inv });
    } else if (dias >= 56) {
      const cada = dias >= 180 ? 'mes' : 'semana';
      const d = simular(todas, { monto: total, compra: sim.a, venta: sim.b, modo: 'periodica', cada, reparto: 'total' });
      if (d) P.push({ id: 'periodica', cada, t: d.fin.t, pct: d.fin.pct, valor: d.fin.valor, inv: d.fin.inv, compras: d.compras.length });
    }
    // Mejor y peor día para entrar dentro del periodo (compra única, hasta la salida)
    let iMin = sim.serie[0];
    let iMax = sim.serie[0];
    for (const s of hs) { if (s.precio < iMin.precio) iMin = s; if (s.precio > iMax.precio) iMax = s; }
    P.push({ id: 'entradaMin', t: iMin.t, precio: iMin.precio, pct: fin.precio / iMin.precio - 1 });
    P.push({ id: 'entradaMax', t: iMax.t, precio: iMax.precio, pct: fin.precio / iMax.precio - 1 });
    // El vendedor: tenía BTC por ese monto y lo vendió el día de la compra
    const p0 = sim.compras[0].precio;
    P.push({ id: 'vendedor', t: sim.a, precio: p0, pct: fin.precio / p0 - 1, monto: total, hoyPct: todas[todas.length - 1].c / p0 - 1 });
    return P;
  }

  /* ---------- Un inversionista: entró un día con un monto y se mira hasta una fecha (o hasta hoy) ---------- */
  /* inv: { entrada (ms), monto (USD), hasta (ms o null = hasta hoy) }. Compra única al cierre del día de entrada.
     estado: siempreGano (nunca estuvo en pérdida) · recupero (estuvo en pérdida y salió) · devolvio (llegó a ganar más
     de 5 % y lo perdió) · pierde (estuvo en ganancia por momentos) · nuncaGano · igual */
  function inversionista(todas, inv, halvings, opt) {
    if (!inv || !(inv.monto > 0) || !isNum(inv.entrada)) return null;
    const sim = simular(todas, { monto: inv.monto, compra: inv.entrada, venta: inv.hasta == null ? null : inv.hasta, modo: 'unica' });
    if (!sim) return null;
    const hs = sim.serie.filter((s) => !s.tras);
    const fin = sim.fin;
    let gano = false;
    let perdio = false;
    for (const s of hs) { if (s.pct > 0.0005) gano = true; if (s.pct < -0.0005) perdio = true; }
    let estado = 'igual';
    if (fin.pct >= 0.0005) estado = perdio ? 'recupero' : 'siempreGano';
    else if (fin.pct <= -0.0005) estado = sim.mejor.pct > 0.05 ? 'devolvio' : gano ? 'pierde' : 'nuncaGano';
    const s30 = hs[Math.max(0, hs.length - 31)];
    const dobla = hs.find((s) => s.pct >= 1);
    return {
      inv, sim, estado, gano, perdio,
      precio: sim.compras[0].precio, btc: fin.btc,
      ctx: contexto(todas, sim.a, halvings),
      perfiles: perfiles(todas, sim, opt),
      hoy: sim.serie[sim.serie.length - 1],
      mes: hs.length > 31 ? { pct: fin.valor / s30.valor - 1, desde: s30.t } : null,
      dobla: dobla ? { t: dobla.t, dias: Math.round((dobla.t - sim.a) / DIA) } : null,
      devuelto: sim.mejor.valor > fin.valor && sim.mejor.pct > 0.05 ? 1 - fin.valor / sim.mejor.valor : 0,
      aprox: !!todas[sim.compras[0].i].aprox,
    };
  }

  /* ---------- Compradores de cada mes (cohortes) ---------- */
  function cohortePor(dias) { return dias <= 75 ? 'semana' : dias <= 1100 ? 'mes' : dias <= 3300 ? 'trimestre' : 'anio'; }
  const TF_COH = { semana: '1w', mes: '1M', trimestre: '3M', anio: '1y' };
  /* Precio promedio que pagaron los que compraron en cada semana/mes/trimestre/año del periodo (ponderado por el
     volumen negociado), cómo estaban al final del periodo y hoy, y lo mejor y lo peor que vivieron después. */
  function cohortes(todas, a, b, por) {
    const per = rango(todas, a, b);
    if (!per.length) return [];
    const tf = TF_COH[por] || '1M';
    const gs = [];
    let g = null;
    for (const x of per) {
      const k = inicioDe(x.t, tf);
      if (!g || g.k !== k) { g = { k, desde: x.t, hasta: x.t, spv: 0, sv: 0, sc: 0, n: 0, tb: 0, vtb: 0 }; gs.push(g); }
      const tp = (x.h + x.l + x.c) / 3;
      if (x.v > 0) { g.spv += tp * x.v; g.sv += x.v; }
      if (x.tb != null && x.v > 0) { g.tb += x.tb; g.vtb += x.v; }
      g.sc += x.c;
      g.n++;
      g.hasta = x.t;
    }
    const finP = per[per.length - 1].c;
    const hoyP = todas[todas.length - 1].c;
    const iFin = idxHasta(todas, b);
    return gs.map((q) => {
      const precio = q.sv > 0 ? q.spv / q.sv : q.sc / q.n;
      let mn = null;
      let mx = null;
      for (let i = idxDesde(todas, q.hasta + 1); i <= iFin; i++) {
        const c = todas[i].c;
        if (!mn || c < mn.v) mn = { v: c, t: todas[i].t };
        if (!mx || c > mx.v) mx = { v: c, t: todas[i].t };
      }
      return {
        k: q.k, desde: q.desde, hasta: q.hasta, dias: q.n, precio, volumen: q.sv,
        alFinal: finP / precio - 1, hoy: hoyP / precio - 1,
        peor: mn ? { pct: mn.v / precio - 1, t: mn.t } : null,
        mejor: mx ? { pct: mx.v / precio - 1, t: mx.t } : null,
        compra: q.vtb > 0 ? q.tb / q.vtb : null,
      };
    });
  }

  /* ---------- Probabilidad histórica de ganar según el tiempo que se mantiene ---------- */
  const HORIZONTES = [
    { d: 30, nombre: '1 mes' }, { d: 91, nombre: '3 meses' }, { d: 182, nombre: '6 meses' }, { d: 365, nombre: '1 año' },
    { d: 730, nombre: '2 años' }, { d: 1095, nombre: '3 años' }, { d: 1461, nombre: '4 años' }, { d: 1826, nombre: '5 años' },
  ];
  /* Para cada día de compra posible entre a y b (null = toda la historia) y cada plazo: ¿estaba ganando al cumplirse
     el plazo? → [{ d, nombre, n, prob, mediana, peor: { r, t }, mejor: { r, t } }] */
  function probabilidades(todas, a, b, hs) {
    const i0 = a == null ? 0 : idxDesde(todas, a);
    const i1 = b == null ? todas.length - 1 : idxHasta(todas, b);
    return (hs || HORIZONTES).map((h) => {
      let n = 0;
      let gan = 0;
      const rs = [];
      let peor = null;
      let mejor = null;
      for (let i = i0; i <= i1; i++) {
        const j = idxDesde(todas, todas[i].t + h.d * DIA);
        if (j >= todas.length || todas[j].vivo) break;
        const r = todas[j].c / todas[i].c - 1;
        n++;
        if (r > 0) gan++;
        rs.push(r);
        if (!peor || r < peor.r) peor = { r, t: todas[i].t };
        if (!mejor || r > mejor.r) mejor = { r, t: todas[i].t };
      }
      rs.sort((x, y) => x - y);
      return { d: h.d, nombre: h.nombre, n, prob: n ? gan / n : null, mediana: n ? rs[Math.floor((n - 1) / 2)] : null, peor, mejor };
    });
  }

  /* ---------- Dónde estaba el precio en su ciclo ---------- */
  /* halvings: [{ ts, f }] (de eventos.js). → máximo histórico hasta ese día, distancia a él, fase, medias móviles. */
  function contexto(todas, t, halvings) {
    const i = idxHasta(todas, t);
    if (i < 0) return null;
    const p = prefijos(todas);
    const c = todas[i].c;
    const athC = p.maxC[i];
    const dd = c / athC - 1;
    const fase = dd >= -0.1 ? 'maximos' : dd >= -0.3 ? 'correccion' : dd >= -0.6 ? 'bajista' : 'profundo';
    const m200s = media(todas, i, 1400);
    const m200d = media(todas, i, 200);
    const m50d = media(todas, i, 50);
    let prevH = null;
    let nextH = null;
    for (const h of halvings || []) { if (h.ts <= todas[i].t) prevH = h; else if (!nextH) nextH = h; }
    return {
      t: todas[i].t, precio: c, i,
      ath: { v: athC, t: todas[p.maxCi[i]].t, h: p.maxH[i], ht: todas[p.maxHi[i]].t },
      dd, fase, diasDesdeATH: Math.round((todas[i].t - todas[p.maxCi[i]].t) / DIA),
      m200s, m200d, m50d,
      vsM200s: m200s ? c / m200s - 1 : null, vsM200d: m200d ? c / m200d - 1 : null,
      halvingPrev: prevH, halvingNext: nextH,
      diasDesdeHalving: prevH ? Math.round((todas[i].t - prevH.ts) / DIA) : null,
      diasHastaHalving: nextH ? Math.round((nextH.ts - todas[i].t) / DIA) : null,
    };
  }

  /* ---------- Lo que enseña toda la historia ---------- */
  /* Caídas de más de `umbral` desde un máximo histórico, cuánto tardó en volver a ese máximo y el tiempo debajo
     de la media de 200 semanas. */
  function historia(todas, umbral) {
    const u = umbral || 0.5;
    const caidas = [];
    let pk = 0;
    let fondo = 0;
    let enCaida = false;
    for (let i = 1; i < todas.length; i++) {
      const c = todas[i].c;
      if (c >= todas[pk].c) {
        if (enCaida) {
          caidas.push({ pico: { t: todas[pk].t, v: todas[pk].c }, fondo: { t: todas[fondo].t, v: todas[fondo].c }, pct: todas[fondo].c / todas[pk].c - 1, recup: todas[i].t, diasCaida: Math.round((todas[fondo].t - todas[pk].t) / DIA), diasRecup: Math.round((todas[i].t - todas[fondo].t) / DIA) });
          enCaida = false;
        }
        pk = i;
        fondo = i;
      } else {
        if (c < todas[fondo].c) fondo = i;
        if (!enCaida && todas[fondo].c / todas[pk].c - 1 <= -u) enCaida = true;
      }
    }
    if (enCaida) caidas.push({ pico: { t: todas[pk].t, v: todas[pk].c }, fondo: { t: todas[fondo].t, v: todas[fondo].c }, pct: todas[fondo].c / todas[pk].c - 1, recup: null, diasCaida: Math.round((todas[fondo].t - todas[pk].t) / DIA), diasRecup: null, abierta: true });
    let n200 = 0;
    let bajo200 = 0;
    for (let i = 1399; i < todas.length; i++) { const m = media(todas, i, 1400); n200++; if (todas[i].c < m) bajo200++; }
    // Rendimiento de cada año calendario
    const anios = [];
    let ya = null;
    for (const x of todas) {
      const y = new Date(x.t).getUTCFullYear();
      if (!ya || ya.y !== y) { ya = { y, o: x.o, c: x.c, completo: false }; anios.push(ya); } else ya.c = x.c;
    }
    const ult = todas[todas.length - 1];
    for (const y of anios) { y.cambio = y.c / y.o - 1; y.completo = y.y < new Date(ult.t).getUTCFullYear() || new Date(ult.t).getUTCMonth() === 11 && new Date(ult.t).getUTCDate() === 31; }
    return { caidas, bajo200: n200 ? bajo200 / n200 : null, desde200: todas[1399] ? todas[1399].t : null, anios };
  }

  /* ---------- Compradores contra vendedores ---------- */
  /* Días de volumen fuera de lo normal (vs. los 30 días previos): con caída fuerte = posible capitulación (ventas
     por miedo); con subida fuerte = euforia o compras de pánico. */
  function picosVolumen(todas, a, b) {
    const i0 = Math.max(30, idxDesde(todas, a));
    const i1 = idxHasta(todas, b);
    const out = [];
    let s = 0;
    for (let k = i0 - 30; k < i0; k++) s += todas[k] ? todas[k].v : 0;
    for (let i = i0; i <= i1; i++) {
      const x = todas[i];
      const prom = s / 30;
      if (prom > 0 && x.v > 0 && !x.relleno && !todas[i - 1].relleno) {
        out.push({ t: x.t, ratio: x.v / prom, cambio: x.c / todas[i - 1].c - 1, presion: x.tb != null ? x.tb / x.v : null, v: x.v, c: x.c });
      }
      s += x.v - todas[i - 30].v;
    }
    /* Orden por fuerza: tamaño del movimiento × veces el volumen normal (tope 6×, para que un mercado
       diminuto como el de 2010 no gane solo por tener días de volumen raro). */
    const fuerza = (o) => Math.abs(o.cambio) * Math.min(o.ratio, 6);
    return {
      capitulacion: out.filter((o) => o.cambio <= -0.07 && o.ratio >= 1.8).sort((p, q) => fuerza(q) - fuerza(p)).slice(0, 3),
      euforia: out.filter((o) => o.cambio >= 0.07 && o.ratio >= 1.8).sort((p, q) => fuerza(q) - fuerza(p)).slice(0, 3),
    };
  }
  /* Los días en que más dominaron los vendedores y los compradores agresivos (solo con volumen alto, desde 2017). */
  function presionExtremos(per, n) {
    const xs = per.filter((x) => x.tb != null && x.v > 0 && !x.vivo);
    if (xs.length < 5) return null;
    const vols = xs.map((x) => x.v).sort((p, q) => p - q);
    const med = vols[Math.floor(vols.length / 2)];
    const ys = xs.filter((x) => x.v >= med).map((x) => ({ t: x.t, compra: x.tb / x.v, v: x.v }));
    return {
      vendedores: ys.slice().sort((p, q) => p.compra - q.compra).slice(0, n || 3),
      compradores: ys.slice().sort((p, q) => q.compra - p.compra).slice(0, n || 3),
    };
  }

  return {
    HORA, DIA, TF, HORIZONTES, INICIO_BINANCE, dia, iso,
    desdeArchivo, desdeBinance, desdeBitstamp, unir, idxDesde, idxHasta, rango, media, prefijos,
    intradiaPosible, tfAuto, inicioDe, finDe, agrupar,
    resumen, extremos, umbralAuto, tramos, mayoresTramos,
    simular, perfiles, inversionista, cohortePor, cohortes, probabilidades, contexto, historia, picosVolumen, presionExtremos,
  };
});
