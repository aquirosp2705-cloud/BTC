/* Recuadro «Índice de miedo y codicia» (Crypto Fear & Greed Index de alternative.me), el indicador de
   sentimiento que citan los analistas: 0 = miedo extremo, 100 = codicia extrema. Se actualiza una vez al día.
   Se monta solo debajo de las órdenes y no toca los datos del portafolio.
   Guarda la última lectura en este aparato para mostrarla sin conexión. */
(function (CC) {
  'use strict';
  const API = 'https://api.alternative.me/fng/?limit=400';
  const KEY = 'cc:miedo:v2';
  const DIAS_GRAF = 31;
  const HOUR = 3600000;
  const DAY = 24 * HOUR;

  const ZONAS = [
    { max: 24, txt: 'Miedo extremo', cls: 'fg-xf', color: '#d6334a' },
    { max: 46, txt: 'Miedo', cls: 'fg-f', color: '#ef7d32' },
    { max: 54, txt: 'Neutral', cls: 'fg-n', color: '#d9b310' },
    { max: 75, txt: 'Codicia', cls: 'fg-g', color: '#7cbf3a' },
    { max: 100, txt: 'Codicia extrema', cls: 'fg-xg', color: '#16a05a' },
  ];
  const zona = (v) => ZONAS.find((z) => v <= z.max) || ZONAS[ZONAS.length - 1];

  const LECTURA = {
    'fg-xf': 'El mercado tiene mucho miedo. Muchos analistas lo leen como posible zona de compra (cuando otros venden con pánico), aunque el precio puede seguir bajando un tiempo.',
    'fg-f': 'Predomina el miedo. Suele coincidir con precios deprimidos y ventas por nervios.',
    'fg-n': 'Sentimiento equilibrado: ni miedo ni euforia.',
    'fg-g': 'Predomina el optimismo. Los precios suelen venir subiendo.',
    'fg-xg': 'Euforia. Muchos analistas lo toman como señal de precaución: el mercado puede estar caro y propenso a una corrección.',
  };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function save(d) {
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
  }

  async function fetchData() {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), 15000) : 0;
    try {
      const r = await fetch(API, { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const pts = (j.data || [])
        .map((x) => ({ v: Number(x.value), t: Number(x.timestamp) * 1000 }))
        .filter((x) => Number.isFinite(x.v) && Number.isFinite(x.t))
        .sort((a, b) => b.t - a.t); // más reciente primero
      if (!pts.length) throw new Error('sin datos');
      const next = Number(j.data[0].time_until_update);
      return { pts, got: Date.now(), next: Number.isFinite(next) && next > 0 ? Date.now() + next * 1000 : 0 };
    } finally {
      if (t) clearTimeout(t);
    }
  }

  /* Medidor semicircular: 5 tramos de color y una aguja. */
  function gauge(v) {
    const cx = 110, cy = 104, r = 84, w = 18;
    const pt = (val, rad) => {
      const a = Math.PI * (1 - val / 100);
      return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)];
    };
    let from = 0;
    const arcs = ZONAS.map((z) => {
      const to = z.max === 100 ? 100 : z.max + 0.5;
      const [x1, y1] = pt(from + 0.6, r);
      const [x2, y2] = pt(to - 0.6, r);
      from = to;
      return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${z.color}" stroke-width="${w}" fill="none" opacity="${zona(v) === z ? 1 : 0.35}"/>`;
    }).join('');
    const [nx, ny] = pt(v, r - w / 2 - 6);
    return `<svg class="fg-gauge" viewBox="0 0 220 122" role="img" aria-label="Índice ${v} de 100: ${esc(zona(v).txt)}">
      ${arcs}
      <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="6" fill="currentColor"/>
      <text x="${cx - r - w / 2}" y="${cy + 16}" text-anchor="start" class="fg-tick">0 · miedo</text>
      <text x="${cx + r + w / 2}" y="${cy + 16}" text-anchor="end" class="fg-tick">100 · codicia</text>
    </svg>`;
  }

  /* Línea de los últimos 30 días con bandas de miedo (abajo) y codicia (arriba). */
  function spark(pts) {
    const s = pts.slice(0, DIAS_GRAF).reverse();
    if (s.length < 2) return '';
    const W = 300, H = 70, p = 4;
    const x = (i) => p + (i * (W - 2 * p)) / (s.length - 1);
    const y = (v) => p + ((100 - v) * (H - 2 * p)) / 100;
    const d = s.map((q, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(q.v).toFixed(1)).join('');
    const last = s[s.length - 1];
    return `<svg class="fg-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Índice en los últimos ${s.length} días">
      <rect x="0" y="${y(100)}" width="${W}" height="${y(75) - y(100)}" fill="#16a05a" opacity=".10"/>
      <rect x="0" y="${y(25)}" width="${W}" height="${y(0) - y(25)}" fill="#d6334a" opacity=".10"/>
      <rect x="0" y="${y(54)}" width="${W}" height="${y(47) - y(54)}" fill="#d9b310" opacity=".16"/>
      <line x1="0" x2="${W}" y1="${y(50)}" y2="${y(50)}" stroke="#b8960a" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>
      <path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>
      <path d="M${x(s.length - 1).toFixed(1)} ${y(last.v).toFixed(1)}h0" stroke="${zona(last.v).color}" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }

  function hace(pts, days) {
    const target = pts[0].t - days * DAY;
    let best = null;
    for (const q of pts) if (!best || Math.abs(q.t - target) < Math.abs(best.t - target)) best = q;
    return best && Math.abs(best.t - target) < DAY / 2 ? best : null;
  }

  /* Días seguidos (hasta hoy) en la misma zona que hoy. tope=true si la racha llega al inicio de los datos. */
  function racha(pts) {
    const z = zona(pts[0].v);
    let n = 0;
    while (n < pts.length && zona(pts[n].v) === z) n++;
    return { n, z, tope: n === pts.length };
  }
  /* Días seguidos (hasta hoy) por debajo de lo normal (menos de 47). */
  function bajoNormal(pts) {
    let n = 0;
    while (n < pts.length && pts[n].v < 47) n++;
    return { n, tope: n === pts.length };
  }

  const fecha = (t) => new Date(t).toLocaleDateString('es-EC', { day: 'numeric', month: 'short' });
  const hora = (t) => new Date(t).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });

  function render(sec, d, estado) {
    const body = sec.querySelector('.fg-body');
    const st = sec.querySelector('.fg-state');
    if (!d || !d.pts || !d.pts.length) {
      body.innerHTML = `<p class="muted fg-empty">${estado === 'error' ? 'No se pudo leer el índice (¿sin internet?). Se intentará de nuevo.' : 'Cargando el índice…'}</p>`;
      st.textContent = '';
      return;
    }
    const now = d.pts[0];
    const z = zona(now.v);
    sec.querySelector('.fg-mini').innerHTML = `<span class="fg-hoy">Hoy: </span><span style="color:${z.color}">${now.v}</span> · ${esc(z.txt)}`;
    const comp = [['Ayer', 1], ['Hace 7 días', 7], ['Hace 30 días', 30]].map(([l, n]) => {
      const q = hace(d.pts, n);
      if (!q) return '';
      const zz = zona(q.v);
      const diff = now.v - q.v;
      const ch = diff === 0 ? 'igual' : (diff > 0 ? '+' : '−') + Math.abs(diff);
      return `<div class="fg-cmp"><span class="fg-cmp-l">${l}</span><span class="fg-cmp-v"><b style="color:${zz.color}">${q.v}</b> ${esc(zz.txt)}</span><span class="fg-cmp-d muted">${ch}</span></div>`;
    }).join('');
    const ult = d.pts.slice(0, DIAS_GRAF);
    const vals = ult.map((q) => q.v);
    const r = racha(d.pts);
    const bn = bajoNormal(d.pts);
    const dias = (k) => (k.tope ? 'más de ' + (k.n - 1) : k.n) + (k.n === 1 ? ' día' : ' días');
    let estab;
    if (now.v >= 47 && now.v <= 54) estab = r.n >= 7 ? `<b>Se ve estable:</b> lleva ${dias(r)} en zona normal (47–54).` : `<b>Está en zona normal (47–54)</b> desde hace ${dias(r)}. Para hablar de estabilidad conviene que se mantenga ahí una o dos semanas.`;
    else if (now.v < 47) estab = `<b>Lleva ${dias(r)} seguidos en ${esc(r.z.txt.toLowerCase())}</b>` + (bn.n > r.n ? ` y ${dias(bn)} por debajo de lo normal.` : '.') + ` Lo normal es alrededor de <b>50</b> (zona 47–54); le faltan <b>${47 - now.v} puntos</b> para llegar. Primera señal de mejora: que pase de 25 y no vuelva a caer.`;
    else estab = `<b>Lleva ${dias(r)} seguidos en ${esc(r.z.txt.toLowerCase())}</b>, por encima de lo normal (zona 47–54, alrededor de 50).`;
    body.innerHTML = `
      <div class="fg-top">
        <div class="fg-dial">
          ${gauge(now.v)}
          <div class="fg-num"><b>${now.v}</b><span class="${z.cls}" style="color:${z.color}">${esc(z.txt)}</span></div>
        </div>
        <div class="fg-side">
          <p class="fg-read">${esc(LECTURA[z.cls])}</p>
          <p class="fg-estab">${estab}</p>
          <div class="fg-cmps">${comp}</div>
        </div>
      </div>
      <div class="fg-hist">
        <div class="fg-hist-h"><span>Últimos ${ult.length} días · <span class="fg-key">- - -</span> lo normal (50)</span><span class="muted">mín ${Math.min(...vals)} · máx ${Math.max(...vals)}</span></div>
        ${spark(d.pts)}
      </div>
      <details class="fg-help">
        <summary>¿Qué mide este índice?</summary>
        <p>Es el <b>Crypto Fear &amp; Greed Index</b> de alternative.me, el que citan los analistas. Resume el ánimo del mercado de bitcoin en un número de 0 a 100 combinando la volatilidad, el volumen y el impulso del precio, el tono en redes sociales, el peso de bitcoin frente a las demás monedas y las búsquedas en Google.</p>
        <p><b>0–24</b> miedo extremo · <b>25–46</b> miedo · <b>47–54</b> neutral · <b>55–75</b> codicia · <b>76–100</b> codicia extrema.</p>
        <p>Se suele usar «al revés»: miedo extremo como posible oportunidad de compra y codicia extrema como señal de cuidado. No predice el precio por sí solo.</p>
      </details>`;
    const parts = ['Dato del ' + fecha(now.t)];
    if (d.next && d.next > Date.now()) parts.push('próximo a las ' + hora(d.next));
    if (estado === 'error') parts.push('sin conexión: último dato guardado');
    st.textContent = parts.join(' · ');
  }

  function mount() {
    if (document.getElementById('sec-miedo')) return;
    const hero = document.querySelector('main .hero');
    if (!hero) return;
    const sec = document.createElement('section');
    sec.className = 'card fg-card';
    sec.id = 'sec-miedo';
    sec.setAttribute('aria-labelledby', 'miedo-title');
    sec.innerHTML = `<div class="card-h"><h2 id="miedo-title">Índice de miedo y codicia</h2><span class="sub fg-mini"></span><span class="sub fg-ayuda">Número bajo = miedo · número alto = codicia</span><span class="grow"></span><span class="sub fg-state"></span></div><div class="fg-body"></div>`;
    (document.getElementById('sec-proj') || hero).insertAdjacentElement('afterend', sec);

    let data = load();
    render(sec, data, 'cargando');
    let timer = 0;
    async function refresh() {
      clearTimeout(timer);
      try {
        data = await fetchData();
        save(data);
        render(sec, data, 'ok');
      } catch (e) {
        render(sec, data, 'error');
      }
      // Revisa de nuevo cuando sale el dato nuevo (o cada hora como máximo).
      const wait = data && data.next && data.next > Date.now() ? Math.min(data.next - Date.now() + 60000, HOUR) : HOUR;
      timer = setTimeout(refresh, wait);
    }
    const fresh = data && data.got && Date.now() - data.got < 30 * 60000 && (!data.next || data.next > Date.now());
    if (fresh) timer = setTimeout(refresh, Math.min(HOUR, data.next ? data.next - Date.now() + 60000 : HOUR));
    else refresh();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && data && data.next && data.next < Date.now()) refresh();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  CC.miedo = { zona, refresh: () => { const s = document.getElementById('sec-miedo'); if (s) { s.remove(); mount(); } } };
})(window.CC = window.CC || {});
