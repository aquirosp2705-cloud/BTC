/* Copia del gráfico de la app Estudio BTC (estudio-btc/js/grafico.js), para la pestaña «Velas» de Control Cripto.
   Aquí la regla es la de los traders (dibujarRegla): recuadro sombreado con flechas; allá es una línea.
   Gráfico de velas en canvas, sin librerías: precio, volumen, presión compradora y las marcas de la persona.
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
      soporte: v('--up-t', '#057a37'), resistencia: v('--down-t', '#cc2936'),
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
    let herr = null; // herramienta activa: 'soporte', 'resistencia', 'regla' o null
    let pulsado = false;
    let ini = null; // primer punto de la regla
    let prev = null; // dónde caería la marca ahora
    let mov = null; // marca que se está arrastrando: { id, parte, q, y0, movio }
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

    function pDeY(y) {
      const f = Math.max(0, Math.min(1, (y - G.yP0) / G.hP));
      return G.log ? Math.exp(G.lmax - f * (G.lmax - G.lmin)) : Math.max(1e-12, G.pmax - f * (G.pmax - G.pmin));
    }
    /* Como xDeT, pero sigue más allá de los bordes (una regla puede empezar fuera del periodo a la vista). */
    function xLibre(t) {
      const v = D.velas;
      const n = v.length;
      const tt = G.diaria ? Math.floor(t / DIA) * DIA + DIA / 2 : t;
      const dur = (i) => Math.max(1, n < 2 ? DIA : i + 1 < n ? v[i + 1].t - v[i].t : v[i].t - v[i - 1].t);
      if (tt < v[0].t) return G.x0 + ((tt - v[0].t) / dur(0)) * G.slot;
      let lo = 0;
      let hi = n - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (v[m].t <= tt) lo = m; else hi = m - 1; }
      return G.x0 + (lo + (tt - v[lo].t) / dur(lo)) * G.slot;
    }
    /* El punto del gráfico bajo el mouse o el dedo, con imán a la punta de la vela más cercana. */
    function puntoEn(p) {
      const v = D.velas;
      const x = Math.max(G.x0, Math.min(G.x0 + G.plotW - 0.01, p.x));
      const y = Math.max(G.yP0, Math.min(G.yP0 + G.hP, p.y));
      const i = iDeX(x);
      const lado = Math.ceil(12 / G.slot);
      let best = null;
      for (let j = Math.max(0, i - lado); j <= Math.min(v.length - 1, i + lado); j++) {
        for (const k of G.tipo === 'linea' ? ['c'] : ['h', 'l']) {
          const dy = Math.abs(yDeP(v[j][k]) - y);
          const d = dy + Math.abs(xDeI(j) - x) * 0.4;
          if (dy <= 10 && (!best || d < best.d)) best = { d, j, k };
        }
      }
      const j = best ? best.j : i;
      const dur = v.length < 2 ? DIA : j + 1 < v.length ? v[j + 1].t - v[j].t : v[j].t - v[j - 1].t;
      let t = v[j].t;
      if (!G.diaria) t += dur / 2;
      else if (!best && v[j].ultimo != null) t = Math.min(v[j].ultimo, t + Math.floor((((x - G.x0) / G.slot - j) * dur) / DIA) * DIA);
      const precio = best ? v[j][best.k] : +pDeY(y).toPrecision(4);
      return { t, p: precio, vela: v[j], pegado: best ? best.k : null, x: best ? xDeI(j) : x, y: yDeP(precio) };
    }
    const enPrecio = (p) => p.x >= G.x0 && p.x <= G.x0 + G.plotW && p.y >= G.yP0 - 4 && p.y <= G.yP0 + G.hP + 4;
    /* La marca que está bajo el mouse o el dedo (una línea horizontal, o una punta de una regla). */
    function lineaEn(p, tol) {
      if (!D || !G || !enPrecio(p)) return null;
      let best = null;
      const ver = (d, l, parte) => { if (d <= tol && (!best || d < best.d)) best = { d, id: l.id, parte }; };
      for (const l of D.lineas || []) {
        if (l.tipo === 'regla') for (const k of ['a', 'b']) ver(Math.hypot(xLibre(l[k].t) - p.x, yDeP(l[k].p) - p.y) - 3, l, k);
        else ver(Math.abs(yDeP(l.p) - p.y), l, 'p');
      }
      return best;
    }

    function flecha(ctx, x0, y0, x1, y1) {
      const d = Math.hypot(x1 - x0, y1 - y0);
      if (d < 6) return;
      const ux = (x1 - x0) / d;
      const uy = (y1 - y0) / d;
      const k = Math.min(7, d / 2);
      ctx.beginPath();
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      ctx.moveTo(x1 - ux * k - uy * k * 0.7, y1 - uy * k + ux * k * 0.7); ctx.lineTo(x1, y1); ctx.lineTo(x1 - ux * k + uy * k * 0.7, y1 - uy * k - ux * k * 0.7);
      ctx.stroke();
    }
    /* La regla de los traders: recuadro sombreado entre los dos puntos (azul si subió, rojo si bajó), una flecha del
       precio y otra del tiempo, y su medida en un cartel del mismo color. */
    function dibujarRegla(ctx, C, p, subio, l) {
      const x1 = G.x0 + G.plotW;
      const [d, h] = p[0].x <= p[1].x ? p : [p[1], p[0]];
      const izq = d.x;
      const der = h.x;
      const arr = Math.min(d.y, h.y);
      const aba = Math.max(d.y, h.y);
      const col = subio ? C.acento : C.resistencia;
      ctx.setLineDash([]);
      ctx.save();
      ctx.beginPath(); ctx.rect(G.x0, G.yP0, G.plotW, G.hP); ctx.clip();
      ctx.fillStyle = rgba(col, 0.16);
      ctx.fillRect(izq, arr, der - izq, aba - arr);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(izq, Math.round(arr) + 0.5); ctx.lineTo(der, Math.round(arr) + 0.5); ctx.moveTo(izq, Math.round(aba) + 0.5); ctx.lineTo(der, Math.round(aba) + 0.5); ctx.stroke();
      ctx.lineWidth = 1.5;
      flecha(ctx, (izq + der) / 2, d.y, (izq + der) / 2, h.y);
      flecha(ctx, izq, (arr + aba) / 2, der, (arr + aba) / 2);
      for (const q of p) punto(ctx, q.x, q.y, 4.5, col, C.sup);
      ctx.restore();
      if (der < G.x0 || izq > x1 || Math.hypot(der - izq, aba - arr) <= 24) return; // fuera de la vista o muy corta: su medida queda en la lista
      const txt = o.fmtRegla ? o.fmtRegla(l.a, l.b) : [];
      if (!txt.length) return;
      ctx.save();
      ctx.font = '600 12px ' + C.fuente;
      const w = Math.max(...txt.map((t) => ctx.measureText(t).width)) + 18;
      const alto = txt.length * 17 + 9;
      const cx = Math.max(G.x0 + w / 2 + 2, Math.min(x1 - w / 2 - 2, (Math.max(izq, G.x0) + Math.min(der, x1)) / 2));
      // Del lado hacia donde fue el precio; si ahí no cabe, del otro
      let y = subio ? arr - alto - 9 : aba + 9;
      if (y < G.yP0 && aba + 9 + alto <= G.yP0 + G.hP) y = aba + 9;
      else if (y + alto > G.yP0 + G.hP && arr - alto - 9 >= G.yP0) y = arr - alto - 9;
      y = Math.max(G.yP0, Math.min(G.yP0 + G.hP - alto, y));
      ctx.fillStyle = col;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(cx - w / 2, y, w, alto, 6); else ctx.rect(cx - w / 2, y, w, alto);
      ctx.fill();
      ctx.fillStyle = C.sup;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      txt.forEach((t, k) => ctx.fillText(t, cx, y + 13 + k * 17));
      ctx.restore();
    }

    /* Soportes, resistencias y reglas (y la vista previa de la que se está poniendo). */
    function dibujarLineas(ctx, C) {
      const x1 = G.x0 + G.plotW;
      const lista = (D.lineas || []).map((l) => (mov && mov.id === l.id && mov.q ? Object.assign({}, l, { [mov.parte]: mov.parte === 'p' ? mov.q.p : mov.q }) : l));
      if (herr === 'regla' && ini) lista.push({ tipo: 'regla', a: ini, b: prev || ini, previa: true });
      else if (herr && herr !== 'regla' && prev) lista.push({ tipo: herr, p: prev.p, previa: true });
      const puestas = [];
      ctx.lineWidth = 2;
      ctx.font = '600 11px ' + C.fuente;
      for (const l of lista) {
        if (l.previa) ctx.setLineDash([6, 4]);
        if (l.tipo === 'regla') {
          const p = [l.a, l.b].map((q) => (q.x != null ? { x: q.x, y: q.y } : { x: xLibre(q.t), y: yDeP(q.p) }));
          const [ini0, fin0] = l.a.t <= l.b.t ? [l.a, l.b] : [l.b, l.a];
          dibujarRegla(ctx, C, p, fin0.p >= ini0.p, l);
          ctx.lineWidth = 2;
          continue;
        }
        const y = yDeP(l.p);
        if (y < G.yP0 - 1 || y > G.yP0 + G.hP + 1) { ctx.setLineDash([]); continue; }
        const col = l.tipo === 'soporte' ? C.soporte : C.resistencia;
        ctx.strokeStyle = col;
        ctx.beginPath(); ctx.moveTo(G.x0, y); ctx.lineTo(x1, y); ctx.stroke();
        ctx.setLineDash([]);
        // Nombre a la izquierda (se corre si ya hay otro a la misma altura) y precio en el eje
        const txt = l.tipo === 'soporte' ? 'Soporte' : 'Resistencia';
        const w = ctx.measureText(txt).width + 10;
        const yt = Math.max(G.yP0 + 9, Math.min(G.yP0 + G.hP - 9, y + (l.tipo === 'soporte' ? 11 : -11)));
        let xt = G.x0 + 4;
        for (const q of puestas) if (Math.abs(q.y - yt) < 17 && xt < q.x + q.w + 4) xt = q.x + q.w + 4;
        puestas.push({ x: xt, y: yt, w });
        etiqueta(ctx, txt, xt + w / 2, yt, col, C);
        ctx.fillStyle = col;
        ctx.fillRect(x1 + 1, y - 9, G.ejeD - 2, 18);
        ctx.fillStyle = C.sup;
        ctx.textAlign = 'left';
        ctx.fillText(fmtPrecio(l.p), x1 + 5, y);
      }
      if (herr && prev && prev.pegado) punto(ctx, prev.x, prev.y, 4, herr === 'regla' ? C.acento : herr === 'soporte' ? C.soporte : C.resistencia, C.sup);
      ctx.lineWidth = 1;
      ctx.font = '11px ' + C.fuente;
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
      // Rango de precios (incluye las medias si están a la vista)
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

      dibujarLineas(ctx, C);

      // Volumen
      ctx.lineWidth = 1;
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
    function avisar(i, p) {
      if (!D || i < 0) { if (o.onPunto) o.onPunto(null); return; }
      const ev = p ? eventoEn(p) : null;
      if (o.onPunto) o.onPunto({ i, vela: D.velas[i], prev: i ? D.velas[i - 1] : null, x: xDeI(i), y: p ? p.y : yDeP(D.velas[i].c), evento: ev ? ev.e : null, fijo: fijo === i, W: G.W, H: G.H });
    }
    canvas.addEventListener('pointermove', (ev) => {
      if (!D || !G) return;
      const p = posicion(ev);
      if (herr) {
        prev = enPrecio(p) || pulsado ? puntoEn(p) : null;
        dibujar();
        return;
      }
      if (mov) {
        if (Math.hypot(p.x - mov.x0, p.y - mov.y0) > 3) mov.movio = true;
        if (mov.movio) { mov.q = puntoEn(p); dibujar(); }
        return;
      }
      const cerca = !arrastre && ev.pointerType === 'mouse' ? lineaEn(p, 5) : null;
      canvas.style.cursor = cerca ? (cerca.parte === 'p' ? 'ns-resize' : 'move') : '';
      if (arrastre) { arrastre.x1 = Math.max(G.x0, Math.min(G.x0 + G.plotW, p.x)); dibujar(); return; }
      if (fijo >= 0) return;
      const i = p.x >= G.x0 && p.x <= G.x0 + G.plotW ? iDeX(p.x) : -1;
      if (i !== hover) { hover = i; dibujar(); }
      avisar(i, p);
    });
    canvas.addEventListener('pointerleave', () => { if (herr) { if (!pulsado && prev) { prev = null; dibujar(); } return; } if (fijo < 0 && !arrastre) { hover = -1; dibujar(); avisar(-1); } });
    canvas.addEventListener('pointerdown', (ev) => {
      if (!D || !G) return;
      const p = posicion(ev);
      const atrapar = () => { try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ } };
      if (herr) {
        if (ev.button !== 0 || !enPrecio(p)) return;
        pulsado = true;
        prev = puntoEn(p);
        if (herr === 'regla' && !ini) ini = prev;
        atrapar();
        dibujar();
        return;
      }
      const l = ev.button === 0 ? lineaEn(p, ev.pointerType === 'mouse' ? 5 : 14) : null;
      if (l) { mov = { id: l.id, parte: l.parte, x0: p.x, y0: p.y, q: null, movio: false }; atrapar(); return; }
      if (ev.pointerType === 'mouse' && ev.button === 0 && p.x >= G.x0 && p.x <= G.x0 + G.plotW) {
        arrastre = { x0: p.x, x1: p.x, id: ev.pointerId };
        atrapar();
      }
    });
    canvas.addEventListener('pointerup', (ev) => {
      if (!D || !G) return;
      const p = posicion(ev);
      if (herr) {
        if (!pulsado) return;
        pulsado = false;
        const q = puntoEn(p);
        const tipo = herr;
        const a = ini;
        // Regla: si apenas se tocó, ese fue el inicio y falta tocar el final
        if (tipo === 'regla' && Math.hypot(q.x - a.x, q.y - a.y) < 8) { dibujar(); return; }
        ini = null;
        prev = null;
        if (o.onLinea) { if (tipo === 'regla') o.onLinea(tipo, a, q); else o.onLinea(tipo, q); }
        return;
      }
      if (mov) {
        const m = mov;
        mov = null;
        if (m.movio) { if (o.onMoverLinea) o.onMoverLinea(m.id, m.parte, m.q || puntoEn(p)); return; }
      }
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
    canvas.addEventListener('pointercancel', () => { arrastre = null; mov = null; pulsado = false; dibujar(); });
    // En pantallas táctiles: si el dedo empieza sobre una marca, se mueve la marca y no la página
    canvas.addEventListener('touchstart', (ev) => {
      if (herr || ev.touches.length !== 1 || !G) return;
      if (lineaEn(posicion(ev.touches[0]), 14)) ev.preventDefault();
    }, { passive: false });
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
      herramienta(h) {
        herr = h || null;
        ini = null;
        prev = null;
        pulsado = false;
        mov = null;
        arrastre = null;
        canvas.style.touchAction = herr ? 'none' : '';
        canvas.style.cursor = '';
        if (D) dibujar();
      },
      geometria: () => G,
    };
  }

  return { velas, ticksLog, ticksLin, ticksTiempo, rgba };
});
