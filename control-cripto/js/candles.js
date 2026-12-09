/* Gráfico de velas japonesas en SVG, sin librerías: velas, volumen, medias móviles de 20 y 50 velas,
   soportes y resistencias, tu precio promedio, patrones marcados (▲ alcista, ▼ bajista, ● indecisión),
   precio actual en el eje y cursor con el detalle de cada vela (mouse, dedo o flechas del teclado). */
(function (CC) {
  'use strict';
  const { fmt, charts } = CC;
  const isNum = fmt.isNum;
  const esc = charts.esc;
  const NS = 'http://www.w3.org/2000/svg';
  let uid = 0;

  const DTF = {};
  const dtf = (k, o) => DTF[k] || (DTF[k] = new Intl.DateTimeFormat('es', o));
  /* Etiquetas del eje X según cuánto tiempo abarca el gráfico */
  function axisFmt(tf, span) {
    const H = 3600000;
    if (tf === '1w' || span > 300 * 24 * H) return fmt.monthYear;
    if (span > 8 * 24 * H || tf === '1d') return fmt.dayMonth;
    if (span > 30 * H) return (t) => dtf('wd', { weekday: 'short' }).format(t).replace('.', '') + ' ' + dtf('hm', { hour: '2-digit', minute: '2-digit' }).format(t);
    return (t) => dtf('hm', { hour: '2-digit', minute: '2-digit' }).format(t);
  }
  /* Fecha completa para el detalle de una vela */
  function tipFmt(tf) {
    if (tf === '1w') return (t) => 'Semana del ' + fmt.date(t);
    if (tf === '1d') return (t) => dtf('wdmy', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(t);
    return fmt.dateTime;
  }
  /* Precio para la etiqueta del eje (sin decimales en precios grandes, para que quepa en el iPhone) */
  function pillPrice(p) {
    const d = Math.abs(p) >= 1000 ? 0 : fmt.priceDecimals(p);
    return '$' + new Intl.NumberFormat(fmt.getStyle() === 'es' ? 'de-DE' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(p);
  }

  /* el: contenedor .fig · d: { view, ma20, ma50, levels: { sup, res }, patterns, avg, privacy, tf } */
  function chart(el, d) {
    const o = d || {};
    const view = o.view || [];
    const clipId = 'cclip' + (++uid);
    let svg = el.querySelector('svg');
    if (!svg) { svg = document.createElementNS(NS, 'svg'); el.appendChild(svg); }
    let tip = el.querySelector('.tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; el.appendChild(tip); }
    tip.hidden = true;
    const old = el.querySelector('.fig-msg');
    if (old) old.remove();
    svg.innerHTML = '';
    const base = document.createElementNS(NS, 'g');
    const top = document.createElementNS(NS, 'g');
    svg.append(base, top);

    const pats = new Map();
    for (const p of o.patterns || []) pats.set(p.i, p);
    const xFmt = axisFmt(o.tf, view.length ? view[view.length - 1].t - view[0].t : 0);
    const tFmt = tipFmt(o.tf);
    let hover = -1;
    let geo = null;

    function draw() {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (!W || !H || !view.length) return;
      const narrow = W < 520;
      const n = view.length;
      const padL = 6;
      const padR = narrow ? 62 : 80;
      const padT = 12;
      const padB = 24;
      const hasVol = view.some((c) => isNum(c.v) && c.v > 0);
      const inner = H - padT - padB;
      const volH = hasVol ? Math.round(inner * 0.15) : 0;
      const gap = hasVol ? 10 : 0;
      const pTop = padT;
      const pBot = H - padB - volH - gap;
      const plotR = W - padR;
      const slot = (plotR - padL) / n;
      const cx = (i) => padL + slot * (i + 0.5);
      const bw = Math.max(1, Math.min(16, slot * 0.66));

      let lo = Infinity;
      let hi = -Infinity;
      for (const c of view) { if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; }
      const avg = o.avg;
      const showAvg = isNum(avg) && avg > 0;
      let avgOff = 0; // 1 = fuera por arriba, -1 = fuera por abajo
      if (showAvg) {
        const s0 = hi - lo || hi * 0.02;
        if (avg > hi + s0 * 0.5) avgOff = 1;
        else if (avg < lo - s0 * 0.5) avgOff = -1;
        else { lo = Math.min(lo, avg); hi = Math.max(hi, avg); }
      }
      const span = hi - lo || hi * 0.02 || 1;
      lo -= span * 0.09;
      hi += span * 0.09;
      const y = (p) => pTop + (1 - (p - lo) / (hi - lo)) * (pBot - pTop);
      const f1 = (v) => v.toFixed(1);

      let s = '<defs><clipPath id="' + clipId + '"><rect x="' + padL + '" y="' + pTop + '" width="' + f1(plotR - padL) + '" height="' + f1(pBot - pTop) + '"/></clipPath></defs>';
      // Etiquetas del eje derecho: precio actual, soportes y resistencias (las del eje que choquen se ocultan)
      const lv = o.levels || {};
      const lc = view[n - 1];
      const pills = [{ y: y(lc.c) }];
      const lvls = [];
      (lv.sup || []).forEach((L, k) => { if (L.price >= lo && L.price <= hi) lvls.push({ L, k, sup: true, y: y(L.price) }); });
      (lv.res || []).forEach((L, k) => { if (L.price >= lo && L.price <= hi) lvls.push({ L, k, sup: false, y: y(L.price) }); });
      for (const v of lvls) pills.push({ y: v.y });
      // Cuadrícula y eje de precios (derecha)
      const { ticks, step } = charts.niceTicks(lo, hi, narrow ? 4 : 6);
      for (const tk of ticks) {
        const ty = y(tk);
        const yy = f1(ty);
        s += '<line x1="' + padL + '" x2="' + (plotR + 4) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-width="1"/>';
        if (!pills.some((p) => Math.abs(p.y - ty) < 15)) s += '<text x="' + (plotR + 8) + '" y="' + yy + '" dy="0.35em" font-size="11" fill="var(--ink-2)">' + esc(fmt.priceAxis(tk, step)) + '</text>';
      }
      // Eje de tiempo
      const nx = Math.min(n, narrow ? 3 : 5);
      for (let k = 0; k < nx; k++) {
        const i = Math.min(n - 1, Math.floor(((k + 0.5) * n) / nx));
        s += '<text x="' + f1(cx(i)) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="var(--ink-2)">' + esc(xFmt(view[i].t)) + '</text>';
      }
      // Volumen (barras al pie)
      if (hasVol) {
        let vmax = 0;
        for (const c of view) if (isNum(c.v) && c.v > vmax) vmax = c.v;
        const vb = H - padB;
        s += '<line x1="' + padL + '" x2="' + plotR + '" y1="' + (vb - volH - gap / 2) + '" y2="' + (vb - volH - gap / 2) + '" stroke="var(--line)" stroke-width="1"/>';
        for (let i = 0; i < n; i++) {
          const c = view[i];
          if (!(c.v > 0)) continue;
          const hh = Math.max(1, (c.v / vmax) * volH);
          s += '<rect x="' + f1(cx(i) - bw / 2) + '" y="' + f1(vb - hh) + '" width="' + f1(bw) + '" height="' + f1(hh) + '" fill="var(--' + (c.c >= c.o ? 'up' : 'down') + ')" opacity="0.3"/>';
        }
        s += '<text x="' + (plotR + 8) + '" y="' + (vb - volH / 2) + '" dy="0.35em" font-size="10.5" fill="var(--ink-3)">Volumen</text>';
      }
      // Soportes (verde) y resistencias (rojo): línea discontinua detrás de las velas y su precio en el eje
      const pillW = (lab) => Math.min(padR - 3, lab.length * 6.7 + 10);
      for (const v of lvls) {
        const col = v.sup ? 'var(--up)' : 'var(--down)';
        const lab = pillPrice(v.L.price);
        const pw = pillW(lab);
        s += '<line x1="' + padL + '" x2="' + plotR + '" y1="' + f1(v.y) + '" y2="' + f1(v.y) + '" stroke="' + col + '" stroke-width="1.3" stroke-dasharray="7 5" opacity="0.9"/>';
        s += '<rect x="' + (plotR + 2.5) + '" y="' + f1(v.y - 9.5) + '" width="' + f1(pw - 1) + '" height="19" rx="5" fill="var(--panel)" stroke="' + col + '" stroke-width="1.2"/>';
        s += '<text x="' + f1(plotR + 2 + pw / 2) + '" y="' + f1(v.y) + '" dy="0.35em" text-anchor="middle" font-size="11" font-weight="700" fill="' + col + '"><title>' + (v.sup ? 'Soporte ' : 'Resistencia ') + esc(fmt.price(v.L.price)) + '</title>' + esc(lab) + '</text>';
      }
      // Velas
      const words = [];
      for (const v of lvls) {
        const col = v.sup ? 'var(--up)' : 'var(--down)';
        const ty = v.sup ? v.y + 13 : v.y - 5; // resistencia: encima de su línea; soporte: debajo
        if (ty < pTop + 9 || ty > pBot - 2) continue;
        words.push('<text x="' + f1(plotR - 5) + '" y="' + f1(ty) + '" text-anchor="end" font-size="11.5" font-weight="700" fill="' + col + '" stroke="var(--panel)" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke">' + (v.sup ? 'Soporte' : 'Resistencia') + (v.k ? ' 2' : '') + '</text>');
      }
      for (let i = 0; i < n; i++) {
        const c = view[i];
        const col = c.c > c.o ? 'var(--up)' : c.c < c.o ? 'var(--down)' : 'var(--ink-2)';
        const x = f1(cx(i));
        s += '<line x1="' + x + '" x2="' + x + '" y1="' + f1(y(c.h)) + '" y2="' + f1(y(c.l)) + '" stroke="' + col + '" stroke-width="1"/>';
        const yo = y(c.o);
        const yc = y(c.c);
        s += '<rect x="' + f1(cx(i) - bw / 2) + '" y="' + f1(Math.min(yo, yc)) + '" width="' + f1(bw) + '" height="' + f1(Math.max(1, Math.abs(yo - yc))) + '" fill="' + col + '"/>';
      }
      // Medias móviles
      const maPath = (arr) => {
        let dd = '';
        let pen = false;
        for (let i = 0; i < n; i++) {
          const v = arr && arr[i];
          if (!isNum(v)) { pen = false; continue; }
          dd += (pen ? 'L' : 'M') + f1(cx(i)) + ' ' + f1(y(v));
          pen = true;
        }
        return dd;
      };
      s += '<g clip-path="url(#' + clipId + ')" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">';
      const p50 = maPath(o.ma50);
      const p20 = maPath(o.ma20);
      if (p50) s += '<path d="' + p50 + '" stroke="var(--warn)"/>';
      if (p20) s += '<path d="' + p20 + '" stroke="var(--accent)"/>';
      s += '</g>';
      // Tu precio promedio
      if (showAvg) {
        const pv = o.privacy ? ' class="pv"' : '';
        if (!avgOff) {
          const ya = y(avg);
          s += '<line x1="' + padL + '" x2="' + plotR + '" y1="' + f1(ya) + '" y2="' + f1(ya) + '" stroke="var(--ink)" stroke-width="1.25" stroke-dasharray="4 4" opacity="0.75"/>';
          s += '<text x="' + (padL + 4) + '" y="' + f1(ya) + '" dy="-0.5em" font-size="11.5" font-weight="600" fill="var(--ink)" stroke="var(--panel)" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"' + pv + '>Tu promedio ' + esc(fmt.price(avg)) + '</text>';
        } else {
          const yy = avgOff > 0 ? pTop + 12 : pBot - 6;
          s += '<text x="' + (padL + 4) + '" y="' + yy + '" font-size="11.5" fill="var(--ink-2)" stroke="var(--panel)" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"' + pv + '>' + (avgOff > 0 ? '↑' : '↓') + ' Tu promedio ' + esc(fmt.price(avg)) + ' (fuera del gráfico)</text>';
        }
      }
      // Patrones marcados (con velas muy finas, solo los recientes)
      for (const p of o.patterns || []) {
        const c = view[p.i];
        if (!c || (slot < 3 && !p.recent)) continue;
        const x = cx(p.i);
        if (p.bias > 0) s += '<path d="M' + f1(x) + ' ' + f1(y(c.l) + 5) + 'l4.5 7h-9z" fill="var(--up)"/>';
        else if (p.bias < 0) s += '<path d="M' + f1(x) + ' ' + f1(y(c.h) - 5) + 'l4.5 -7h-9z" fill="var(--down)"/>';
        else s += '<circle cx="' + f1(x) + '" cy="' + f1(y(c.h) - 8) + '" r="3" fill="var(--ink-2)"/>';
      }
      s += words.join('');
      // Precio actual: línea punteada y etiqueta llena en el eje (encima de todo)
      const yl = y(lc.c);
      const colL = lc.c >= lc.o ? 'var(--up)' : 'var(--down)';
      s += '<line x1="' + f1(cx(n - 1)) + '" x2="' + plotR + '" y1="' + f1(yl) + '" y2="' + f1(yl) + '" stroke="' + colL + '" stroke-width="1" stroke-dasharray="2 3"/>';
      const lab = pillPrice(lc.c);
      const pw = pillW(lab);
      s += '<rect x="' + (plotR + 2) + '" y="' + f1(yl - 10) + '" width="' + f1(pw) + '" height="20" rx="5" fill="' + colL + '"/>';
      s += '<text x="' + f1(plotR + 2 + pw / 2) + '" y="' + f1(yl) + '" dy="0.35em" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--panel)">' + esc(lab) + '</text>';

      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      base.innerHTML = s;
      geo = { cx, slot, padL, padT, padB, plotR, W, H };
    }

    function drawHover() {
      if (!geo || hover < 0 || hover >= view.length) { top.innerHTML = ''; return; }
      const x = geo.cx(hover);
      top.innerHTML = '<rect x="' + (x - geo.slot / 2).toFixed(1) + '" y="' + geo.padT + '" width="' + geo.slot.toFixed(1) + '" height="' + (geo.H - geo.padT - geo.padB) + '" fill="var(--ink)" opacity="0.08"/>' +
        '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + geo.padT + '" y2="' + (geo.H - geo.padB) + '" stroke="var(--ink-2)" stroke-width="1" stroke-dasharray="3 3"/>';
    }

    function line(text, cls) {
      const e = document.createElement('span');
      e.textContent = text;
      if (cls) e.className = cls;
      tip.append(e);
      return e;
    }

    function showTip(i) {
      hover = i;
      drawHover();
      if (i < 0 || !geo) { tip.hidden = true; return; }
      const c = view[i];
      tip.innerHTML = '';
      line(tFmt(c.t) + (isNum(c.end) && c.end > Date.now() ? ' · en curso' : ''));
      const b = document.createElement('b');
      b.textContent = fmt.price(c.c);
      tip.append(b);
      line('Abrió ' + fmt.price(c.o));
      line('Máx ' + fmt.price(c.h) + ' · Mín ' + fmt.price(c.l));
      const ch = c.o > 0 ? c.c / c.o - 1 : NaN;
      line('En esta vela ' + fmt.pct(ch), fmt.dir(ch, 0.00005));
      if (isNum(c.v) && c.v > 0) line('Volumen ' + fmt.usdCompact(c.v));
      const p = pats.get(i);
      if (p) line((p.bias > 0 ? '▲ ' : p.bias < 0 ? '▼ ' : '● ') + p.name, 'tip-pat ' + (p.bias > 0 ? 'up' : p.bias < 0 ? 'down' : ''));
      tip.hidden = false;
      const x = geo.cx(i);
      const tw = tip.offsetWidth;
      let left = x + 14;
      if (left + tw > geo.W - 4) left = x - tw - 14;
      tip.style.left = Math.max(4, left) + 'px';
      tip.style.top = '8px';
    }

    function idxAt(clientX) {
      if (!geo) return -1;
      const r = el.getBoundingClientRect();
      const i = Math.floor((clientX - r.left - geo.padL) / geo.slot);
      return Math.max(0, Math.min(view.length - 1, i));
    }

    const onMove = (e) => showTip(idxAt(e.clientX));
    const onLeave = (e) => { if (e.pointerType === 'mouse') showTip(-1); };
    const onOutside = (e) => { if (hover >= 0 && !el.contains(e.target)) showTip(-1); };
    const onKey = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = hover < 0 ? view.length - 1 : hover + (e.key === 'ArrowRight' ? 1 : -1);
      showTip(Math.max(0, Math.min(view.length - 1, i)));
    };
    const onBlur = () => showTip(-1);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', onBlur);
    document.addEventListener('pointerdown', onOutside, true);
    const ro = new ResizeObserver(() => { draw(); if (hover >= 0) showTip(hover); });
    ro.observe(el);
    draw();

    return {
      /* Redibuja (p. ej. cuando el precio en vivo mueve la última vela) */
      update() { draw(); if (hover >= 0) showTip(hover); else drawHover(); },
      destroy() {
        ro.disconnect();
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerdown', onMove);
        el.removeEventListener('pointerleave', onLeave);
        el.removeEventListener('keydown', onKey);
        el.removeEventListener('blur', onBlur);
        document.removeEventListener('pointerdown', onOutside, true);
        tip.hidden = true;
      },
    };
  }

  CC.candles = { chart, pillPrice };
})(window.CC = window.CC || {});
