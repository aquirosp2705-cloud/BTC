/* Gráficos en canvas, sin librerías: velas de BTC (con volumen y presión compradora) y el valor de una inversión.
   window.EB.grafico. Los colores salen de las variables CSS de la página (tema claro u oscuro).
   Interacción: al pasar el mouse o tocar, un detalle de la vela (onPunto); al hacer clic o tocar, el detalle queda
   fijo (onFijar); arrastrando con el mouse se elige un tramo para estudiar (onSeleccion). */
(function (root, factory) {
  (root.EB = root.EB || {}).grafico = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const HORA = 3600000;
  const DIA = 86400000;
  const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  function leerColores(el) {
    const cs = getComputedStyle(el);
    const v = (n, fb) => (cs.getPropertyValue(n) || '').trim() || fb;
    return {
      sup: v('--panel', '#ffffff'), sup2: v('--panel-2', '#f3f6fb'), tinta: v('--ink', '#0b1424'), tinta2: v('--ink-2', '#4f5d76'), tinta3: v('--ink-3', '#5d6983'),
      linea: v('--line', '#e2e8f2'), linea2: v('--line-2', '#c3cede'), acento: v('--accent', '#0a66c8'),
      sube: v('--up', '#046c32'), baja: v('--down', '#eb626c'), aviso: v('--warn', '#b26a00'),
      m200s: v('--media-200s', '#6a4ce2'), m200d: v('--ink-3', '#5d6983'), fuente: v('--font', 'system-ui, sans-serif'),
      inv: [1, 2, 3, 4, 5].map((k) => v('--inv-' + k, ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'][k - 1])),
    };
  }
  function rgba(color, a) {
    let m = /^#([0-9a-f]{6})$/i.exec(color);
    if (m) { const n = parseInt(m[1], 16); return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color);
    if (m) return 'rgba(' + parseInt(m[1] + m[1], 16) + ',' + parseInt(m[2] + m[2], 16) + ',' + parseInt(m[3] + m[3], 16) + ',' + a + ')';
    m = /rgba?\(([^)]+)\)/.exec(color);
    if (m) { const p = m[1].split(','); return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + a + ')'; }
    return color;
  }

  /* ---------- Escalas ---------- */
  function ticksLog(min, max) {
    const out = [];
    const k0 = Math.floor(Math.log10(min));
    const k1 = Math.ceil(Math.log10(max));
    const decadas = k1 - k0;
    const pasos = decadas > 6 ? [1] : decadas > 3 ? [1, 3] : decadas > 1 ? [1, 2, 5] : [1, 1.5, 2, 3, 5, 7];
    for (let k = k0; k <= k1; k++) for (const p of pasos) { const v = p * Math.pow(10, k); if (v >= min && v <= max) out.push(v); }
    if (out.length < 3) return ticksLin(min, max, 4);
    return out;
  }
  function ticksLin(min, max, n) {
    const span = max - min;
    if (!(span > 0)) return [min];
    const raw = span / (n || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / mag;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
  }
  /* Marcas de tiempo bien alineadas para el eje X. */
  const PASOS_T = [
    ['h', 1], ['h', 2], ['h', 3], ['h', 6], ['h', 12], ['d', 1], ['d', 2], ['d', 7], ['d', 14],
    ['M', 1], ['M', 2], ['M', 3], ['M', 6], ['y', 1], ['y', 2], ['y', 5],
  ];
  function ticksTiempo(t0, t1, maxN) {
    const span = t1 - t0;
    const dur = { h: HORA, d: DIA, M: 30.44 * DIA, y: 365.25 * DIA };
    let p = PASOS_T[PASOS_T.length - 1];
    for (const q of PASOS_T) if (span / (dur[q[0]] * q[1]) <= maxN) { p = q; break; }
    const out = [];
    const [u, n] = p;
    const d = new Date(t0);
    let t;
    if (u === 'h') t = Math.ceil(t0 / (n * HORA)) * n * HORA;
    else if (u === 'd') {
      t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      if (n === 7 || n === 14) t += ((8 - new Date(t).getUTCDay()) % 7) * DIA; // lunes
      if (t < t0) t += n === 7 || n === 14 ? 7 * DIA : DIA;
    } else if (u === 'M') {
      let m = d.getUTCMonth();
      m = Math.ceil(m / n) * n;
      t = Date.UTC(d.getUTCFullYear(), m, 1);
      if (t < t0) t = Date.UTC(d.getUTCFullYear(), m + n, 1);
    } else {
      let y = d.getUTCFullYear();
      y = Math.ceil(y / n) * n;
      t = Date.UTC(y, 0, 1);
      if (t < t0) t = Date.UTC(y + n, 0, 1);
    }
    for (let k = 0; k < 400 && t <= t1; k++) {
      const x = new Date(t);
      let lab;
      let mayor = false;
      if (u === 'y') { lab = String(x.getUTCFullYear()); mayor = true; } else if (u === 'M') {
        mayor = x.getUTCMonth() === 0;
        lab = mayor ? String(x.getUTCFullYear()) : MES3[x.getUTCMonth()];
      } else if (u === 'd') {
        mayor = x.getUTCDate() === 1 && n < 7;
        lab = x.getUTCDate() + ' ' + MES3[x.getUTCMonth()];
      } else {
        mayor = x.getUTCHours() === 0;
        lab = mayor ? x.getUTCDate() + ' ' + MES3[x.getUTCMonth()] : String(x.getUTCHours()).padStart(2, '0') + ':00';
      }
      out.push({ t, lab, mayor });
      if (u === 'h') t += n * HORA;
      else if (u === 'd') t += n * DIA;
      else if (u === 'M') t = Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, 1);
      else t = Date.UTC(x.getUTCFullYear() + n, 0, 1);
    }
    return out;
  }

  function preparar(canvas) {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const r = canvas.getBoundingClientRect();
    const W = Math.max(50, Math.round(r.width));
    const H = Math.max(50, Math.round(r.height));
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    return { ctx, W, H };
  }

  /* ================== Gráfico de velas ================== */
  function velas(canvas, opts) {
    const o = opts || {};
    let D = null; // lo último dibujado
    let G = null; // geometría
    let hover = -1;
    let fijo = -1;
    let arrastre = null;
    const fmtPrecio = o.fmtPrecio || ((v) => '$' + v.toFixed(2));

    function xDeI(i) { return G.x0 + (i + 0.5) * G.slot; }
    function iDeX(x) { return Math.max(0, Math.min(D.velas.length - 1, Math.floor((x - G.x0) / G.slot))); }
    /* Posición x de un instante. Con velas de un día o más, un día cae en su centro (la compra es al cierre del día). */
    function xDeT(t) {
      const v = D.velas;
      if (!v.length) return null;
      const tt = G.diaria ? t + DIA / 2 : t;
      if (tt < v[0].t) return null;
      let lo = 0;
      let hi = v.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (v[m].t <= tt) lo = m; else hi = m - 1; }
      const dur = lo + 1 < v.length ? v[lo + 1].t - v[lo].t : lo > 0 ? v[lo].t - v[lo - 1].t : DIA;
      if (lo === v.length - 1 && tt > v[lo].t + dur) return null;
      return G.x0 + (lo + Math.min(1, Math.max(0, (tt - v[lo].t) / Math.max(1, dur)))) * G.slot;
    }
    function yDeP(p) {
      if (G.log) return G.yP0 + ((G.lmax - Math.log(p)) / (G.lmax - G.lmin)) * G.hP;
      return G.yP0 + ((G.pmax - p) / (G.pmax - G.pmin)) * G.hP;
    }

    function dibujar(d) {
      if (d) D = d;
      if (!D || !D.velas || !D.velas.length) { const { ctx, W, H } = preparar(canvas); ctx.fillStyle = leerColores(canvas).tinta3; ctx.font = '13px system-ui'; ctx.fillText('Sin datos para este periodo', 16, H / 2); return; }
      const C = leerColores(canvas);
      const { ctx, W, H } = preparar(canvas);
      const v = D.velas;
      const n = v.length;
      const conPresion = D.presion !== false && v.some((x) => x.tb != null);
      const ejeD = W < 520 ? 54 : 66;
      const x0 = 6;
      const plotW = W - x0 - ejeD;
      const yP0 = 18;
      const ejeX = 22;
      const hVol = Math.round(H * (W < 520 ? 0.12 : 0.13));
      const hPres = conPresion ? Math.round(H * 0.1) : 0;
      const sep = 8;
      const hP = H - yP0 - ejeX - hVol - sep - (conPresion ? hPres + sep : 0);
      const slot = plotW / n;
      // Rango de precios (incluye medias y costo de la simulación si están a la vista)
      let pmin = Infinity;
      let pmax = -Infinity;
      for (const x of v) { if (x.l < pmin) pmin = x.l; if (x.h > pmax) pmax = x.h; }
      for (const m of D.medias || []) for (const y of m.valores) if (isNum(y)) { if (y < pmin) pmin = Math.max(y, pmin * 0.55); if (y > pmax) pmax = Math.min(y, pmax * 1.8); }
      const log = D.escala === 'log' || (D.escala !== 'lin' && pmax / pmin > 4);
      let lmin;
      let lmax;
      if (log) { lmin = Math.log(pmin); lmax = Math.log(pmax); const pad = (lmax - lmin) * 0.07 || 0.05; lmin -= pad; lmax += pad; } else { const pad = (pmax - pmin) * 0.07 || pmax * 0.02; pmin -= pad; pmax += pad; if (pmin < 0) pmin = 0; }
      G = { W, H, x0, plotW, ejeD, yP0, hP, slot, log, lmin, lmax, pmin, pmax, yV0: yP0 + hP + sep, hVol, yR0: yP0 + hP + sep + hVol + sep, hPres, conPresion, ejeX, diaria: n < 2 || v[1].t - v[0].t >= DIA - 1 };
      G.anchoDia = G.diaria ? (slot * DIA) / Math.max(DIA, n > 1 ? v[1].t - v[0].t : DIA) : 0;
      const tipo = D.tipo === 'linea' || (D.tipo !== 'velas' && slot < 2.2) ? 'linea' : 'velas';
      G.tipo = tipo;
      ctx.font = '11px ' + C.fuente;
      ctx.textBaseline = 'middle';

      // Fondo resaltado (tramo elegido en una tabla)
      if (D.resaltado) {
        const R = D.resaltado;
        const porIndice = R.i0 != null;
        const xa = porIndice ? x0 + R.i0 * slot + slot / 2 : xDeT(R.a);
        const xb = porIndice ? x0 + R.i1 * slot + slot / 2 : xDeT(R.b);
        if (xa != null || xb != null) {
          const medio = porIndice ? slot / 2 : G.anchoDia / 2;
          const a = xa == null ? x0 : xa - medio;
          const bb = xb == null ? x0 + plotW : xb + medio;
          ctx.fillStyle = rgba(C.acento, 0.1);
          ctx.fillRect(a, yP0, Math.max(2, bb - a), hP);
        }
      }

      // Cuadrícula y eje de precios
      const pt = log ? ticksLog(Math.exp(lmin), Math.exp(lmax)) : ticksLin(pmin, pmax, Math.max(3, Math.round(hP / 60)));
      ctx.strokeStyle = C.linea;
      ctx.lineWidth = 1;
      ctx.fillStyle = C.tinta2;
      ctx.textAlign = 'left';
      let ultY = -99;
      for (const p of pt) {
        const y = Math.round(yDeP(p)) + 0.5;
        if (y < yP0 || y > yP0 + hP) continue;
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + plotW, y); ctx.stroke();
        if (Math.abs(y - ultY) >= 14) { ctx.fillText(o.fmtEje ? o.fmtEje(p) : String(p), x0 + plotW + 6, y); ultY = y; }
      }
      // Eje de tiempo
      const tt = ticksTiempo(v[0].t, v[n - 1].t, Math.max(2, Math.floor(plotW / 78)));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let ultX = -99;
      for (const k of tt) {
        const x = xDeT(k.t);
        if (x == null || x < x0 + 4 || x > x0 + plotW - 4) continue;
        ctx.strokeStyle = k.mayor ? C.linea2 : C.linea;
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yP0); ctx.lineTo(Math.round(x) + 0.5, yP0 + hP); ctx.stroke();
        if (x - ultX > 40) {
          ctx.fillStyle = k.mayor ? C.tinta : C.tinta2;
          ctx.fillText(k.lab, x, H - ejeX + 5);
          ultX = x;
        }
      }
      ctx.textBaseline = 'middle';

      // Halvings: línea de referencia gris punteada con su nombre (sin color propio: los colores ya tienen significado)
      for (const h of D.halvings || []) {
        const x = xDeT(h.ts);
        if (x == null) continue;
        ctx.strokeStyle = rgba(C.tinta2, 0.75);
        ctx.lineWidth = 1.25;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yP0); ctx.lineTo(Math.round(x) + 0.5, yP0 + hP); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = C.tinta2;
        ctx.textAlign = 'left';
        ctx.font = '600 10.5px ' + C.fuente;
        ctx.fillText('Halving', Math.min(x + 4, x0 + plotW - 46), yP0 + 7);
        ctx.font = '11px ' + C.fuente;
      }

      // Medias móviles
      for (const m of D.medias || []) {
        ctx.strokeStyle = m.color === 'm200s' ? C.m200s : m.color === 'm200d' ? C.m200d : m.color;
        ctx.setLineDash(m.color === 'm200d' ? [6, 4] : []);
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        let on = false;
        for (let i = 0; i < n; i++) {
          const y = m.valores[i];
          if (!isNum(y)) { on = false; continue; }
          const X = xDeI(i);
          const Y = yDeP(y);
          if (!on) { ctx.moveTo(X, Y); on = true; } else ctx.lineTo(X, Y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Velas o línea
      if (tipo === 'linea') {
        ctx.strokeStyle = C.tinta;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < n; i++) { const X = xDeI(i); const Y = yDeP(v[i].c); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
        ctx.stroke();
        ctx.lineTo(xDeI(n - 1), yP0 + hP);
        ctx.lineTo(xDeI(0), yP0 + hP);
        ctx.closePath();
        ctx.fillStyle = rgba(C.tinta, 0.05);
        ctx.fill();
      } else {
        const bw = Math.max(1, Math.min(16, Math.floor(slot * 0.72)));
        for (let i = 0; i < n; i++) {
          const x = v[i];
          const X = Math.round(xDeI(i));
          const up = x.c >= x.o;
          const col = up ? C.sube : C.baja;
          ctx.strokeStyle = col;
          ctx.fillStyle = col;
          ctx.lineWidth = 1;
          const yh = yDeP(x.h);
          const yl = yDeP(x.l);
          ctx.beginPath(); ctx.moveTo(X + 0.5, yh); ctx.lineTo(X + 0.5, yl); ctx.stroke();
          const yo = yDeP(x.o);
          const yc = yDeP(x.c);
          const top = Math.min(yo, yc);
          const hgt = Math.max(1, Math.abs(yc - yo));
          if (x.aprox || x.vivo) {
            ctx.globalAlpha = x.vivo ? 0.55 : 0.8;
          }
          ctx.fillRect(X - Math.floor(bw / 2), top, bw, hgt);
          ctx.globalAlpha = 1;
        }
      }

      // Tramos (zigzag) con el número de las mayores subidas y caídas
      if (D.tramos && D.tramos.length) {
        ctx.strokeStyle = rgba(C.tinta, 0.55);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        let first = true;
        for (const tr of D.tramos) {
          const xa = xDeT(tr.desde.t);
          const xb = xDeT(tr.hasta.t);
          if (xa == null || xb == null) continue;
          if (first) { ctx.moveTo(xa, yDeP(tr.desde.v)); first = false; }
          ctx.lineTo(xb, yDeP(tr.hasta.v));
        }
        ctx.stroke();
        ctx.font = '600 10.5px ' + C.fuente;
        for (const tr of D.tramos) {
          if (!tr.rotulo) continue;
          const xb = xDeT(tr.hasta.t);
          if (xb == null) continue;
          const yb = yDeP(tr.hasta.v) + (tr.tipo === 'subida' ? -11 : 11);
          etiqueta(ctx, tr.rotulo, xb, yb, tr.tipo === 'subida' ? C.sube : C.baja, C);
        }
        ctx.font = '11px ' + C.fuente;
      }

      // Mayores subidas ▲ y caídas ▼ por vela (las 3 primeras de cada lado)
      if (D.marcas) {
        ctx.textAlign = 'center';
        for (const m of D.marcas.subidas || []) {
          if (m.i == null || m.i >= n) continue;
          const X = xDeI(m.i);
          const Y = Math.max(yP0 + 6, yDeP(v[m.i].h) - 9);
          tri(ctx, X, Y, 5, true, C.sube, C.sup);
        }
        for (const m of D.marcas.caidas || []) {
          if (m.i == null || m.i >= n) continue;
          const X = xDeI(m.i);
          const Y = Math.min(yP0 + hP - 6, yDeP(v[m.i].l) + 9);
          tri(ctx, X, Y, 5, false, C.baja, C.sup);
        }
      }

      // Máximo y mínimo del periodo
      if (D.maxmin) {
        ctx.font = '600 11px ' + C.fuente;
        const { max, min } = D.maxmin;
        if (max) { const X = xDeT(max.t); if (X != null) etiquetaLado(ctx, 'Máx. ' + fmtPrecio(max.v), X, yDeP(max.v) - 2, x0, x0 + plotW, -1, C); }
        if (min) { const X = xDeT(min.t); if (X != null) etiquetaLado(ctx, 'Mín. ' + fmtPrecio(min.v), X, yDeP(min.v) + 2, x0, x0 + plotW, 1, C); }
        ctx.font = '11px ' + C.fuente;
      }

      // Inversionistas: un punto con su número el día que entró y un cuadrado el día de revisión
      G.invs = [];
      for (const q of D.inversionistas || []) {
        const col = C.inv[(q.n - 1) % C.inv.length];
        if (q.hasta) {
          const xb = xDeT(q.hasta.t);
          if (xb != null) {
            const yb = yDeP(q.hasta.precio);
            ctx.fillStyle = C.sup;
            ctx.fillRect(xb - 6, yb - 6, 12, 12);
            ctx.fillStyle = col;
            ctx.fillRect(xb - 4, yb - 4, 8, 8);
            G.invs.push({ x: xb, y: yb, q, salida: true });
          }
        }
        const xa = xDeT(q.entrada.t);
        if (xa == null) continue;
        const ya = yDeP(q.entrada.precio);
        punto(ctx, xa, ya, 6, col, C.sup);
        ctx.font = '700 11px ' + C.fuente;
        etiqueta(ctx, String(q.n), xa, ya - 18 < yP0 + 8 ? ya + 18 : ya - 18, col, C);
        ctx.font = '11px ' + C.fuente;
        G.invs.push({ x: xa, y: ya, q });
      }

      // Hechos históricos: puntos al pie del gráfico de precio
      G.evs = [];
      for (const e of D.eventos || []) {
        const X = xDeT(e.ts);
        if (X == null) continue;
        const Y = yP0 + hP - 6;
        const col = e.tipo === 'crisis' ? C.baja : e.tipo === 'adopcion' ? C.sube : C.tinta2;
        punto(ctx, X, Y, 3.5, col, C.sup);
        G.evs.push({ x: X, y: Y, e });
      }

      // Volumen
      let vmax = 0;
      for (const x of v) if (x.v > vmax) vmax = x.v;
      ctx.fillStyle = C.tinta2;
      ctx.textAlign = 'left';
      ctx.fillText('Volumen', x0 + 2, G.yV0 + 6);
      if (vmax > 0) {
        const bw = Math.max(1, Math.min(16, Math.floor(slot * 0.72)));
        for (let i = 0; i < n; i++) {
          const x = v[i];
          if (!(x.v > 0)) continue;
          const h = Math.max(1, (x.v / vmax) * (hVol - 12));
          ctx.fillStyle = rgba(x.c >= x.o ? C.sube : C.baja, 0.45);
          ctx.fillRect(Math.round(xDeI(i)) - Math.floor(bw / 2), G.yV0 + hVol - h, bw, h);
        }
      }
      // Presión compradora: cuánto del volumen fueron compras agresivas (arriba de la raya: dominaron los compradores)
      if (conPresion) {
        const yMid = G.yR0 + hPres / 2;
        let amax = 0.04;
        for (const x of v) if (x.tb != null && x.v > 0) amax = Math.max(amax, Math.abs(x.tb / x.v - 0.5));
        ctx.strokeStyle = C.linea2;
        ctx.beginPath(); ctx.moveTo(x0, Math.round(yMid) + 0.5); ctx.lineTo(x0 + plotW, Math.round(yMid) + 0.5); ctx.stroke();
        ctx.fillStyle = C.tinta2;
        ctx.fillText('Compradores ▲ · Vendedores ▼', x0 + 2, G.yR0 + 6);
        const bw = Math.max(1, Math.min(16, Math.floor(slot * 0.72)));
        for (let i = 0; i < n; i++) {
          const x = v[i];
          if (x.tb == null || !(x.v > 0)) continue;
          const d = x.tb / x.v - 0.5;
          const h = (Math.abs(d) / amax) * (hPres / 2 - 2);
          ctx.fillStyle = rgba(d >= 0 ? C.sube : C.baja, 0.7);
          ctx.fillRect(Math.round(xDeI(i)) - Math.floor(bw / 2), d >= 0 ? yMid - h : yMid, bw, Math.max(1, h));
        }
      }

      // Selección con el mouse
      if (arrastre && Math.abs(arrastre.x1 - arrastre.x0) > 3) {
        const a = Math.min(arrastre.x0, arrastre.x1);
        ctx.fillStyle = rgba(C.acento, 0.14);
        ctx.fillRect(a, yP0, Math.abs(arrastre.x1 - arrastre.x0), H - yP0 - ejeX);
      }

      // Cruz en la vela señalada
      const ih = fijo >= 0 ? fijo : hover;
      if (ih >= 0 && ih < n) {
        const X = Math.round(xDeI(ih)) + 0.5;
        ctx.strokeStyle = rgba(C.tinta, 0.35);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(X, yP0); ctx.lineTo(X, H - ejeX); ctx.stroke();
        const Y = Math.round(yDeP(v[ih].c)) + 0.5;
        ctx.beginPath(); ctx.moveTo(x0, Y); ctx.lineTo(x0 + plotW, Y); ctx.stroke();
        ctx.fillStyle = C.tinta;
        ctx.fillRect(x0 + plotW + 1, Y - 9, ejeD - 2, 18);
        ctx.fillStyle = C.sup;
        ctx.textAlign = 'left';
        ctx.fillText(o.fmtEje ? o.fmtEje(v[ih].c) : String(v[ih].c), x0 + plotW + 6, Y);
      }
    }

    function tri(ctx, x, y, r, arriba, col, ring) {
      ctx.beginPath();
      if (arriba) { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); } else { ctx.moveTo(x, y + r); ctx.lineTo(x + r, y - r * 0.8); ctx.lineTo(x - r, y - r * 0.8); }
      ctx.closePath();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ring;
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fill();
    }
    function punto(ctx, x, y, r, col, ring) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = ring;
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fill();
    }
    function etiqueta(ctx, txt, x, y, col, C) {
      const w = ctx.measureText(txt).width + 10;
      ctx.fillStyle = rgba(C.sup, 0.92);
      ctx.fillRect(x - w / 2, y - 8, w, 16);
      ctx.fillStyle = C.tinta;
      ctx.textAlign = 'center';
      ctx.fillText(txt, x, y);
      ctx.fillStyle = col;
      ctx.fillRect(x - w / 2, y - 8, 3, 16);
    }
    function etiquetaLado(ctx, txt, x, y, xmin, xmax, dir, C) {
      const w = ctx.measureText(txt).width + 8;
      let xa = x + 6;
      if (xa + w > xmax) xa = x - 6 - w;
      if (xa < xmin) xa = xmin;
      const ya = dir < 0 ? Math.max(G.yP0 + 2, y - 16) : Math.min(G.yP0 + G.hP - 18, y);
      ctx.fillStyle = rgba(C.sup, 0.92);
      ctx.fillRect(xa, ya, w, 16);
      ctx.fillStyle = C.tinta;
      ctx.textAlign = 'left';
      ctx.fillText(txt, xa + 4, ya + 8);
    }

    // ---------- Interacción ----------
    function posicion(ev) { const r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
    function eventoEn(p) {
      if (!G || !G.evs) return null;
      let best = null;
      for (const q of G.evs) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= 12 && (!best || d < best.d)) best = { d, q }; }
      return best ? best.q : null;
    }
    function invEn(p) {
      if (!G || !G.invs) return null;
      let best = null;
      for (const q of G.invs) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= 12 && (!best || d < best.d)) best = { d, q }; }
      return best ? best.q : null;
    }
    function avisar(i, p) {
      if (!D || i < 0) { if (o.onPunto) o.onPunto(null); return; }
      const ev = p ? eventoEn(p) : null;
      const iv = p ? invEn(p) : null;
      if (o.onPunto) o.onPunto({ i, vela: D.velas[i], prev: i ? D.velas[i - 1] : null, x: xDeI(i), y: p ? p.y : yDeP(D.velas[i].c), evento: ev ? ev.e : null, inversionista: iv ? iv.q : null, salida: iv ? !!iv.salida : false, fijo: fijo === i, W: G.W, H: G.H });
    }
    canvas.addEventListener('pointermove', (ev) => {
      if (!D || !G) return;
      const p = posicion(ev);
      if (arrastre) { arrastre.x1 = Math.max(G.x0, Math.min(G.x0 + G.plotW, p.x)); dibujar(); return; }
      if (fijo >= 0) return;
      const i = p.x >= G.x0 && p.x <= G.x0 + G.plotW ? iDeX(p.x) : -1;
      if (i !== hover) { hover = i; dibujar(); }
      avisar(i, p);
    });
    canvas.addEventListener('pointerleave', () => { if (fijo < 0 && !arrastre) { hover = -1; dibujar(); avisar(-1); } });
    canvas.addEventListener('pointerdown', (ev) => {
      if (!D || !G) return;
      const p = posicion(ev);
      if (ev.pointerType === 'mouse' && ev.button === 0 && p.x >= G.x0 && p.x <= G.x0 + G.plotW) {
        arrastre = { x0: p.x, x1: p.x, id: ev.pointerId };
        try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ }
      }
    });
    canvas.addEventListener('pointerup', (ev) => {
      if (!D || !G) return;
      const p = posicion(ev);
      if (arrastre && Math.abs(arrastre.x1 - arrastre.x0) > 10) {
        const a = iDeX(Math.min(arrastre.x0, arrastre.x1));
        const b = iDeX(Math.max(arrastre.x0, arrastre.x1));
        arrastre = null;
        dibujar();
        if (b > a && o.onSeleccion) o.onSeleccion(D.velas[a], D.velas[b]);
        return;
      }
      arrastre = null;
      if (p.x < G.x0 || p.x > G.x0 + G.plotW) return;
      const i = iDeX(p.x);
      fijo = fijo === i ? -1 : i;
      hover = i;
      dibujar();
      avisar(i, p);
      if (o.onFijar) o.onFijar(fijo >= 0 ? { i, vela: D.velas[i] } : null);
    });
    canvas.addEventListener('pointercancel', () => { arrastre = null; dibujar(); });
    canvas.addEventListener('keydown', (ev) => {
      if (!D) return;
      const n = D.velas.length;
      let i = fijo >= 0 ? fijo : hover >= 0 ? hover : n - 1;
      if (ev.key === 'ArrowLeft') i = Math.max(0, i - 1);
      else if (ev.key === 'ArrowRight') i = Math.min(n - 1, i + 1);
      else if (ev.key === 'Home') i = 0;
      else if (ev.key === 'End') i = n - 1;
      else if (ev.key === 'Escape') { fijo = -1; hover = -1; dibujar(); avisar(-1); if (o.onFijar) o.onFijar(null); return; } else return;
      ev.preventDefault();
      fijo = i;
      hover = i;
      dibujar();
      avisar(i);
      if (o.onFijar) o.onFijar({ i, vela: D.velas[i] });
    });

    return {
      dibujar,
      soltar() { fijo = -1; hover = -1; if (D) dibujar(); avisar(-1); },
      fijar(i) { fijo = i; hover = i; dibujar(); avisar(i); },
      geometria: () => G,
    };
  }

  /* ================== Cómo se movió la inversión de cada inversionista ================== */
  /* D: { series: [{ n, nombre, puntos: [{ t, m (valor ÷ invertido), valor, pct, tras }], gris, punteada, rotulo }] }
     Un solo eje: ganancia o pérdida desde la entrada, en escala logarítmica del múltiplo, para que +100 % y −50 %
     queden a la misma distancia del 0 %. Línea sólida hasta la fecha de revisión; punteada después («si mantenía»).
     Una serie con gris: true va en gris (una referencia, como el depósito), sin punto de entrada; punteada: true la
     dibuja punteada entera; rotulo reemplaza al número en el rótulo del final de la línea. */
  const colorSerie = (s, C) => (s.gris ? C.tinta2 : C.inv[(s.n - 1) % C.inv.length]);
  function ticksMult(min, max) {
    const dec = Math.log10(max / min);
    let c;
    if (dec > 3) { c = []; for (let k = -4; k <= 8; k++) c.push(Math.pow(10, k)); } else if (dec > 1.6) c = [0.01, 0.03, 0.1, 0.3, 0.5, 1, 2, 3, 5, 10, 30, 100, 300, 1000];
    else if (dec > 0.7) c = [0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30];
    else c = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.5, 1.75, 2, 2.5, 3, 4, 5];
    const out = c.filter((m) => m >= min && m <= max);
    if (min <= 1 && max >= 1 && out.indexOf(1) < 0) out.push(1);
    return out.sort((p, q) => p - q);
  }
  function inversionistas(canvas, opts) {
    const o = opts || {};
    let D = null;
    let G = null;
    let hoverT = null;
    const etiquetaPct = o.fmtMult || ((m) => (m >= 10 ? '×' + Math.round(m) : (m >= 1 ? '+' : '') + Math.round((m - 1) * 100) + '%'));

    function puntoEn(s, t) {
      const p = s.puntos;
      if (t < p[0].t || t > p[p.length - 1].t) return null;
      let lo = 0;
      let hi = p.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (p[m].t < t) lo = m + 1; else hi = m; }
      if (lo > 0 && Math.abs(p[lo - 1].t - t) < Math.abs(p[lo].t - t)) lo--;
      return p[lo];
    }

    function dibujar(d) {
      if (d) D = d;
      const C = leerColores(canvas);
      const { ctx, W, H } = preparar(canvas);
      const ss = D && D.series ? D.series.filter((s) => s.puntos && s.puntos.length > 1) : [];
      ctx.font = '11px ' + C.fuente;
      ctx.textBaseline = 'middle';
      if (!ss.length) { ctx.fillStyle = C.tinta3; ctx.font = '13px ' + C.fuente; ctx.fillText(o.vacio || 'Agrega un inversionista para ver cómo se movió su inversión', 16, H / 2); G = null; return; }
      const ejeD = W < 520 ? 50 : 58;
      const etiq = ss.length <= 4 && W >= 560 ? 104 : 0;
      const x0 = 6;
      const plotW = W - x0 - ejeD - etiq;
      const y0 = 14;
      const ejeX = 22;
      const h = H - y0 - ejeX;
      let t0 = Infinity;
      let t1 = -Infinity;
      let mmin = 1;
      let mmax = 1;
      for (const s of ss) for (const p of s.puntos) { if (p.t < t0) t0 = p.t; if (p.t > t1) t1 = p.t; if (p.m < mmin) mmin = p.m; if (p.m > mmax) mmax = p.m; }
      mmin = Math.max(mmin, 1e-4);
      let a = Math.log(mmin);
      let bb = Math.log(mmax);
      const pad = (bb - a) * 0.08 || 0.05;
      a -= pad;
      bb += pad;
      const X = (t) => x0 + ((t - t0) / Math.max(1, t1 - t0)) * plotW;
      const Y = (m) => y0 + ((bb - Math.log(Math.max(m, 1e-6))) / (bb - a)) * h;
      G = { x0, plotW, y0, h, X, Y, W, H, t0, t1, ss };
      // Cuadrícula y eje
      ctx.lineWidth = 1;
      ctx.textAlign = 'left';
      let uy = -99;
      for (const m of ticksMult(Math.exp(a), Math.exp(bb))) {
        const y = Math.round(Y(m)) + 0.5;
        if (y < y0 || y > y0 + h) continue;
        ctx.strokeStyle = m === 1 ? C.tinta3 : C.linea;
        ctx.lineWidth = m === 1 ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + plotW, y); ctx.stroke();
        if (Math.abs(y - uy) >= 14) { ctx.fillStyle = m === 1 ? C.tinta : C.tinta2; ctx.fillText(etiquetaPct(m), x0 + plotW + 6, y); uy = y; }
      }
      ctx.lineWidth = 1;
      const tt = ticksTiempo(t0, t1, Math.max(2, Math.floor(plotW / 80)));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let ux = -99;
      for (const k of tt) {
        const x = X(k.t);
        if (x < x0 + 4 || x > x0 + plotW - 4 || x - ux < 40) continue;
        ctx.fillStyle = k.mayor ? C.tinta : C.tinta2;
        ctx.fillText(k.lab, x, H - ejeX + 5);
        ux = x;
      }
      ctx.textBaseline = 'middle';
      // Líneas
      const fines = [];
      for (const s of ss) {
        const col = colorSerie(s, C);
        const p = s.puntos;
        let k = p.findIndex((q) => q.tras);
        if (k < 0) k = p.length;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        if (s.punteada) ctx.setLineDash([6, 4]);
        ctx.beginPath();
        for (let i = 0; i < k; i++) { const x = X(p[i].t); const y = Y(p[i].m); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
        ctx.setLineDash([]);
        if (k < p.length) {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = rgba(col, 0.75);
          ctx.beginPath();
          for (let i = Math.max(0, k - 1); i < p.length; i++) { const x = X(p[i].t); const y = Y(p[i].m); if (i === Math.max(0, k - 1)) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
          ctx.stroke();
          ctx.setLineDash([]);
          const fx = X(p[k - 1].t);
          const fy = Y(p[k - 1].m);
          ctx.fillStyle = C.sup;
          ctx.fillRect(fx - 6, fy - 6, 12, 12);
          ctx.fillStyle = col;
          ctx.fillRect(fx - 4, fy - 4, 8, 8);
        }
        if (!s.gris) {
          const e = p[0];
          ctx.beginPath(); ctx.arc(X(e.t), Y(e.m), 5, 0, Math.PI * 2);
          ctx.lineWidth = 2; ctx.strokeStyle = C.sup; ctx.stroke();
          ctx.fillStyle = col; ctx.fill();
        }
        const u = p[p.length - 1];
        fines.push({ n: s.n, col, y: Y(u.m), txt: (s.rotulo != null ? s.rotulo : s.n) + ' · ' + (o.fmtPct ? o.fmtPct(u.pct) : Math.round(u.pct * 100) + '%') });
      }
      // Rótulos al final de cada línea (hasta 4 inversionistas): número y resultado, en tinta de texto
      if (etiq) {
        fines.sort((p, q) => p.y - q.y);
        for (let i = 1; i < fines.length; i++) if (fines[i].y - fines[i - 1].y < 17) fines[i].y = fines[i - 1].y + 17;
        const sobra = fines.length ? fines[fines.length - 1].y - (y0 + h - 8) : 0;
        if (sobra > 0) for (const f of fines) f.y -= sobra;
        ctx.font = '600 11px ' + C.fuente;
        ctx.textAlign = 'left';
        const xl = x0 + plotW + ejeD + 4;
        for (const f of fines) {
          ctx.fillStyle = f.col;
          ctx.fillRect(xl, f.y - 6, 4, 12);
          ctx.fillStyle = C.tinta;
          ctx.fillText(f.txt, xl + 9, f.y);
        }
        ctx.font = '11px ' + C.fuente;
      }
      // Cruz
      if (hoverT != null) {
        const x = Math.round(X(hoverT)) + 0.5;
        ctx.strokeStyle = rgba(C.tinta, 0.35);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + h); ctx.stroke();
        for (const s of ss) {
          const p = puntoEn(s, hoverT);
          if (!p) continue;
          ctx.beginPath(); ctx.arc(X(p.t), Y(p.m), 4.5, 0, Math.PI * 2);
          ctx.lineWidth = 2; ctx.strokeStyle = C.sup; ctx.stroke();
          ctx.fillStyle = colorSerie(s, C); ctx.fill();
        }
      }
    }
    function mover(ev) {
      if (!D || !G) return;
      const r = canvas.getBoundingClientRect();
      const x = ev.clientX - r.left;
      if (x < G.x0 || x > G.x0 + G.plotW) { if (hoverT != null) { hoverT = null; dibujar(); } if (o.onPunto) o.onPunto(null); return; }
      hoverT = G.t0 + ((x - G.x0) / G.plotW) * (G.t1 - G.t0);
      dibujar();
      if (o.onPunto) {
        const valores = [];
        for (const s of G.ss) { const p = puntoEn(s, hoverT); if (p) valores.push({ n: s.n, nombre: s.nombre, gris: !!s.gris, p }); }
        o.onPunto({ t: hoverT, x: G.X(hoverT), valores, W: G.W, H: G.H });
      }
    }
    canvas.addEventListener('pointermove', mover);
    canvas.addEventListener('pointerdown', mover);
    canvas.addEventListener('pointerleave', () => { hoverT = null; dibujar(); if (o.onPunto) o.onPunto(null); });
    return { dibujar };
  }

  /* Barras horizontales: la rentabilidad anual compuesta de cada inversionista frente a una tasa de referencia (el
     depósito). D: { filas: [{ n, r (fracción; null = no se anualiza), aviso (true = menos de un año), nota }], ref
     (fracción), refTxt }. Escala normal: el largo de cada barra es proporcional a su porcentaje. La escala la fijan los
     que llevan más de un año; una tasa de menos de un año (una proyección) puede estirarla como mucho al doble y, si
     se pasa, su barra se corta con una marca. Al pasar el mouse o tocar una fila: onPunto({ i, fila, x, y, W, H }). */
  function barraRedonda(ctx, x, y, w, h, derecha) {
    const r = Math.min(4, w / 2, h / 2);
    ctx.beginPath();
    if (derecha) {
      ctx.moveTo(x, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x, y + h);
    } else {
      ctx.moveTo(x + w, y); ctx.lineTo(x + r, y); ctx.arcTo(x, y, x, y + r, r);
      ctx.lineTo(x, y + h - r); ctx.arcTo(x, y + h, x + r, y + h, r); ctx.lineTo(x + w, y + h);
    }
    ctx.closePath();
    ctx.fill();
  }
  function barras(canvas, opts) {
    const o = opts || {};
    let D = null;
    let G = null;
    let hover = -1;
    const fmt = o.fmtPct || ((x) => (x >= 0 ? '+' : '') + Math.round(x * 100) + '%');
    const fmtEje = o.fmtEje || fmt;
    const FILA = 38;
    const ARRIBA = 26;
    const ABAJO = 26;

    function dibujar(d) {
      if (d) D = d;
      const C = leerColores(canvas);
      const { ctx, W, H } = preparar(canvas);
      const fs = D && D.filas ? D.filas : [];
      ctx.textBaseline = 'middle';
      if (!fs.length) { ctx.fillStyle = C.tinta3; ctx.font = '13px ' + C.fuente; ctx.fillText(o.vacio || 'Sin inversionistas', 16, H / 2); G = null; return; }
      const corto = W < 460;
      const x0 = corto ? 60 : 122;
      const plotW = Math.max(80, W - x0 - 8);
      const ref = isNum(D.ref) ? D.ref : 0;
      const valida = (f) => isNum(f.r) && f.r > -1;
      const todos = fs.filter(valida).map((f) => f.r);
      const firmes = fs.filter((f) => valida(f) && !f.aviso).map((f) => f.r);
      let lo = Math.min(0, ref, ...todos);
      let hi = Math.max(0, ref, ...(firmes.length ? firmes : todos));
      const tope = Math.max(0, ref, ...todos);
      if (tope > hi) hi = Math.min(tope, hi + Math.max(hi - lo, 0.1));
      if (hi - lo < 0.06) { hi += 0.03; lo = Math.max(-1, lo - 0.03); }
      // Lugar para escribir el valor afuera de cada barra
      const padIzq = todos.some((v) => v < 0) ? 66 : 10;
      const padDer = 66;
      const k = (plotW - padIzq - padDer) / (hi - lo);
      const X = (v) => x0 + padIzq + (v - lo) * k;
      const yFila = (i) => ARRIBA + i * FILA + FILA / 2;
      const yFin = ARRIBA + fs.length * FILA;
      G = { W, H, yFila, n: fs.length };
      // Fila bajo el mouse
      if (hover >= 0 && hover < fs.length) { ctx.fillStyle = C.sup2; ctx.fillRect(0, ARRIBA + hover * FILA, W, FILA); }
      // Cuadrícula y eje de abajo (en %)
      ctx.font = '11px ' + C.fuente;
      ctx.textAlign = 'center';
      let ux = -99;
      for (const v of ticksLin(lo, hi, Math.max(2, Math.round((plotW - padIzq - padDer) / 70)))) {
        const x = Math.round(X(v)) + 0.5;
        if (x < x0 || x > x0 + plotW) continue;
        const cero = Math.abs(v) < 1e-9;
        if (!cero) { ctx.strokeStyle = C.linea; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, ARRIBA - 4); ctx.lineTo(x, yFin); ctx.stroke(); }
        if (x - ux >= 46) { ctx.fillStyle = cero ? C.tinta : C.tinta2; ctx.fillText(fmtEje(v), x, yFin + 13); ux = x; }
      }
      // Línea del 0 %
      const xz = Math.round(X(0)) + 0.5;
      ctx.strokeStyle = C.tinta3;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(xz, ARRIBA - 4); ctx.lineTo(xz, yFin); ctx.stroke();
      // Barras (anchas 16 px, con el extremo redondeado) y su valor afuera, en tinta de texto
      const alto = 16;
      for (let i = 0; i < fs.length; i++) {
        const f = fs[i];
        const y = yFila(i);
        const col = C.inv[(f.n - 1) % C.inv.length];
        ctx.textAlign = 'left';
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(9, y, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.font = '600 12px ' + C.fuente;
        ctx.fillStyle = C.tinta;
        ctx.fillText(corto ? 'Inv. ' + f.n : 'Inversionista ' + f.n, 19, y);
        if (!isNum(f.r) || !(f.r > -1)) {
          ctx.font = '12px ' + C.fuente;
          ctx.fillStyle = C.tinta3;
          ctx.fillText(f.nota || 'no se anualiza', Math.max(xz, X(ref)) + 8, y);
          continue;
        }
        const corta = f.r > hi;
        const xb = X(Math.min(f.r, hi));
        const der = xb >= xz;
        ctx.globalAlpha = f.aviso ? 0.45 : 1;
        ctx.fillStyle = col;
        barraRedonda(ctx, Math.min(xz, xb), y - alto / 2, Math.max(2, Math.abs(xb - xz)), alto, der);
        ctx.globalAlpha = 1;
        if (corta) {
          // Marca de corte: la barra sigue más allá del borde
          ctx.strokeStyle = C.sup;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (const dx of [-18, -11]) { ctx.moveTo(xb + dx - 3, y + alto / 2 + 1); ctx.lineTo(xb + dx + 3, y - alto / 2 - 1); }
          ctx.stroke();
        }
        ctx.font = '600 12px ' + C.fuente;
        ctx.fillStyle = C.tinta;
        ctx.textAlign = der ? 'left' : 'right';
        ctx.fillText(fmt(f.r) + (f.aviso ? '*' : ''), xb + (der ? 6 : -6), y);
      }
      // Referencia (el depósito): línea punteada con su nombre arriba
      const xr = Math.round(X(ref)) + 0.5;
      ctx.strokeStyle = C.tinta2;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(xr, ARRIBA - 8); ctx.lineTo(xr, yFin); ctx.stroke();
      ctx.setLineDash([]);
      if (D.refTxt) {
        ctx.font = '600 11px ' + C.fuente;
        ctx.fillStyle = C.tinta2;
        const tw = ctx.measureText(D.refTxt).width;
        ctx.textAlign = 'left';
        ctx.fillText(D.refTxt, Math.max(x0, Math.min(xr - tw / 2, x0 + plotW - tw)), 9);
      }
    }
    function mover(ev) {
      if (!D || !G) return;
      const r = canvas.getBoundingClientRect();
      const y = ev.clientY - r.top;
      const i = Math.floor((y - ARRIBA) / FILA);
      const nuevo = i >= 0 && i < G.n ? i : -1;
      if (nuevo !== hover) { hover = nuevo; dibujar(); }
      if (o.onPunto) o.onPunto(hover >= 0 ? { i: hover, fila: D.filas[hover], x: ev.clientX - r.left, y: G.yFila(hover), W: G.W, H: G.H } : null);
    }
    canvas.addEventListener('pointermove', mover);
    canvas.addEventListener('pointerdown', mover);
    canvas.addEventListener('pointerleave', () => { if (hover >= 0) { hover = -1; dibujar(); } if (o.onPunto) o.onPunto(null); });
    return { dibujar, alto: (n) => ARRIBA + Math.max(1, n) * FILA + ABAJO };
  }

  return { velas, inversionistas, barras, ticksLog, ticksLin, ticksTiempo, ticksMult, rgba };
});
