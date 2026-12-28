/* Pestaña «Velas»: gráfico de velas para trading con las marcas de la persona: soporte, resistencia y regla.
   Dibujo en js/velas-grafico.js, medidas en js/marcas.js (los dos vienen de la app Estudio BTC) y velas de js/api.js.
   Las marcas se guardan por moneda en este aparato; no toca los datos del portafolio.
   El gráfico trabaja con la hora del aparato: las velas se corren con OFF antes de dibujar y las marcas se guardan
   con la hora real. */
(function (CC) {
  'use strict';
  const { fmt, charts, market, store, study } = CC;
  const GR = window.EB && window.EB.grafico;
  const L = window.EB && window.EB.lineas;
  const main = document.querySelector('main');
  if (!main || !GR || !L || !market || !study) return;
  const esc = charts.esc;
  const isNum = fmt.isNum;
  const KEY = 'cc:velas:v1';
  const OFF = -new Date().getTimezoneOffset() * 60000;
  const DIA = 86400000;
  const MIN_VELAS = 20;
  const MAX_VELAS = 400;
  const NOMBRE = { soporte: 'Soporte', resistencia: 'Resistencia', regla: 'Regla' };
  const COLOR = { soporte: 'var(--up)', resistencia: 'var(--down)', regla: 'var(--accent)' };
  const AYUDA = {
    '': 'Soporte: el piso, donde el precio suele dejar de caer. Resistencia: el techo, donde suele dejar de subir. Regla: mide cuánto se movió el precio, en % y en cuántas velas.',
    soporte: 'Toca en el gráfico el piso donde el precio rebotó. La línea se pega sola a la punta de la vela más cercana.',
    resistencia: 'Toca en el gráfico el techo donde el precio se frenó. La línea se pega sola a la punta de la vela más cercana.',
    regla: 'Toca el punto de inicio y después el final (o arrastra de uno a otro).',
  };

  /* ---------- Lo guardado ---------- */
  const st = { sym: 'BTC', tf: '4h', marcas: {} };
  try {
    const g = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    if (typeof g.sym === 'string') st.sym = g.sym;
    if (study.TFS.some((t) => t.id === g.tf)) st.tf = g.tf;
    if (g.marcas && typeof g.marcas === 'object') for (const k of Object.keys(g.marcas)) st.marcas[k] = L.limpiar(g.marcas[k]);
  } catch (e) { /* sin guardado */ }
  function guardar() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* sin espacio */ } }
  const marcas = () => st.marcas[st.sym] || [];
  const monedas = () => ['BTC'].concat(store.tracked().filter((s) => s !== 'BTC' && !['USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD'].includes(s)));

  /* ---------- Página ---------- */
  const linea = (tipo) => '<i class="vl-m vl-m-' + tipo + '" aria-hidden="true"></i>';
  const vista = document.createElement('div');
  vista.id = 'view-velas';
  vista.innerHTML =
    '<section class="card" aria-labelledby="vl-title">' +
      '<div class="card-h"><h2 id="vl-title">Velas</h2><span class="vl-precio" id="vl-precio"></span><span class="grow"></span>' +
        '<div class="seg" id="vl-sym" role="group" aria-label="Moneda"></div>' +
        '<div class="seg" id="vl-tf" role="group" aria-label="Cuánto dura cada vela">' +
          study.TFS.map((t) => '<button type="button" data-tf="' + t.id + '">' + t.label + '</button>').join('') + '</div>' +
      '</div>' +
      '<div class="vl-b">' +
        '<div class="vl-barra"><div class="vl-herr" id="vl-herr" role="group" aria-label="Marcar en el gráfico">' +
          Object.keys(NOMBRE).map((k) => '<button type="button" class="btn sm" data-herr="' + k + '" aria-pressed="false">' + linea(k) + NOMBRE[k] + '</button>').join('') +
        '</div><div class="seg vl-zoom" id="vl-zoom" role="group" aria-label="Mover y acercar">' +
          '<button type="button" data-z="izq" aria-label="Ver antes" title="Ver antes">◀</button><button type="button" data-z="menos" aria-label="Alejar" title="Alejar: más velas">−</button>' +
          '<button type="button" data-z="mas" aria-label="Acercar" title="Acercar: menos velas">+</button><button type="button" data-z="der" aria-label="Ver después" title="Ver después">▶</button></div></div>' +
        '<p class="vl-ayuda" id="vl-ayuda" role="status"></p>' +
        '<p class="vl-vela" id="vl-vela"></p>' +
        '<div class="vl-lienzo" id="vl-lienzo"><canvas tabindex="0" role="img" aria-label="Gráfico de velas. Usa las flechas para recorrer las velas"></canvas><div class="fig-msg" id="vl-msg">Cargando las velas…</div></div>' +
        '<div class="vl-sug" id="vl-sug"></div>' +
        '<div class="vl-lista" id="vl-lista"></div>' +
      '</div></section>';
  main.appendChild(vista);
  const $ = (s) => vista.querySelector(s);
  const $$ = (s) => Array.from(vista.querySelectorAll(s));

  /* ---------- Datos ---------- */
  let todas = []; // velas con la hora corrida (OFF)
  let ventana = null; // { n, fin }: cuántas velas se ven y cuántas quedan ocultas a la derecha
  let pedido = 0;
  let cargadoEn = 0;
  let clave = '';
  let sugeridos = {};
  let herr = null;
  let borradas = null;
  const activa = () => document.body.dataset.view === 'velas' && !document.hidden;
  const porDefecto = () => (vista.clientWidth < 600 ? 60 : 120);
  const precioHoy = () => (todas.length ? todas[todas.length - 1].c : NaN);

  function mensaje(html) { const m = $('#vl-msg'); m.hidden = !html; m.innerHTML = html || ''; }

  async function cargar(forzar) {
    const k = st.sym + '|' + st.tf;
    const nueva = k !== clave;
    const mio = ++pedido;
    if (nueva) { todas = []; ventana = null; sugeridos = {}; clave = k; pintar(); mensaje('Cargando las velas…'); }
    cargadoEn = Date.now();
    try {
      const d = await market.candles(st.sym, st.tf, forzar, 790); // 1000 velas
      if (mio !== pedido) return;
      if (!d.list.length) { mensaje('No hay velas para ' + esc(st.sym) + '.'); return; }
      todas = d.list.map((c) => Object.assign({}, c, { t: c.t + OFF }));
      if (!ventana) ventana = { n: Math.min(porDefecto(), todas.length), fin: 0 };
      enVivo();
      sugerir();
      mensaje('');
      pintar();
    } catch (e) {
      if (mio !== pedido) return;
      if (!todas.length) mensaje('<div>No se pudieron cargar las velas.<br><button type="button" class="btn sm" data-reintentar>Intentar de nuevo</button></div>');
    }
  }
  /* Pone el precio en vivo en la vela en curso */
  function enVivo() {
    const q = market.quote(st.sym);
    const u = todas[todas.length - 1];
    if (!u || !q || !isNum(q.price) || q.price <= 0 || Date.now() - q.ts > 120000 || !(isNum(u.end) && u.end > Date.now())) return;
    u.c = q.price;
    if (q.price > u.h) u.h = q.price;
    if (q.price < u.l) u.l = q.price;
  }
  /* El soporte y la resistencia más cercanos que calcula la app (js/study.js) con las últimas 120 velas */
  function sugerir() {
    sugeridos = {};
    try {
      const r = study.analyze(todas.map((c) => Object.assign({}, c, { t: c.t - OFF })), { tf: st.tf, n: 120 });
      if (r && r.ok && r.levels) sugeridos = { soporte: r.levels.sup[0] && r.levels.sup[0].price, resistencia: r.levels.res[0] && r.levels.res[0].price };
    } catch (e) { /* sin sugerencias */ }
  }

  /* ---------- Gráfico ---------- */
  const visibles = () => { const f = todas.length - ventana.fin; return todas.slice(Math.max(0, f - ventana.n), f); };
  const corre = (q, s) => ({ t: q.t + s * OFF, p: q.p });
  function duracion(ms) {
    const m = Math.round(ms / 60000);
    if (m < 60) return m + ' min';
    if (m < 48 * 60) return Math.round(m / 60) + ' h';
    const d = Math.round(ms / DIA);
    if (d < 60) return d + ' días';
    if (d < 730) return Math.round(d / 30.44) + ' meses';
    return fmt.qty(Math.round(d / 36.525) / 10) + ' años';
  }
  function reglaTxt(a, b) {
    const m = L.medir(a, b);
    return fmt.pct(m.cambio) + ' · ' + (m.dif < 0 ? '−' : '+') + fmt.price(Math.abs(m.dif)) + ' · ' + duracion(m.hasta.t - m.desde.t);
  }
  /* Cartel de la regla: precio y %, velas y tiempo, volumen. Los puntos vienen con la hora corrida, como las velas. */
  function cartelRegla(a, b) {
    const m = L.medir(a, b);
    const t = [(m.dif < 0 ? '−' : '+') + fmt.price(Math.abs(m.dif)) + ' (' + fmt.pct(m.cambio) + ')'];
    const cual = (x) => { let i = -1; while (i + 1 < todas.length && todas[i + 1].t <= x) i++; return i; };
    const i = cual(m.desde.t);
    const j = cual(m.hasta.t);
    const tiempo = duracion(m.hasta.t - m.desde.t);
    if (i < 0) return t.concat(tiempo);
    t.push((j - i) + (j - i === 1 ? ' vela · ' : ' velas · ') + tiempo);
    const vol = todas.slice(i, j + 1).reduce((s, c) => s + (c.v > 0 ? c.v : 0), 0);
    if (vol > 0) t.push('Volumen ' + (vol >= 1e9 ? '$' + fmt.qty(Math.round(vol / 1e7) / 100) + ' mil M' : fmt.usdCompact(vol)));
    return t;
  }
  const graf = GR.velas($('canvas'), {
    fmtPrecio: (p) => CC.candles.pillPrice(p),
    fmtEje: (p) => CC.candles.pillPrice(p),
    fmtRegla: cartelRegla,
    onPunto: (q) => detalle(q && q.vela),
    onSeleccion(a, b) { // arrastrar con el mouse: acercar ese tramo
      const i = todas.indexOf(a);
      const j = todas.indexOf(b);
      const n = Math.max(MIN_VELAS, j - i + 1);
      ventana = { n, fin: Math.max(0, Math.min(todas.length - n, todas.length - 1 - j)) };
      pintar();
    },
    onLinea: (tipo, q, q2) => agregar(tipo === 'regla' ? { tipo, a: corre(q, -1), b: corre(q2, -1) } : { tipo, p: q.p }),
    onMoverLinea(id, parte, q) {
      st.marcas[st.sym] = marcas().map((l) => (l.id !== id ? l : Object.assign({}, l, { [parte]: parte === 'p' ? q.p : corre(q, -1) })));
      cambio();
    },
  });

  function detalle(c) {
    const el = $('#vl-vela');
    const v = c || todas[todas.length - 1];
    if (!v) { el.textContent = ''; return; }
    const ch = v.o > 0 ? v.c / v.o - 1 : NaN;
    const t = v.t - OFF;
    el.innerHTML = '<b>' + esc(c ? (st.tf === '1d' ? fmt.date(t) : st.tf === '1w' ? 'Semana del ' + fmt.date(t) : fmt.dateTime(t)) : 'Vela actual') + '</b> ' +
      [['Abrió', v.o], ['Máx', v.h], ['Mín', v.l], [c ? 'Cerró' : 'Ahora', v.c]].map(([n, p]) => '<span>' + n + ' ' + esc(fmt.price(p)) + '</span>').join(' ') +
      ' <span class="' + fmt.dir(ch, 0.00005) + '">' + esc(fmt.pct(ch)) + '</span>';
  }

  function pintar() {
    $$('#vl-tf button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === st.tf)));
    const ms = monedas();
    const cs = $('#vl-sym');
    cs.hidden = ms.length < 2;
    const firma = ms.join(',');
    if (cs.dataset.f !== firma) { cs.dataset.f = firma; cs.innerHTML = ms.map((s) => '<button type="button" data-sym="' + esc(s) + '">' + esc(s) + '</button>').join(''); }
    $$('#vl-sym button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sym === st.sym)));
    $('#vl-title').textContent = 'Velas de ' + st.sym;
    $('#vl-precio').textContent = todas.length ? fmt.price(precioHoy()) : '';
    if (todas.length) {
      graf.dibujar({
        velas: visibles(), tipo: 'velas', escala: 'lin', presion: false,
        lineas: marcas().map((l) => (l.tipo === 'regla' ? Object.assign({}, l, { a: corre(l.a, 1), b: corre(l.b, 1) }) : l)),
      });
      const z = $$('#vl-zoom button');
      z[0].disabled = ventana.fin + ventana.n >= todas.length;
      z[1].disabled = ventana.n >= Math.min(MAX_VELAS, todas.length);
      z[2].disabled = ventana.n <= MIN_VELAS;
      z[3].disabled = ventana.fin <= 0;
    }
    detalle(null);
    pintarSugeridos();
    pintarLista();
  }
  function pintarSugeridos() {
    const hay = ['soporte', 'resistencia'].filter((t) => isNum(sugeridos[t]) && !marcas().some((l) => l.tipo === t && Math.abs(l.p / sugeridos[t] - 1) < 0.001));
    const el = $('#vl-sug');
    el.hidden = !hay.length;
    el.innerHTML = '<span>La app ve cerca:</span>' + hay.map((t) => '<button type="button" class="btn sm" data-sug="' + t + '" title="Ponerla en el gráfico">' + linea(t) + NOMBRE[t] + ' ' + esc(fmt.price(sugeridos[t])) + ' <b>+ Poner</b></button>').join('');
  }
  function pintarLista() {
    const el = $('#vl-lista');
    const hoy = precioHoy();
    const xs = marcas();
    el.hidden = !xs.length || !isNum(hoy);
    if (el.hidden) { el.innerHTML = ''; return; }
    const orden = xs.filter((l) => l.tipo !== 'regla').sort((p, q) => q.p - p.p).concat(xs.filter((l) => l.tipo === 'regla'));
    const texto = (l) => {
      if (l.tipo === 'regla') {
        const m = L.medir(l.a, l.b);
        return '<b>Regla: ' + esc(reglaTxt(l.a, l.b)) + '</b> · de ' + esc(fmt.price(m.desde.p)) + ' a ' + esc(fmt.price(m.hasta.p));
      }
      const e = L.estado(l, hoy);
      const d = esc(fmt.pct(e.dist, { sign: false }));
      const s = l.tipo === 'soporte';
      return '<b>' + NOMBRE[l.tipo] + ' en ' + esc(fmt.price(l.p)) + '</b> · ' + (e.roto
        ? (s ? 'roto: el precio está ' + d + ' por debajo' : 'superada: el precio está ' + d + ' por encima')
        : 'está ' + d + (s ? ' por debajo' : ' por encima') + ' del precio de ahora');
    };
    el.innerHTML = orden.map((l) => '<div class="vl-item">' + linea(l.tipo) + '<span>' + texto(l) + '</span><button type="button" data-borrar="' + l.id + '" aria-label="Borrar esta marca" title="Borrar">×</button></div>').join('') +
      (xs.length > 1 ? '<div class="vl-pie"><button type="button" class="btn sm" data-borrar="todas">Borrar todas</button></div>' : '');
  }

  /* ---------- Marcas ---------- */
  function aviso(txt, deshacer) {
    $('#vl-ayuda').textContent = txt;
    if (!deshacer) borradas = null;
    else $('#vl-ayuda').insertAdjacentHTML('beforeend', ' <button type="button" class="link-btn" data-deshacer>Deshacer</button>');
  }
  function herramienta(h) {
    if (h && marcas().length >= L.MAX) { aviso('Ya hay ' + L.MAX + ' marcas: borra alguna para poner otra.'); return; }
    herr = h || null;
    if (herr) graf.soltar();
    graf.herramienta(herr);
    $$('#vl-herr button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.herr === herr)));
    aviso(AYUDA[herr || '']);
  }
  function cambio() { guardar(); pintar(); }
  function agregar(l) {
    herramienta(null);
    if (marcas().length >= L.MAX) { aviso('Ya hay ' + L.MAX + ' marcas: borra alguna para poner otra.'); return; }
    st.marcas[st.sym] = L.limpiar(marcas().concat([l]));
    aviso(l.tipo === 'regla' ? 'Listo: regla puesta. Arrastra una de sus esquinas para ajustarla.' : 'Listo: ' + NOMBRE[l.tipo].toLowerCase() + ' en ' + fmt.price(l.p) + '. Arrastra la línea para moverla.');
    cambio();
  }

  vista.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.herr) herramienta(herr === d.herr ? null : d.herr);
    else if (d.tf || d.sym) {
      if (d.tf) st.tf = d.tf; else st.sym = d.sym;
      guardar();
      herramienta(null);
      graf.soltar();
      cargar();
    } else if (d.sug) agregar({ tipo: d.sug, p: sugeridos[d.sug] });
    else if (d.borrar) {
      const antes = marcas();
      st.marcas[st.sym] = d.borrar === 'todas' ? [] : antes.filter((l) => String(l.id) !== d.borrar);
      aviso(d.borrar === 'todas' ? 'Borré todas las marcas.' : 'Borré la marca.', true);
      borradas = { sym: st.sym, xs: antes };
      cambio();
    } else if (d.deshacer != null && borradas) {
      st.marcas[borradas.sym] = borradas.xs;
      herramienta(null);
      cambio();
    } else if (d.reintentar != null) { clave = ''; cargar(true); } else if (d.z && ventana) {
      const T = todas.length;
      const paso = Math.max(1, Math.round(ventana.n / 3));
      if (d.z === 'menos') ventana.n = Math.min(MAX_VELAS, T, Math.round(ventana.n * 1.6));
      if (d.z === 'mas') ventana.n = Math.max(Math.min(MIN_VELAS, T), Math.round(ventana.n / 1.6));
      if (d.z === 'izq') ventana.fin += paso;
      if (d.z === 'der') ventana.fin -= paso;
      ventana.fin = Math.max(0, Math.min(T - ventana.n, ventana.fin));
      graf.soltar();
      pintar();
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && herr) herramienta(null); });

  /* ---------- Actualización ---------- */
  let raf = 0;
  const redibujar = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (activa() && todas.length) pintar(); }); };
  if (typeof ResizeObserver === 'function') new ResizeObserver(redibujar).observe($('#vl-lienzo'));
  new MutationObserver(redibujar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  let quieto = true; // no se repinta mientras hay un dedo o el mouse apretado sobre el gráfico
  $('canvas').addEventListener('pointerdown', () => { quieto = false; });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => { quieto = true; });
  function entrar() {
    if (!activa()) return;
    if (!monedas().includes(st.sym)) st.sym = 'BTC';
    if (clave !== st.sym + '|' + st.tf || Date.now() - cargadoEn > 60000) cargar();
    else redibujar();
  }
  setInterval(() => {
    if (!activa() || herr || !quieto) return;
    if (Date.now() - cargadoEn > 60000) { cargar(true); return; }
    if (!todas.length) return;
    enVivo();
    pintar();
  }, 5000);
  window.addEventListener('cc:vista', entrar);
  document.addEventListener('visibilitychange', entrar);
  const rb = document.getElementById('btn-refresh');
  if (rb) rb.addEventListener('click', () => { if (activa()) cargar(true); });

  aviso(AYUDA['']);
  entrar();
  CC.velas = { graf, get estado() { return st; } };
})(window.CC = window.CC || {});
