/* Gráficos en SVG sin librerías: sparkline, barra de rango mín–máx y gráfico de precio
   con banda mín–máx, línea de cierre, tu precio promedio y cursor con tooltip. */
(function (CC) {
  'use strict';
  const { fmt } = CC;
  const isNum = fmt.isNum;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Sparkline: tendencia del periodo, color por dirección (sube/baja). */
  function sparkline(values, w, h) {
    const v = (values || []).filter(isNum);
    if (v.length < 2) return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"></svg>';
    let lo = Math.min(...v);
    let hi = Math.max(...v);
    if (hi === lo) { hi += 1; lo -= 1; }
    const pad = 3;
    const x = (i) => pad + (i / (v.length - 1)) * (w - pad * 2);
    const y = (p) => pad + (1 - (p - lo) / (hi - lo)) * (h - pad * 2);
    const d = v.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p).toFixed(1)).join('');
    const up = v[v.length - 1] >= v[0];
    const col = up ? 'var(--up)' : 'var(--down)';
    const ex = x(v.length - 1).toFixed(1);
    const ey = y(v[v.length - 1]).toFixed(1);
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' +
      '<circle cx="' + ex + '" cy="' + ey + '" r="2.6" fill="' + col + '" stroke="var(--panel)" stroke-width="1.5"/></svg>';
  }

  /* Barra de rango entre el mínimo (izquierda) y el máximo (derecha):
     ● = precio actual, | = tu precio promedio. Los valores van en las columnas vecinas. */
  function rangeBar(st, avg, key, privacy) {
    if (!st) return '<span class="muted">—</span>';
    const pos = (st.pos * 100).toFixed(1);
    let avgMark = '';
    if (isNum(avg) && st.high > st.low && avg >= st.low && avg <= st.high) {
      const ap = (((avg - st.low) / (st.high - st.low)) * 100).toFixed(1);
      avgMark = '<span class="avg' + (privacy ? ' pv' : '') + '" style="left:' + ap + '%" title="Tu precio promedio: ' + esc(fmt.price(avg)) + '"></span>';
    }
    return '<div class="range" role="img" aria-label="Precio actual en el ' + Math.round(st.pos * 100) + '% del rango entre mínimo y máximo">' +
      '<span class="track"><span class="fill" data-k="' + esc(key) + '|fill" style="width:' + pos + '%"></span>' + avgMark +
      '<span class="mk" data-k="' + esc(key) + '|mk" style="left:' + pos + '%"></span></span></div>';
  }

  /* Ticks "bonitos" para el eje Y */
  function niceTicks(lo, hi, count) {
    const span = hi - lo;
    if (!(span > 0)) return { ticks: [lo], step: 0 };
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
    const ticks = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi + step * 1e-9; t += step) ticks.push(Number(t.toPrecision(12)));
    return { ticks, step };
  }

  /* Gráfico de precio a tamaño real de pantalla. pts: [[t, cierre, máx, mín, apertura], ...] */
  function priceChart(el, pts, opts) {
    const o = opts || {};
    let svg = el.querySelector('svg');
    if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); el.appendChild(svg); }
    let tip = el.querySelector('.tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; el.appendChild(tip); }
    let msg = el.querySelector('.fig-msg');
    if (!pts || pts.length < 2) {
      svg.innerHTML = '';
      if (!msg) { msg = document.createElement('div'); msg.className = 'fig-msg'; el.appendChild(msg); }
      msg.textContent = o.empty || 'Aún no hay datos suficientes para este periodo.';
      return { destroy() {} };
    }
    if (msg) msg.remove();

    const timeFmt = o.range === 'd0' ? fmt.time : o.range === 'd7' ? fmt.weekday : o.range === 'd30' ? fmt.dayMonth : fmt.monthYear;
    const tipFmt = o.range === 'd0' || o.range === 'd7' ? fmt.dateTime : fmt.date;
    let hoverIdx = -1;

    function draw() {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (!W || !H) return;
      const narrow = W < 520;
      const padL = 10;
      const padR = narrow ? 62 : 78;
      const padT = 26;
      const padB = 28;
      const t0 = pts[0][0];
      const t1 = pts[pts.length - 1][0];
      let lo = Infinity;
      let hi = -Infinity;
      for (const p of pts) { lo = Math.min(lo, p[3], p[1]); hi = Math.max(hi, p[2], p[1]); }
      const showAvg = isNum(o.avg) && o.avg > 0;
      let avgOff = 0; // 1 = arriba del gráfico, -1 = abajo
      if (showAvg) {
        const span0 = hi - lo || hi * 0.02;
        if (o.avg > hi + span0 * 0.6) avgOff = 1;
        else if (o.avg < lo - span0 * 0.6) avgOff = -1;
        else { lo = Math.min(lo, o.avg); hi = Math.max(hi, o.avg); }
      }
      const span = hi - lo || hi * 0.02 || 1;
      lo -= span * 0.06;
      hi += span * 0.08;
      const x = (t) => padL + ((t - t0) / Math.max(1, t1 - t0)) * (W - padL - padR);
      const y = (p) => padT + (1 - (p - lo) / (hi - lo)) * (H - padT - padB);
      const { ticks, step } = niceTicks(lo, hi, narrow ? 3 : 5);
      let s = '';
      // grid + eje Y (derecha)
      for (const tk of ticks) {
        const yy = y(tk).toFixed(1);
        s += '<line x1="' + padL + '" x2="' + (W - padR + 6) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-width="1"/>';
        s += '<text x="' + (W - padR + 10) + '" y="' + yy + '" dy="0.35em" font-size="11.5" fill="var(--ink-2)">' + esc(fmt.priceAxis(tk, step)) + '</text>';
      }
      // eje X
      const nx = narrow ? 3 : 5;
      for (let i = 0; i < nx; i++) {
        const t = t0 + ((t1 - t0) * (i + 0.5)) / nx;
        s += '<text x="' + x(t).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="11.5" fill="var(--ink-2)">' + esc(timeFmt(t)) + '</text>';
      }
      // banda mín–máx de cada vela
      const hasBand = pts.some((p) => p[2] !== p[3]);
      if (hasBand) {
        let up = '';
        let dn = '';
        for (let i = 0; i < pts.length; i++) up += (i ? 'L' : 'M') + x(pts[i][0]).toFixed(1) + ' ' + y(pts[i][2]).toFixed(1);
        for (let i = pts.length - 1; i >= 0; i--) dn += 'L' + x(pts[i][0]).toFixed(1) + ' ' + y(pts[i][3]).toFixed(1);
        s += '<path d="' + up + dn + 'Z" fill="var(--accent)" opacity="0.13"/>';
      }
      // línea de cierre
      let line = '';
      for (let i = 0; i < pts.length; i++) line += (i ? 'L' : 'M') + x(pts[i][0]).toFixed(1) + ' ' + y(pts[i][1]).toFixed(1);
      s += '<path d="' + line + '" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      // tu precio promedio (umbral → línea discontinua)
      if (showAvg) {
        if (!avgOff) {
          const ya = y(o.avg).toFixed(1);
          s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + ya + '" y2="' + ya + '" stroke="var(--ink)" stroke-width="1.25" stroke-dasharray="5 4" opacity="0.7"/>';
          s += '<text x="' + (padL + 4) + '" y="' + ya + '" dy="-0.5em" font-size="12" fill="var(--ink)"' + (o.privacy ? ' class="pv"' : '') + '>Tu promedio ' + esc(fmt.price(o.avg)) + '</text>';
        } else {
          const yy = avgOff > 0 ? padT - 10 : H - padB - 6;
          s += '<text x="' + (padL + 4) + '" y="' + yy + '" font-size="12" fill="var(--ink-2)"' + (o.privacy ? ' class="pv"' : '') + '>' + (avgOff > 0 ? '↑' : '↓') + ' Tu promedio ' + esc(fmt.price(o.avg)) + ' (fuera del rango)</text>';
        }
      }
      // máximo y mínimo del periodo
      let iMax = 0;
      let iMin = 0;
      for (let i = 1; i < pts.length; i++) { if (pts[i][2] > pts[iMax][2]) iMax = i; if (pts[i][3] < pts[iMin][3]) iMin = i; }
      const lab = (i, val, isMax) => {
        const xx = x(pts[i][0]);
        const yy = y(val);
        const anchor = xx > (W - padR) * 0.75 ? 'end' : xx < W * 0.2 ? 'start' : 'middle';
        return '<circle cx="' + xx.toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="4" fill="var(--panel)" stroke="var(--ink-2)" stroke-width="1.5"/>' +
          '<text x="' + xx.toFixed(1) + '" y="' + yy.toFixed(1) + '" dy="' + (isMax ? '-0.75em' : '1.45em') + '" text-anchor="' + anchor + '" font-size="12" font-weight="600" fill="var(--ink)">' + (isMax ? 'Máx ' : 'Mín ') + esc(fmt.price(val)) + '</text>';
      };
      s += lab(iMax, pts[iMax][2], true) + lab(iMin, pts[iMin][3], false);
      // punto final (precio actual)
      const lp = pts[pts.length - 1];
      s += '<circle cx="' + x(lp[0]).toFixed(1) + '" cy="' + y(lp[1]).toFixed(1) + '" r="4.5" fill="var(--accent)" stroke="var(--panel)" stroke-width="2"/>';
      // cursor
      if (hoverIdx >= 0 && hoverIdx < pts.length) {
        const hp = pts[hoverIdx];
        const hx = x(hp[0]).toFixed(1);
        s += '<line x1="' + hx + '" x2="' + hx + '" y1="' + padT + '" y2="' + (H - padB) + '" stroke="var(--ink-2)" stroke-width="1"/>';
        s += '<circle cx="' + hx + '" cy="' + y(hp[1]).toFixed(1) + '" r="5" fill="var(--accent)" stroke="var(--panel)" stroke-width="2"/>';
      }
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      svg.innerHTML = s;
      draw.geo = { x, y, padL, padR, W, H };
    }

    function showTip(i) {
      hoverIdx = i;
      draw();
      if (i < 0) { tip.hidden = true; return; }
      const p = pts[i];
      const g = draw.geo;
      tip.innerHTML = '';
      const a = document.createElement('span'); a.textContent = tipFmt(p[0]);
      const b = document.createElement('b'); b.textContent = fmt.price(p[1]);
      tip.append(a, b);
      if (p[2] !== p[3]) { const c = document.createElement('span'); c.textContent = 'Máx ' + fmt.price(p[2]) + ' · Mín ' + fmt.price(p[3]); tip.append(c); }
      if (isNum(o.avg) && o.avg > 0) {
        const d = document.createElement('span');
        const vs = p[1] / o.avg - 1;
        d.textContent = 'vs. tu promedio ' + fmt.pct(vs);
        d.className = (vs >= 0 ? 'up' : 'down') + (o.privacy ? ' pv' : '');
        tip.append(d);
      }
      tip.hidden = false;
      const xx = g.x(p[0]);
      const tw = tip.offsetWidth;
      let left = xx + 14;
      if (left + tw > g.W - 4) left = xx - tw - 14;
      tip.style.left = Math.max(4, left) + 'px';
      tip.style.top = '8px';
    }

    function nearest(clientX) {
      const r = el.getBoundingClientRect();
      const g = draw.geo;
      if (!g) return -1;
      const px = clientX - r.left;
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const dd = Math.abs(g.x(pts[i][0]) - px);
        if (dd < bd) { bd = dd; best = i; }
      }
      return best;
    }

    const onMove = (e) => showTip(nearest(e.clientX));
    const onLeave = () => showTip(-1);
    const onKey = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = hoverIdx < 0 ? pts.length - 1 : hoverIdx + (e.key === 'ArrowRight' ? 1 : -1);
      showTip(Math.max(0, Math.min(pts.length - 1, i)));
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', onLeave);
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    draw();
    return {
      destroy() {
        ro.disconnect();
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerleave', onLeave);
        el.removeEventListener('keydown', onKey);
        el.removeEventListener('blur', onLeave);
      },
    };
  }

  CC.charts = { sparkline, rangeBar, priceChart, niceTicks, esc };
})(window.CC = window.CC || {});
