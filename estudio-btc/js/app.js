/* Estudio BTC · la pantalla: carga la historia, la completa en vivo, arma los controles, dibuja y hace escribir al
   analista. Todo responde al mismo periodo; los inversionistas tienen sus propias fechas. */
(function () {
  'use strict';
  const { analisis: A, analista: AN, eventos: E, fmt: F, grafico: GR, rentabilidad: R } = window.EB;
  const DIA = A.DIA;
  const $ = (s) => document.querySelector(s);
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const CLAVE = 'estudio-btc:v1';
  const MAX_INV = 5;
  const REST = ['https://data-api.binance.vision', 'https://api.binance.com'];
  const INICIO = A.dia('2010-07-17');
  const reducido = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const punteroFino = !!(window.matchMedia && matchMedia('(pointer: fine)').matches);

  const POR_DEFECTO = {
    a: '2010-07-17', b: 'hoy', tf: 'auto', escala: 'auto', umbral: 'auto', estilo: 'en', vista: 'estudio', tasa: 0.04,
    capas: { tramos: true, marcas: true, hechos: true, m200s: true, m200d: false, inv: true },
    inv: [
      { n: 1, entrada: '2017-12-17', monto: 1000, hasta: '' },
      { n: 2, entrada: '2020-03-12', monto: 1000, hasta: '' },
      { n: 3, entrada: '2021-11-10', monto: 1000, hasta: '' },
      { n: 4, entrada: '2025-10-06', monto: 1000, hasta: '' },
    ],
  };

  let st = cargarEstado();
  F.setStyle(st.estilo);
  let archivo = null;
  let todas = [];
  let est = null;
  let fuenteVivo = null;
  let resaltado = null;
  let filaActiva = null;
  let velaFija = null;
  const intra = new Map();
  const pidiendo = new Set();
  const fallidos = new Set();

  /* ---------- Estado guardado ---------- */
  function cargarEstado() {
    const d = JSON.parse(JSON.stringify(POR_DEFECTO));
    let s = null;
    try { s = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') return d;
    const o = Object.assign(d, s);
    o.capas = Object.assign({}, POR_DEFECTO.capas, s.capas || {});
    if (!Array.isArray(o.inv)) o.inv = JSON.parse(JSON.stringify(POR_DEFECTO.inv));
    o.inv = o.inv.filter((q) => q && isNum(+q.n) && +q.n >= 1 && +q.n <= MAX_INV).slice(0, MAX_INV);
    if (!isNum(o.tasa) || o.tasa < 0 || o.tasa > 1) o.tasa = POR_DEFECTO.tasa;
    if (o.vista !== 'rent') o.vista = 'estudio';
    return o;
  }
  function guardarEstado() { try { localStorage.setItem(CLAVE, JSON.stringify(st)); } catch (e) { /* sin almacenamiento */ } }

  /* ---------- Periodo ---------- */
  const ultimoDia = () => (todas.length ? todas[todas.length - 1].t : Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  const redondeaDia = (t) => Math.round(t / DIA) * DIA;
  function periodo() {
    const ult = ultimoDia();
    let a = A.dia(st.a);
    let b = st.b === 'hoy' ? ult : A.dia(st.b);
    if (!isNum(a) || a < INICIO) a = INICIO;
    if (!isNum(b) || b > ult) b = ult;
    if (a > ult) a = ult;
    if (b < a) b = a;
    return { a, b };
  }
  function ponerPeriodo(a, b, op) {
    const ult = ultimoDia();
    a = Math.max(INICIO, Math.min(redondeaDia(a), ult));
    b = Math.max(a, Math.min(redondeaDia(b), ult));
    st.a = F.iso(a);
    st.b = b >= ult ? 'hoy' : F.iso(b);
    if (op && op.tf) st.tf = op.tf;
    resaltado = null;
    filaActiva = null;
    soltarVela();
    recalcular();
  }
  function soltarVela() {
    velaFija = null;
    if (grafVelas) grafVelas.soltar();
    $('#tipVelas').hidden = true;
  }
  function mover(dir) {
    const { a, b } = periodo();
    const ult = ultimoDia();
    const span = b - a;
    let na = a + (dir * span) / 2;
    let nb = b + (dir * span) / 2;
    if (nb > ult) { na -= nb - ult; nb = ult; }
    if (na < INICIO) { nb += INICIO - na; na = INICIO; }
    ponerPeriodo(na, nb);
  }
  function zoom(f) {
    const { a, b } = periodo();
    const ult = ultimoDia();
    const c = (a + b) / 2;
    const span = Math.max(2 * DIA, (b - a) * f);
    let na = c - span / 2;
    let nb = c + span / 2;
    if (nb > ult) { na -= nb - ult; nb = ult; }
    if (na < INICIO) { nb = Math.min(ult, nb + INICIO - na); na = INICIO; }
    ponerPeriodo(na, nb);
  }

  /* ---------- Red ---------- */
  async function traer(url, ms) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms || 12000);
    try {
      const r = await fetch(url, { signal: c.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  /* Pide de a 1.000 días (el máximo de cada pedido) hasta llegar a hoy, por si el archivo quedó muy atrás.
     pedir(desde) → velas desde ese día; falla si el primer pedido falla (un pedido siguiente que falle corta ahí). */
  async function porTandas(pedir, desde) {
    let todo = [];
    let t = desde;
    for (let k = 0; k < 20; k++) {
      let v;
      try { v = await pedir(t); } catch (e) { if (k === 0) throw e; break; }
      todo = todo.concat(v);
      if (v.length < 1000) break;
      t = v[v.length - 1].t + DIA;
    }
    return todo;
  }
  /* Completa desde el día siguiente al archivo hasta hoy (la vela de hoy queda marcada «en curso»). */
  async function completarEnVivo() {
    const desde = archivo.hasta + DIA;
    let v = null;
    let fuente = null;
    for (const base of REST) {
      try {
        v = await porTandas(async (t) => A.desdeBinance(await traer(base + '/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&startTime=' + t), Date.now()), desde);
        fuente = 'Binance';
        break;
      } catch (e) { v = null; }
    }
    if (!v) {
      try {
        v = await porTandas(async (t) => A.desdeBitstamp(await traer('https://www.bitstamp.net/api/v2/ohlc/btcusd/?step=86400&limit=1000&start=' + Math.floor(t / 1000)), Date.now(), DIA), desde);
        fuente = 'Bitstamp';
      } catch (e) { v = null; }
    }
    if (!v) return false;
    todas = A.unir(archivo.velas, v.filter((x) => x.t >= desde));
    fuenteVivo = fuente;
    return true;
  }
  const claveIntra = (tf, a, b) => tf + '|' + a + '|' + b;
  async function pedirIntradia(tf, a, b) {
    const k = claveIntra(tf, a, b);
    if (pidiendo.has(k)) return;
    pidiendo.add(k);
    const fin = Math.min(b + DIA, Date.now() + A.TF[tf].ms);
    let v = null;
    for (const base of REST) {
      try {
        v = A.desdeBinance(await traer(base + '/api/v3/klines?symbol=BTCUSDT&interval=' + tf + '&limit=1000&startTime=' + a + '&endTime=' + (fin - 1)), Date.now());
        if (v.length) break;
      } catch (e) { v = null; }
    }
    pidiendo.delete(k);
    if (v && v.length) intra.set(k, v); else fallidos.add(k);
    const p = periodo();
    if (p.a === a && p.b === b) recalcular({ silencioso: true });
  }
  function pintarVivo(ok) {
    const el = $('#vivo');
    const u = todas[todas.length - 1];
    if (!u) return;
    if (ok && u.vivo) {
      el.dataset.estado = 'vivo';
      $('#vivoTxt').innerHTML = 'BTC <b>' + F.price(u.c) + '</b> · en vivo';
      el.title = 'Precio de ' + fuenteVivo + '; se actualiza cada 2 minutos mientras la página está abierta.';
    } else if (ok) {
      el.dataset.estado = 'vivo';
      $('#vivoTxt').innerHTML = 'BTC <b>' + F.price(u.c) + '</b> · cierre del ' + F.fecha(u.t, 'corta');
      el.title = 'Datos de ' + fuenteVivo;
    } else {
      el.dataset.estado = 'error';
      $('#vivoTxt').innerHTML = 'Sin conexión · datos hasta el ' + F.fecha(u.t, 'corta');
      el.title = 'No pude completar los últimos días; muestro la historia guardada.';
    }
    $('#pieDatos').textContent = 'Datos: Mt. Gox (vía bitcoinity, 2010–2013), Bitstamp (2013–2017) y Binance (desde 2017)' + (ok ? ', completados en vivo con ' + fuenteVivo : '') + '. Historia guardada hasta el ' + F.fecha(archivo.hasta, 'corta') + '. Fechas en hora UTC.';
  }

  /* ---------- Controles fijos ---------- */
  const VELAS = [['auto', 'Auto', 'Elige la vela según el largo del periodo'], ['1h', '1 h', 'Velas de 1 hora (periodos de hasta 41 días, desde agosto de 2017)'], ['4h', '4 h', 'Velas de 4 horas (periodos de hasta 166 días, desde agosto de 2017)'], ['1d', 'Día', 'Una vela por día'], ['1w', 'Semana', 'Una vela por semana (de lunes a domingo)'], ['1M', 'Mes', 'Una vela por mes']];
  const ESCALAS = [['auto', 'Auto', 'Logarítmica cuando el precio se mueve mucho'], ['log', 'Log', 'Logarítmica: el mismo % de subida ocupa lo mismo en cualquier precio'], ['lin', 'Lineal', 'Lineal: la misma cantidad de dólares ocupa lo mismo']];
  const CAPAS = [
    ['tramos', 'Tramos de subida y caída', '<span class="muestra linea" style="border-color: var(--ink-2)"></span>'],
    ['marcas', 'Velas extremas', '<span class="muestra tri"></span><span class="muestra tri abajo"></span>'],
    ['hechos', 'Hechos históricos', '<span class="muestra punto" style="background: var(--ink-2)"></span>'],
    ['m200s', 'Media de 200 semanas', '<span class="muestra linea" style="border-color: var(--media-200s)"></span>'],
    ['m200d', 'Media de 200 días', '<span class="muestra linea punteada" style="border-color: var(--ink-3)"></span>'],
    ['inv', 'Inversionistas', '<span class="muestra punto" style="background: var(--inv-1)"></span>'],
  ];

  function armarControles() {
    $('#segVela').innerHTML = VELAS.map(([id, t, tt]) => '<button type="button" data-tf="' + id + '" title="' + esc(tt) + '">' + esc(t) + '</button>').join('');
    $('#segEscala').innerHTML = ESCALAS.map(([id, t, tt]) => '<button type="button" data-escala="' + id + '" title="' + esc(tt) + '">' + esc(t) + '</button>').join('');
    $('#capas').innerHTML = '<span><span class="muestra vela" style="background: var(--up)"></span>&nbsp;Sube</span><span><span class="muestra vela" style="background: var(--down)"></span>&nbsp;Baja</span><span><span class="muestra linea" style="width: 0; height: 14px; border: 0; border-left: 2px dashed var(--ink-2)"></span>&nbsp;Halving</span>' +
      CAPAS.map(([id, t, m]) => '<label><input type="checkbox" data-capa="' + id + '"' + (st.capas[id] ? ' checked' : '') + '>' + m + esc(t) + '</label>').join('');
    $('#segVela').addEventListener('click', (e) => { const b = e.target.closest('button[data-tf]'); if (!b || b.disabled) return; st.tf = b.dataset.tf; soltarVela(); recalcular(); });
    $('#segEscala').addEventListener('click', (e) => { const b = e.target.closest('button[data-escala]'); if (!b) return; st.escala = b.dataset.escala; pintarSeg(); pintarVelas(); guardarEstado(); });
    $('#capas').addEventListener('change', (e) => { const c = e.target.closest('input[data-capa]'); if (!c) return; st.capas[c.dataset.capa] = c.checked; pintarVelas(); guardarEstado(); });
    document.querySelectorAll('[data-mover]').forEach((b) => b.addEventListener('click', () => mover(+b.dataset.mover)));
    document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => zoom(+b.dataset.zoom)));
    $('#fDesde').addEventListener('change', () => { const a = A.dia($('#fDesde').value); if (isNum(a)) ponerPeriodo(a, periodo().b); });
    $('#fHasta').addEventListener('change', () => { const b = A.dia($('#fHasta').value); if (isNum(b)) ponerPeriodo(Math.min(periodo().a, b), b); });
    $('#atajos').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]');
      if (!b) return;
      ponerPeriodo(+b.dataset.a, +b.dataset.b);
    });
    $('#atajos').addEventListener('change', (e) => {
      if (e.target.id !== 'selAnio' || !e.target.value) return;
      const y = +e.target.value;
      ponerPeriodo(Date.UTC(y, 0, 1), Date.UTC(y, 11, 31));
    });
    $('#selUmbral').addEventListener('change', (e) => { st.umbral = e.target.value; recalcular(); });
    $('#selEstilo').value = st.estilo;
    $('#selEstilo').addEventListener('change', (e) => { st.estilo = e.target.value; F.setStyle(st.estilo); recalcular({ silencioso: true }); pintarListaInv(); pintarVivo(!!fuenteVivo); });
    $('#btnTema').addEventListener('click', () => {
      const actual = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const nuevo = actual === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', nuevo);
      try { localStorage.setItem('estudio-btc:tema', nuevo); } catch (e) { /* sin almacenamiento */ }
      redibujar();
    });
    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redibujar);
    // Inversionistas
    $('#btnAgregarInv').addEventListener('click', () => agregarInv(periodo().a));
    $('#atajosInv').addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (b && !b.disabled) agregarInv(+b.dataset.t); });
    const lista = $('#listaInv');
    lista.addEventListener('change', (e) => { const i = e.target.closest('input[data-k]'); if (i && i.dataset.k !== 'monto') cambiarInv(i); });
    let tMonto = 0;
    lista.addEventListener('input', (e) => { const i = e.target.closest('input[data-k="monto"]'); if (!i) return; clearTimeout(tMonto); tMonto = setTimeout(() => cambiarInv(i), 450); });
    lista.addEventListener('click', (e) => { const b = e.target.closest('button[data-quitar]'); if (b) quitarInv(+b.dataset.quitar); });
    // Tablas que resaltan en el gráfico
    for (const id of ['#tablaSubidas', '#tablaCaidas', '#tablaVelasSube', '#tablaVelasBaja']) {
      $(id).addEventListener('click', (e) => {
        const tr = e.target.closest('tr[data-r]');
        if (!tr) return;
        const clave = id + tr.dataset.r;
        if (filaActiva === clave) { resaltado = null; filaActiva = null; } else { resaltado = JSON.parse(tr.dataset.r); filaActiva = clave; }
        document.querySelectorAll('tr.activa').forEach((x) => x.classList.remove('activa'));
        if (filaActiva) tr.classList.add('activa');
        pintarVelas();
        if (resaltado) $('#secGrafico').scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'nearest' });
      });
    }
    $('#detTablaVelas').addEventListener('toggle', () => { if ($('#detTablaVelas').open) pintarTablaVelas(); });
    // El analista
    $('#btnTodo').addEventListener('click', mostrarTodo);
    $('#btnCopiar').addEventListener('click', copiarInforme);
    $('#anIndice').addEventListener('click', (e) => {
      const a = e.target.closest('a[data-sec]');
      if (!a) return;
      e.preventDefault();
      if (escritura) mostrarTodo();
      const sec = document.getElementById('an-' + a.dataset.sec);
      const cont = $('#anTexto');
      if (!sec) return;
      if (cont.scrollHeight > cont.clientHeight + 4) cont.scrollTo({ top: sec.offsetTop - cont.offsetTop - 4, behavior: reducido ? 'auto' : 'smooth' });
      else sec.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
    });
    // Pestañas
    const tabs = $('.vistas');
    tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-vista]'); if (b) ponerVista(b.dataset.vista); });
    tabs.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const i = VISTAS.indexOf(st.vista);
      const v = VISTAS[(i + (e.key === 'ArrowRight' ? 1 : -1) + VISTAS.length) % VISTAS.length];
      ponerVista(v);
      tabs.querySelector('[data-vista="' + v + '"]').focus();
    });
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-ir]'); if (b) { e.preventDefault(); ponerVista(b.dataset.ir); } });
    window.addEventListener('hashchange', () => { const v = vistaDeHash(); if (v && v !== st.vista) ponerVista(v); });
    // Rentabilidad: la tasa anual del banco (interés compuesto mensual)
    const tasa = $('#tasaDep');
    tasa.value = R.tasaTxt(st.tasa).replace(/\s?%$/, '');
    pintarTasaEq();
    let tTasa = 0;
    tasa.addEventListener('input', () => { clearTimeout(tTasa); tTasa = setTimeout(leerTasa, 450); });
    tasa.addEventListener('change', () => { clearTimeout(tTasa); leerTasa(); });
    $('#btnCopiarRent').addEventListener('click', copiarRent);
    // Redibujar al cambiar el tamaño
    let rz = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(rz); rz = requestAnimationFrame(redibujar); });
    ro.observe($('#cvVelas').parentElement);
    ro.observe($('#cvInv').parentElement);
    ro.observe($('#lienzoBarras'));
    ro.observe($('#minis'));
  }

  function pintarSeg() {
    const { a, b } = periodo();
    document.querySelectorAll('#segVela button').forEach((x) => {
      const tf = x.dataset.tf;
      x.setAttribute('aria-pressed', String(st.tf === tf));
      x.disabled = !!(A.TF[tf] && A.TF[tf].intradia && !A.intradiaPosible(tf, a, b));
    });
    document.querySelectorAll('#segEscala button').forEach((x) => x.setAttribute('aria-pressed', String(st.escala === x.dataset.escala)));
  }

  function pintarAtajos() {
    const ult = ultimoDia();
    const { a, b } = periodo();
    const ctx = A.contexto(todas, ult, []);
    const lista = [{ txt: 'Todo', a: INICIO, b: ult, titulo: 'Desde el 17 de julio de 2010 hasta hoy' }];
    for (const e of E.eras(ult)) {
      const y0 = new Date(e.a).getUTCFullYear();
      lista.push({ txt: y0 + '–' + (e.b >= ult ? 'hoy' : new Date(e.b).getUTCFullYear()), a: e.a, b: Math.min(e.b, ult), titulo: e.nombre });
    }
    lista.push({ txt: 'Último año', a: ult - 365 * DIA, b: ult });
    lista.push({ txt: '6 meses', a: ult - 182 * DIA, b: ult });
    lista.push({ txt: '3 meses', a: ult - 91 * DIA, b: ult });
    lista.push({ txt: '1 mes', a: ult - 30 * DIA, b: ult });
    if (ctx) lista.push({ txt: 'Desde el máximo histórico', a: ctx.ath.t, b: ult, titulo: 'Desde el ' + F.fecha(ctx.ath.t, 'larga') + ' (cierre de ' + F.price(ctx.ath.v) + ')' });
    const y1 = new Date(ult).getUTCFullYear();
    let anios = '<option value="">Un año…</option>';
    for (let y = y1; y >= 2010; y--) anios += '<option value="' + y + '"' + (a === Date.UTC(y, 0, 1) && (b === Date.UTC(y, 11, 31) || (y === y1 && b === ult)) ? ' selected' : '') + '>' + y + '</option>';
    $('#atajos').innerHTML = lista.map((x) => '<button type="button" class="chip" data-a="' + x.a + '" data-b="' + x.b + '" aria-pressed="' + (x.a === a && x.b === b) + '"' + (x.titulo ? ' title="' + esc(x.titulo) + '"' : '') + '>' + esc(x.txt) + '</button>').join('') +
      '<span class="chip"><select id="selAnio" aria-label="Estudiar un año">' + anios + '</select></span>';
  }

  function pintarFiltros(a, b) {
    const ult = ultimoDia();
    for (const id of ['#fDesde', '#fHasta']) { const i = $(id); i.min = '2010-07-17'; i.max = F.iso(ult); }
    $('#fDesde').value = F.iso(a);
    $('#fHasta').value = F.iso(b);
    const dias = Math.round((b - a) / DIA) + 1;
    $('#periodoTxt').innerHTML = 'Estudiando del <b>' + esc(F.fecha(a, 'larga')) + '</b> al <b>' + esc(F.fecha(b, 'larga')) + '</b>' + (b === ult && todas[todas.length - 1].vivo ? ' (hoy)' : '') + ' · ' + esc(F.duracion(dias)) + ' · velas de ' + esc(nombreTf(est.tf));
    pintarAtajos();
    pintarSeg();
  }
  const nombreTf = (tf) => ({ '1h': '1 hora', '4h': '4 horas', '1d': '1 día', '1w': '1 semana', '1M': '1 mes' })[tf] || tf;

  /* ---------- Cálculo y dibujo ---------- */
  let grafVelas = null;
  let grafInv = null;

  function recalcular(op) {
    if (!todas.length) return;
    const o = op || {};
    const { a, b } = periodo();
    const dias = Math.round((b - a) / DIA) + 1;
    let tf = st.tf === 'auto' ? A.tfAuto(dias, a >= A.INICIO_BINANCE) : st.tf;
    let velasTf = null;
    let notaTf = '';
    if (A.TF[tf] && A.TF[tf].intradia) {
      const k = claveIntra(tf, a, b);
      if (!A.intradiaPosible(tf, a, b)) { notaTf = 'Las velas de ' + A.TF[tf].corto + ' solo están para periodos cortos desde agosto de 2017; muestro días.'; tf = '1d'; }
      else if (fallidos.has(k)) { notaTf = 'No pude traer las velas de ' + A.TF[tf].corto + '; muestro días.'; tf = '1d'; }
      else {
        velasTf = intra.get(k) || null;
        if (!velasTf) { pedirIntradia(tf, a, b); notaTf = 'Cargando velas de ' + A.TF[tf].corto + '…'; tf = '1d'; }
      }
    }
    const nuevo = AN.estudiar(todas, { a, b, tf, velasTf, umbral: st.umbral === 'auto' ? 'auto' : +st.umbral / 100, inversionistas: invParaEstudio() });
    if (!nuevo) return;
    est = nuevo;
    est.notaTf = notaTf;
    pintarFiltros(a, b);
    pintarKpis();
    pintarVelas();
    pintarHechos();
    if ($('#detTablaVelas').open) pintarTablaVelas();
    pintarInv();
    pintarMovs();
    pintarCoh();
    pintarHist();
    escribirAnalista(!!o.silencioso);
    pintarRent();
    guardarEstado();
  }
  function redibujar() {
    if (!est) return;
    if (st.vista === 'rent') { redibujarRent(); return; }
    pintarVelas();
    pintarInvGrafico();
  }

  const cp = (x, d) => '<span class="' + (x > 0.00005 ? 'sube' : x < -0.00005 ? 'baja' : '') + '">' + F.pctS(x, d) + '</span>';
  function calor(x) {
    if (!isNum(x) || Math.abs(x) < 0.005) return '';
    const f = x > 0 ? Math.min(1, Math.log1p(x) / Math.log(11)) : Math.min(1, -x);
    return 'background: color-mix(in srgb, var(' + (x > 0 ? '--up' : '--down') + ') ' + Math.round(8 + 32 * Math.sqrt(f)) + '%, transparent)';
  }
  const fechaSegun = (t, dias) => F.fecha(t, dias > 500 ? 'mes' : 'corta');

  function pintarKpis() {
    const r = est.res;
    const h = est.ctxHoy;
    /* Una cifra; si es muy larga, letra más chica. «titulo» va en el globo al pasar el mouse. */
    const k = (et, v, s, cls, titulo) => {
      const largo = v.replace(/<[^>]+>/g, '').length > 10;
      return '<div class="kpi' + (cls ? ' ' + cls : '') + '"' + (titulo ? ' title="' + esc(titulo) + '"' : '') + '><div class="et">' + esc(et) + '</div><div class="v' + (largo ? ' largo' : '') + '">' + v + '</div><div class="s">' + esc(s) + '</div></div>';
    };
    const flecha = (x) => '<span class="flecha ' + (x >= 0 ? 'sube' : 'baja') + '" aria-hidden="true">' + (x >= 0 ? '▲' : '▼') + '</span>';
    /* Subidas enormes (más de +9,900%) se leen mejor como «×963 mil» que como «+96,307,454%». */
    const enorme = (x) => x >= 99;
    const cifra = (x) => (enorme(x) ? F.vecesCorto(1 + x) : F.pctS(x));
    const t = [];
    t.push(k('Cambio en el periodo', flecha(r.cambio) + esc(cifra(r.cambio)), F.price(r.ini) + ' → ' + F.price(r.fin) + (enorme(r.cambio) ? ' (' + F.pctS(r.cambio) + ')' : ''), 'hero'));
    /* Precio más alto y más bajo: lo que llegó a tocar dentro del día (máximo y mínimo de la vela), no el cierre. */
    t.push(k('Precio más alto', esc(F.price(r.max.v)), F.fecha(r.max.t, 'corta') + ' · máximo del día', '', 'El precio más alto que llegó a tocar dentro de un día del periodo (no el cierre)'));
    t.push(k('Precio más bajo', esc(F.price(r.min.v)), F.fecha(r.min.t, 'corta') + ' · mínimo del día', '', 'El precio más bajo que llegó a tocar dentro de un día del periodo (no el cierre)'));
    t.push(k('Mayor caída', r.caida ? esc(F.pctS(r.caida.pct)) : '—', r.caida ? fechaSegun(r.caida.desde.t, r.dias) + ' → ' + fechaSegun(r.caida.hasta.t, r.dias) : 'no hubo caídas'));
    t.push(k('Mayor subida', r.subida ? esc(cifra(r.subida.pct)) : '—', r.subida ? fechaSegun(r.subida.desde.t, r.dias) + ' → ' + fechaSegun(r.subida.hasta.t, r.dias) : 'no hubo subidas', '', r.subida && enorme(r.subida.pct) ? F.pctS(r.subida.pct) : ''));
    t.push(k('Volatilidad anual', isNum(r.vol) ? esc(F.pct(r.vol, 0)) : '—', F.pct(r.arriba / r.n, 0) + ' de los días al alza'));
    // La distancia al máximo histórico se mide con precios de cierre (el récord de cierre, no el máximo del día)
    if (h) t.push(k('Hoy', esc(F.price(h.precio)), h.dd > -0.0001 ? 'en su cierre récord' : F.pctS(h.dd) + ' desde el cierre récord de ' + F.price(h.ath.v) + ' (' + F.fecha(h.ath.t, 'corta') + ')', '', 'Comparado con el cierre diario más alto de la historia; el máximo tocado dentro del día fue ' + F.price(h.ath.h) + ' (' + F.fecha(h.ath.ht, 'corta') + ')'));
    $('#kpis').innerHTML = t.join('');
  }

  function marcasInv() {
    const intradia = A.TF[est.tf] && A.TF[est.tf].intradia;
    return est.inversionistas.filter((x) => x.sim).map((x) => ({
      n: x.n,
      entrada: { t: intradia ? x.sim.a + DIA - 1 : x.sim.a, precio: x.precio },
      hasta: x.sim.alDia ? null : { t: intradia ? x.sim.b + DIA - 1 : x.sim.b, precio: x.sim.fin.precio },
    }));
  }
  function pintarVelas() {
    const v = est.velas;
    const medias = [];
    const media = (n) => v.map((x) => A.media(todas, A.idxHasta(todas, x.ultimo != null ? x.ultimo : x.t), n));
    if (st.capas.m200s) medias.push({ color: 'm200s', valores: media(1400) });
    if (st.capas.m200d) medias.push({ color: 'm200d', valores: media(200) });
    let tramos = null;
    if (st.capas.tramos) {
      const rot = new Map();
      est.mayores.subidas.slice(0, 3).forEach((x, k) => rot.set(x, '▲' + (k + 1)));
      est.mayores.caidas.slice(0, 3).forEach((x, k) => rot.set(x, '▼' + (k + 1)));
      tramos = est.tramos.map((x) => Object.assign({}, x, { rotulo: rot.get(x) || null }));
    }
    grafVelas.dibujar({
      velas: v,
      escala: st.escala,
      medias,
      halvings: est.halvings,
      eventos: st.capas.hechos ? est.eventos.filter((e) => e.tipo !== 'halving') : [],
      tramos,
      marcas: st.capas.marcas ? { subidas: est.ext.subidas.slice(0, 3), caidas: est.ext.caidas.slice(0, 3) } : null,
      maxmin: { max: est.res.max, min: est.res.min },
      inversionistas: st.capas.inv ? marcasInv() : [],
      resaltado,
    });
    const partes = [F.num(v.length, 0) + ' velas de ' + nombreTf(est.tf)];
    if (est.notaTf) partes.push(est.notaTf);
    partes.push('Toca una vela para ver su detalle' + (punteroFino ? '; arrastra con el mouse sobre el gráfico para estudiar solo ese tramo' : '') + '.');
    if (est.res.aprox) partes.push('Antes de mayo de 2013, apertura y cierre son el promedio del día en Mt. Gox.');
    $('#notaVelas').textContent = partes.join(' · ');
  }

  function tituloVela(x, tf) {
    if (tf === '1h') return mayus(F.fecha(x.t, 'hora'));
    if (tf === '4h') return mayus(F.fecha(x.t, 'hora')) + ' (4 horas)';
    if (tf === '1w') return 'Semana del ' + F.fecha(x.t, 'corta') + ' al ' + F.fecha(x.t + 6 * DIA, 'corta');
    if (tf === '1M') return mayus(F.fecha(x.t, 'mesLarga'));
    return mayus(F.fecha(x.t, 'diaSemana'));
  }
  function ponerTip(tip, x, y, W, H) {
    tip.hidden = false;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = x + 16;
    if (left + w > W - 4) left = x - 16 - w;
    if (left < 4) left = Math.max(4, Math.min(W - w - 4, x - w / 2));
    const top = Math.max(4, Math.min(H - h - 4, y - h / 2));
    tip.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
  }
  function tipVelas(p) {
    const tip = $('#tipVelas');
    if (!p) { if (!velaFija) tip.hidden = true; return; }
    if (velaFija && !p.fijo) return;
    const x = p.vela;
    const base = p.prev ? p.prev.c : x.o;
    const fila = (a, b) => '<span>' + esc(a) + '</span><span>' + b + '</span>';
    let h = '<div class="t1">' + esc(tituloVela(x, est.tf)) + '</div><div class="rej">' +
      fila('Apertura', esc(F.price(x.o))) + fila('Máximo', esc(F.price(x.h))) + fila('Mínimo', esc(F.price(x.l))) + fila('Cierre', esc(F.price(x.c))) +
      fila('Cambio', cp(x.c / base - 1)) + (x.v > 0 ? fila('Volumen', esc(F.usdLargo(x.v))) : '') +
      (x.tb != null && x.v > 0 ? fila('Compras agresivas', esc(F.pct(x.tb / x.v))) : '') + '</div>';
    if (x.aprox) h += '<div class="tenue">Apertura y cierre aproximados (promedio del día en Mt. Gox).</div>';
    if (x.vivo) h += '<div class="tenue">Vela en curso: todavía se mueve.</div>';
    else if (x.parcial) h += '<div class="tenue">Vela incompleta dentro del periodo.</div>';
    if (p.inversionista) h += '<div class="ev"><b>Inversionista ' + p.inversionista.n + '</b>: ' + (p.salida ? 'su fecha de revisión.' : 'entró este día.') + '</div>';
    if (p.evento) h += '<div class="ev"><b>' + esc(F.enTexto(p.evento.t)) + '</b> · ' + esc(F.fecha(p.evento.ts, 'corta')) + '<br>' + esc(F.enTexto(p.evento.d)) + '</div>';
    if (p.fijo) {
      const intradia = A.TF[est.tf] && A.TF[est.tf].intradia;
      const dia0 = intradia ? Math.floor(x.t / DIA) * DIA : Math.max(INICIO, x.t);
      const dia1 = intradia ? dia0 : x.ultimo != null ? x.ultimo : x.t;
      const adentro = est.tf !== '1h' && (dia1 > dia0 || (est.tf === '1d' && dia0 >= A.INICIO_BINANCE) || (est.tf === '4h'));
      h += '<div class="bts">' +
        '<button type="button" class="btn chico primario" data-accion="inv" data-t="' + dia0 + '"' + (st.inv.length >= MAX_INV ? ' disabled title="Ya hay 5 inversionistas"' : '') + '>+ Inversionista que entró aquí</button>' +
        (adentro ? '<button type="button" class="btn chico" data-accion="dentro" data-a="' + dia0 + '" data-b="' + dia1 + '">Ver por dentro</button>' : '') +
        '<button type="button" class="btn chico" data-accion="desde" data-t="' + dia0 + '">Estudiar desde aquí</button>' +
        '<button type="button" class="btn chico" data-accion="hasta" data-t="' + dia1 + '">Estudiar hasta aquí</button>' +
        '</div><button type="button" class="cerrar" data-accion="cerrar" aria-label="Cerrar">×</button>';
    }
    tip.innerHTML = h;
    tip.classList.toggle('fijo', !!p.fijo);
    ponerTip(tip, p.x, p.y, p.W, p.H);
  }

  function pintarHechos() {
    const evs = est.eventos;
    $('#sumHechos').textContent = 'Hechos importantes del periodo (' + evs.length + ')';
    if (!evs.length) { $('#tablaHechos').innerHTML = '<p class="vacio">No hay hechos de la lista dentro de este periodo.</p>'; return; }
    const precioEn = (t) => { const i = A.idxHasta(todas, t); return i >= 0 ? todas[i].c : null; };
    const ult = todas[todas.length - 1].t;
    let h = '<table class="tabla"><thead><tr><th>Fecha</th><th>Hecho</th><th class="n">Precio ese día</th><th class="n">30 días después</th><th class="n">1 año después</th></tr></thead><tbody>';
    for (const e of evs) {
      const p0 = precioEn(e.ts);
      const p30 = e.ts + 30 * DIA <= ult ? precioEn(e.ts + 30 * DIA) : null;
      const p365 = e.ts + 365 * DIA <= ult ? precioEn(e.ts + 365 * DIA) : null;
      h += '<tr><td class="nw">' + esc(F.fecha(e.ts, 'corta')) + '</td><td><b>' + esc(F.enTexto(e.t)) + '</b><span class="chico">' + esc(F.enTexto(e.d)) + '</span></td><td class="n">' + (p0 ? esc(F.price(p0)) : '—') + '</td><td class="n">' + (p0 && p30 ? cp(p30 / p0 - 1) : '—') + '</td><td class="n">' + (p0 && p365 ? cp(p365 / p0 - 1) : '—') + '</td></tr>';
    }
    $('#tablaHechos').innerHTML = h + '</tbody></table>';
  }

  function pintarTablaVelas() {
    const v = est.velas;
    const max = 400;
    const ini = Math.max(0, v.length - max);
    let h = (ini ? '<p class="nota">Muestro las últimas ' + max + ' velas de ' + F.num(v.length, 0) + '.</p>' : '') +
      '<table class="tabla"><thead><tr><th>Vela</th><th class="n">Apertura</th><th class="n">Máximo</th><th class="n">Mínimo</th><th class="n">Cierre</th><th class="n">Cambio</th><th class="n">Volumen</th><th class="n">Compras agresivas</th></tr></thead><tbody>';
    for (let i = v.length - 1; i >= ini; i--) {
      const x = v[i];
      const base = i ? v[i - 1].c : x.o;
      h += '<tr><td class="nw">' + esc(tituloVela(x, est.tf)) + (x.vivo ? ' <span class="tenue">(en curso)</span>' : '') + '</td><td class="n">' + esc(F.price(x.o)) + '</td><td class="n">' + esc(F.price(x.h)) + '</td><td class="n">' + esc(F.price(x.l)) + '</td><td class="n">' + esc(F.price(x.c)) + '</td><td class="n">' + cp(x.c / base - 1) + '</td><td class="n">' + (x.v > 0 ? esc(F.usdLargo(x.v)) : '—') + '</td><td class="n">' + (x.tb != null && x.v > 0 ? esc(F.pct(x.tb / x.v)) : '—') + '</td></tr>';
    }
    $('#tablaVelas').innerHTML = h + '</tbody></table>';
  }

  /* ---------- Inversionistas ---------- */
  function invParaEstudio() {
    const ult = ultimoDia();
    const out = [];
    for (const q of st.inv) {
      const entrada = A.dia(q.entrada);
      let hasta = q.hasta ? A.dia(q.hasta) : null;
      if (isNum(hasta) && hasta >= ult) hasta = null;
      if (!isNum(entrada) || entrada < INICIO || entrada > ult || !(+q.monto > 0)) continue;
      if (isNum(hasta) && hasta <= entrada) continue;
      out.push({ id: q.n, n: q.n, entrada, monto: +q.monto, hasta: isNum(hasta) ? hasta : null });
    }
    return out;
  }
  function pintarListaInv() {
    const cont = $('#listaInv');
    const ult = F.iso(ultimoDia());
    cont.innerHTML = st.inv.map((q) =>
      '<div class="inv" data-n="' + q.n + '">' +
      '<div class="inv-nombre"><span class="muestra" style="background: var(--inv-' + q.n + ')"></span>Inversionista ' + q.n + '</div>' +
      '<label class="campo entrada"><span>Entró el</span><input type="date" data-k="entrada" aria-label="Inversionista ' + q.n + ': entró el" min="2010-07-17" max="' + ult + '" value="' + esc(q.entrada || '') + '"></label>' +
      '<label class="campo monto"><span>Monto en dólares</span><input type="text" inputmode="decimal" autocomplete="off" data-k="monto" aria-label="Inversionista ' + q.n + ': monto en dólares" value="' + esc(F.num(+q.monto, +q.monto % 1 ? 2 : 0)) + '"></label>' +
      '<label class="campo hasta"><span>Revisar hasta (vacío = hoy)</span><input type="date" data-k="hasta" aria-label="Inversionista ' + q.n + ': revisar hasta (vacío = hoy)" min="2010-07-17" max="' + ult + '" value="' + esc(q.hasta || '') + '"></label>' +
      '<button type="button" class="inv-quitar" data-quitar="' + q.n + '" aria-label="Quitar al inversionista ' + q.n + '" title="Quitar">×</button>' +
      '<div class="inv-res" data-res></div></div>').join('') || '<p class="vacio">No hay inversionistas. Agrega uno con el botón o tocando una vela del gráfico.</p>';
    $('#btnAgregarInv').disabled = st.inv.length >= MAX_INV;
  }
  function cambiarInv(input) {
    const fila = input.closest('.inv');
    const q = st.inv.find((x) => x.n === +fila.dataset.n);
    if (!q) return;
    const k = input.dataset.k;
    const ult = ultimoDia();
    let ok = true;
    if (k === 'monto') {
      const v = F.leerMonto(input.value);
      ok = isNum(v) && v > 0 && v < 1e12;
      if (ok) q.monto = Math.round(v * 100) / 100;
    } else if (k === 'entrada') {
      const t = A.dia(input.value);
      ok = isNum(t) && t >= INICIO && t <= ult;
      if (ok) q.entrada = F.iso(t);
    } else {
      const t = input.value ? A.dia(input.value) : null;
      ok = t == null || (isNum(t) && t > A.dia(q.entrada) && t <= ult);
      if (ok) q.hasta = t == null ? '' : F.iso(t);
    }
    input.setAttribute('aria-invalid', String(!ok));
    if (!ok) {
      const res = fila.querySelector('[data-res]');
      res.innerHTML = '<span class="error">' + esc(k === 'monto' ? 'Escribe un monto mayor que cero, por ejemplo 1000 o 2.500.' : k === 'entrada' ? 'Elige una fecha entre el 17 jul 2010 y hoy.' : 'La fecha de revisión tiene que ser posterior a la entrada (o vacía para revisar hasta hoy).') + '</span>';
      return;
    }
    recalcular();
  }
  function agregarInv(t) {
    if (st.inv.length >= MAX_INV) return;
    const usados = new Set(st.inv.map((q) => q.n));
    let n = 1;
    while (usados.has(n)) n++;
    const monto = st.inv.length ? st.inv[st.inv.length - 1].monto : 1000;
    st.inv.push({ n, entrada: F.iso(Math.max(INICIO, Math.min(redondeaDia(t), ultimoDia()))), monto, hasta: '' });
    st.inv.sort((p, q) => p.n - q.n);
    st.capas.inv = true;
    const c = document.querySelector('input[data-capa="inv"]');
    if (c) c.checked = true;
    soltarVela();
    pintarListaInv();
    recalcular();
    const fila = document.querySelector('.inv[data-n="' + n + '"]');
    if (fila) fila.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'nearest' });
  }
  function quitarInv(n) {
    st.inv = st.inv.filter((q) => q.n !== n);
    pintarListaInv();
    recalcular();
  }
  const ESTADOS = { siempreGano: 'Siempre en ganancia', recupero: 'Se recuperó', devolvio: 'Devolvió la ganancia', pierde: 'En pérdida', nuncaGano: 'Nunca estuvo en ganancia', igual: 'Sin cambio' };

  function pintarInv() {
    const ivs = est.inversionistas;
    // Resultado bajo cada fila
    document.querySelectorAll('#listaInv .inv').forEach((fila) => {
      const n = +fila.dataset.n;
      const x = ivs.find((q) => q.n === n);
      const res = fila.querySelector('[data-res]');
      // Si la persona dejó un dato mal escrito en esta fila, se mantiene su aviso (la actualización cada 2 minutos no
      // debe borrarlo mientras lo corrige); el aviso se va cuando el dato queda bien.
      if (fila.querySelector('input[data-k][aria-invalid="true"]')) return;
      if (!x || !x.sim) { res.innerHTML = '<span class="error">Revisa la fecha de entrada y el monto.</span>'; return; }
      const s = x.sim;
      let t = 'Compró ' + esc(F.btc(x.btc)) + ' a ' + esc(F.price(x.precio)) + '. ';
      if (s.alDia) t += 'Resultado: <b>' + dinero(s.fin.valor - s.fin.inv) + '</b> (' + cp(s.fin.pct) + '); hoy tiene <b>' + esc(F.usd(s.fin.valor)) + '</b>.';
      else t += 'Resultado al ' + esc(F.fecha(s.b, 'corta')) + ': <b>' + dinero(s.fin.valor - s.fin.inv) + '</b> (' + cp(s.fin.pct) + '); a esa fecha tenía <b>' + esc(F.usd(s.fin.valor)) + '</b>. Si mantenía, hoy tendría <b>' + esc(F.usd(x.hoy.valor)) + '</b> (' + cp(x.hoy.pct) + ').';
      res.innerHTML = t;
    });
    // Atajos para agregar
    const ult = ultimoDia();
    const r = est.res;
    const ch = est.ctxHoy;
    const opciones = [
      ['En el precio más alto del periodo', r.max.t],
      ['En el precio más bajo del periodo', r.min.t],
      ['Al inicio del periodo', r.a],
      ch ? ['En el máximo histórico', ch.ath.t] : null,
      ['Hace un año', ult - 365 * DIA],
    ].filter(Boolean);
    const lleno = st.inv.length >= MAX_INV;
    $('#atajosInv').innerHTML = opciones.map(([t, ts]) => '<button type="button" class="chip" data-t="' + ts + '"' + (lleno ? ' disabled' : '') + ' title="' + esc('Entra el ' + F.fecha(ts, 'larga')) + '">+ ' + esc(t) + '</button>').join('');
    $('#btnAgregarInv').disabled = lleno;
    // Leyenda
    const val = ivs.filter((x) => x.sim);
    let ley = val.map((x) => '<span><span class="muestra linea" style="border-color: var(--inv-' + x.n + ')"></span>Inversionista ' + x.n + ' · entró el ' + esc(F.fecha(x.sim.a, 'corta')) + '</span>').join('');
    if (val.some((x) => !x.sim.alDia)) ley += '<span><span class="muestra cuadro" style="background: var(--ink-2)"></span>Fecha de revisión</span><span><span class="muestra linea punteada" style="border-color: var(--ink-2)"></span>Si mantenía hasta hoy</span>';
    $('#leyendaInv').innerHTML = ley;
    pintarInvGrafico();
    pintarTablaInv(val);
  }
  function pintarInvGrafico() {
    if (!est) return;
    const series = est.inversionistas.filter((x) => x.sim).map((x) => ({
      n: x.n,
      nombre: 'Inversionista ' + x.n,
      puntos: x.sim.serie.map((s) => ({ t: s.t, m: s.valor / s.inv, valor: s.valor, pct: s.pct, tras: s.tras })),
    }));
    grafInv.dibujar({ series });
  }
  function tipInv(p) {
    const tip = $('#tipInv');
    if (!p || !p.valores.length) { tip.hidden = true; return; }
    let h = '<div class="t1">' + esc(mayus(F.fecha(p.t, 'diaSemana'))) + '</div>';
    for (const v of p.valores) {
      h += '<div class="fila-inv"><span class="muestra punto" style="background: var(--inv-' + v.n + ')"></span>' + esc(v.nombre) + (v.p.tras ? ' <span class="tenue">(si mantenía)</span>' : '') + '<b>' + esc(F.usd(v.p.valor)) + ' · ' + cp(v.p.pct) + '</b></div>';
    }
    tip.innerHTML = h;
    ponerTip(tip, p.x, 40, p.W, p.H);
  }
  // Celda de resultado: la ganancia o pérdida en dólares (lo que vale a la fecha menos lo que puso); debajo, el % y
  // cuánto tiene (o tenía) en dólares a esa fecha. «hoy» va en la misma línea; una fecha de revisión, en una línea aparte.
  const resultadoCelda = (valor, puso, pct, verbo, cuando) =>
    '<b>' + dinero(valor - puso) + '</b><span class="chico">' + cp(pct) + '</span>' +
    '<span class="chico">' + verbo + ' <b class="tinta">' + esc(F.usd(valor)) + '</b>' + (cuando === 'hoy' ? ' hoy' : '') + '</span>' +
    (cuando && cuando !== 'hoy' ? '<span class="chico">' + esc(cuando) + '</span>' : '');
  function pintarTablaInv(val) {
    if (!val.length) { $('#tablaInv').innerHTML = ''; return; }
    const conCorte = val.some((x) => !x.sim.alDia);
    let h = '<table class="tabla t-inversores"><thead><tr><th>Inversionista</th><th>Entró</th><th class="n">Precio</th><th class="n">Puso</th><th class="n">Compró</th><th class="n">Mejor momento</th><th class="n">Peor momento</th><th class="n">Días en pérdida</th><th class="n" title="Lo que vale a la fecha de revisión (o hoy) menos lo que puso">Resultado</th>' + (conCorte ? '<th class="n" title="Lo que valdría hoy si no hubiera vendido, menos lo que puso">Si mantenía hasta hoy</th>' : '') + '<th>Estado</th></tr></thead><tbody>';
    for (const x of val) {
      const s = x.sim;
      h += '<tr><td class="nw"><span class="muestra punto" style="background: var(--inv-' + x.n + '); margin-right: 6px"></span>' + x.n + '</td>' +
        '<td class="nw">' + esc(F.fecha(s.a, 'corta')) + (s.alDia ? '' : '<span class="chico">revisado al</span><span class="chico">' + esc(F.fecha(s.b, 'corta')) + '</span>') + '</td>' +
        '<td class="n">' + esc(F.price(x.precio)) + '</td><td class="n">' + esc(F.usd(x.inv.monto)) + '</td><td class="n">' + esc(F.btc(x.btc)) + '</td>' +
        (s.mejor.pct > 0.0005 ? '<td class="n">' + cp(s.mejor.pct) + '<span class="chico">' + esc(F.fecha(s.mejor.t, 'corta')) + '</span></td>' : '<td class="n">—<span class="chico">nunca ganó</span></td>') +
        (s.peor.pct < -0.0005 ? '<td class="n">' + cp(s.peor.pct) + '<span class="chico">' + esc(F.fecha(s.peor.t, 'corta')) + '</span></td>' : '<td class="n">—<span class="chico">nunca perdió</span></td>') +
        '<td class="n">' + F.num(s.diasPerdida, 0) + '<span class="chico">de ' + F.num(s.dias, 0) + '</span></td>' +
        // Resultado = lo que vale a la fecha de revisión (o hoy) menos lo que puso; debajo, el % y cuánto tiene a esa fecha
        '<td class="n">' + resultadoCelda(s.fin.valor, s.fin.inv, s.fin.pct, s.alDia ? 'tiene' : 'tenía', s.alDia ? 'hoy' : 'al ' + F.fecha(s.b, 'corta')) + '</td>' +
        (conCorte ? '<td class="n">' + (s.alDia ? '—' : resultadoCelda(x.hoy.valor, s.fin.inv, x.hoy.pct, 'tendría', '')) + '</td>' : '') +
        '<td class="estado">' + esc(ESTADOS[x.estado] || '') + '</td></tr>';
    }
    $('#tablaInv').innerHTML = h + '</tbody></table>';
  }

  /* ---------- Subidas y caídas ---------- */
  function pintarMovs() {
    $('#selUmbral').value = String(st.umbral);
    $('#notaMovs').textContent = 'Un tramo termina cuando el precio se da vuelta al menos ' + F.pct(est.umbral, 0) + ' desde su punto más alto o más bajo (con precios de cierre)' + (st.umbral === 'auto' ? '; el mínimo se ajusta al largo del periodo' : '') + '. Toca una fila para marcarla en el gráfico.';
    const fila = (r, celdas) => '<tr class="clic' + (filaActiva && filaActiva.endsWith(JSON.stringify(r)) ? ' activa' : '') + '" data-r="' + esc(JSON.stringify(r)) + '">' + celdas + '</tr>';
    const tramo = (lista, simbolo, conRecup) => {
      if (!lista.length) return '<p class="vacio">No hubo movimientos de ese tamaño en el periodo.</p>';
      let h = '<table class="tabla"><thead><tr><th></th><th>Desde</th><th>Hasta</th><th class="n">Cambio</th><th class="n">Duró</th>' + (conRecup ? '<th class="n">Volvió al precio</th>' : '') + '</tr></thead><tbody>';
      lista.forEach((x, k) => {
        let rec = '';
        if (conRecup) {
          let t = null;
          for (let i = A.idxDesde(todas, x.hasta.t) + 1; i < todas.length; i++) if (todas[i].c >= x.desde.v) { t = todas[i].t; break; }
          rec = '<td class="n">' + (t ? esc(F.fecha(t, 'corta')) + '<span class="chico">' + esc(F.duracion((t - x.hasta.t) / DIA)) + ' después</span>' : '<span class="tenue">todavía no</span>') + '</td>';
        }
        h += fila({ a: x.desde.t, b: x.hasta.t }, '<td class="nw"><b>' + simbolo + (k + 1) + '</b></td><td class="nw">' + esc(F.fecha(x.desde.t, 'corta')) + '<span class="chico">' + esc(F.price(x.desde.v)) + '</span></td><td class="nw">' + esc(F.fecha(x.hasta.t, 'corta')) + '<span class="chico">' + esc(F.price(x.hasta.v)) + '</span></td><td class="n">' + cp(x.cambio) + '</td><td class="n">' + esc(F.duracion(x.dias)) + '</td>' + rec);
      });
      return h + '</tbody></table>';
    };
    $('#tablaSubidas').innerHTML = tramo(est.mayores.subidas, '▲', false);
    $('#tablaCaidas').innerHTML = tramo(est.mayores.caidas, '▼', true);
    const plural = { '1h': 'Horas', '4h': 'Velas de 4 horas', '1d': 'Días', '1w': 'Semanas', '1M': 'Meses' }[est.tf] || 'Velas';
    $('#hVelasSube').textContent = plural + ' con mayor subida';
    $('#hVelasBaja').textContent = plural + ' con mayor caída';
    const velas = (lista) => {
      if (!lista.length) return '<p class="vacio">—</p>';
      let h = '<table class="tabla"><thead><tr><th>Vela</th><th class="n">Cambio</th><th class="n">De → a</th></tr></thead><tbody>';
      for (const x of lista) h += fila({ i0: x.i, i1: x.i }, '<td>' + esc(tituloVela(est.velas[x.i], est.tf)) + (x.parcial || x.vivo ? ' <span class="tenue">(incompleta)</span>' : '') + '</td><td class="n">' + cp(x.cambio) + '</td><td class="n nw">' + esc(F.price(x.desde)) + ' → ' + esc(F.price(x.hasta)) + '</td>');
      return h + '</tbody></table>';
    };
    $('#tablaVelasSube').innerHTML = velas(est.ext.subidas);
    $('#tablaVelasBaja').innerHTML = velas(est.ext.caidas);
  }

  /* ---------- Compradores y vendedores ---------- */
  const NOMBRE_COH = { semana: 'semana', mes: 'mes', trimestre: 'trimestre', anio: 'año' };
  function nombreCoh(c, por) {
    if (por === 'semana') return 'Semana del ' + F.fecha(c.k, 'corta');
    if (por === 'mes') return mayus(F.fecha(c.k, 'mesLarga'));
    if (por === 'trimestre') return mayus(F.fecha(c.k, 'trimestre'));
    return F.fecha(c.k, 'anio');
  }
  function pintarCoh() {
    const r = est.res;
    const pr = r.presion;
    if (pr) {
      const c = pr.compra * 100;
      $('#presion').innerHTML = '<h3 style="margin-top: 4px">¿Quién empujó el precio?</h3>' +
        '<div class="barra-doble" role="img" aria-label="' + esc('Compras agresivas ' + F.pct(pr.compra) + ', ventas agresivas ' + F.pct(1 - pr.compra)) + '"><i style="width: ' + c.toFixed(2) + '%; background: var(--up)"></i><i style="flex: 1; background: var(--down)"></i></div>' +
        '<div class="et"><span>Compras agresivas <b>' + esc(F.pct(pr.compra)) + '</b></span><span>Ventas agresivas <b>' + esc(F.pct(1 - pr.compra)) + '</b></span></div>' +
        '<p class="nota">Volumen de Binance' + (pr.desde > r.a + DIA ? ' desde el ' + esc(F.fecha(pr.desde, 'corta')) : '') + '. Una compra agresiva es la de alguien que aceptó el precio pedido para entrar ya. Los compradores dominaron ' + pr.diasCompra + ' de ' + pr.dias + ' días.</p>';
    } else {
      $('#presion').innerHTML = '<p class="nota" style="margin-top: 4px">Antes de agosto de 2017 no hay registro público de compras y ventas agresivas; para esos años uso el volumen negociado.</p>';
    }
    const por = est.cohortePor;
    $('#hCoh').textContent = 'Cómo les fue a los que compraron en cada ' + NOMBRE_COH[por];
    const hoy = todas[todas.length - 1];
    $('#notaCoh').textContent = 'Precio promedio = lo que pagó el comprador típico de ese ' + NOMBRE_COH[por] + ' (promedio ponderado por lo negociado cada día). «Al final» compara con el cierre del ' + F.fecha(r.b, 'corta') + '; «Hoy», con ' + F.price(hoy.c) + '. Los vendedores de ese ' + NOMBRE_COH[por] + ' viven lo contrario: si el comprador gana, el vendedor dejó de ganar.';
    const cs = est.cohortes;
    const mostrarHoy = r.b < hoy.t - DIA;
    let h = '<table class="tabla"><thead><tr><th>Compraron en</th><th class="n">Precio promedio</th><th class="n">Al final del periodo</th>' + (mostrarHoy ? '<th class="n">Hoy</th>' : '') + '<th class="n">Peor momento después</th><th class="n">Mejor momento después</th><th class="n">Compras agresivas</th></tr></thead><tbody>';
    for (const c of cs) {
      h += '<tr><td class="nw">' + esc(nombreCoh(c, por)) + '</td><td class="n">' + esc(F.price(c.precio)) + '</td>' +
        '<td class="n calor" style="' + calor(c.alFinal) + '">' + esc(F.pctS(c.alFinal)) + '</td>' +
        (mostrarHoy ? '<td class="n calor" style="' + calor(c.hoy) + '">' + esc(F.pctS(c.hoy)) + '</td>' : '') +
        '<td class="n">' + (c.peor ? cp(c.peor.pct) + '<span class="chico">' + esc(F.fecha(c.peor.t, 'corta')) + '</span>' : '—') + '</td>' +
        '<td class="n">' + (c.mejor ? cp(c.mejor.pct) + '<span class="chico">' + esc(F.fecha(c.mejor.t, 'corta')) + '</span>' : '—') + '</td>' +
        '<td class="n">' + (c.compra != null ? esc(F.pct(c.compra)) : '—') + '</td></tr>';
    }
    $('#tablaCoh').innerHTML = cs.length ? h + '</tbody></table>' : '<p class="vacio">El periodo es muy corto para agrupar compradores.</p>';
    const lista = (xs, titulo, vacio) => '<div><h3>' + esc(titulo) + '</h3>' + (xs.length ? '<table class="tabla"><thead><tr><th>Día</th><th class="n">Cambio</th><th class="n">Volumen vs. normal</th><th class="n">Compras agresivas</th></tr></thead><tbody>' +
      xs.map((x) => '<tr><td class="nw">' + esc(F.fecha(x.t, 'corta')) + '</td><td class="n">' + cp(x.cambio) + '</td><td class="n">' + esc(F.veces(x.ratio)) + '</td><td class="n">' + (x.presion != null ? esc(F.pct(x.presion)) : '—') + '</td></tr>').join('') + '</tbody></table>' : '<p class="vacio">' + esc(vacio) + '</p>') + '</div>';
    $('#picos').innerHTML = lista(est.picos.capitulacion, 'Días de pánico vendedor', 'No hubo días de caída fuerte con volumen fuera de lo normal.') + lista(est.picos.euforia, 'Días de euforia compradora', 'No hubo días de subida fuerte con volumen fuera de lo normal.');
  }

  /* ---------- Historia ---------- */
  function pintarHist() {
    const pp = new Map(est.probPer.map((x) => [x.d, x]));
    let h = '<table class="tabla"><thead><tr><th>Si mantenía</th><th>Toda la historia: estaba ganando</th><th class="n">Resultado típico</th><th class="n">Peor caso</th><th class="n">Mejor caso</th><th class="n">Comprando en tu periodo</th></tr></thead><tbody>';
    for (const x of est.probTodo) {
      if (!x.n) continue;
      const p = pp.get(x.d);
      h += '<tr><td class="nw"><b>' + esc(x.nombre) + '</b></td><td class="nw"><span class="barra"><i style="width: ' + (x.prob * 100).toFixed(1) + '%"></i></span>' + esc(F.pct(x.prob, 0)) + ' de las veces</td>' +
        '<td class="n">' + cp(x.mediana) + '</td><td class="n">' + cp(x.peor.r) + '<span class="chico">compra ' + esc(F.fecha(x.peor.t, 'corta')) + '</span></td><td class="n">' + cp(x.mejor.r) + '<span class="chico">compra ' + esc(F.fecha(x.mejor.t, 'corta')) + '</span></td>' +
        '<td class="n">' + (p && p.n ? esc(F.pct(p.prob, 0)) + '<span class="chico">' + F.num(p.n, 0) + ' días</span>' : '<span class="tenue">aún no se cumple</span>') + '</td></tr>';
    }
    $('#tablaProb').innerHTML = h + '</tbody></table>';
    const ult = todas[todas.length - 1];
    $('#anios').innerHTML = est.hist.anios.map((y) => '<div class="anio" style="' + calor(y.cambio) + '"><div class="y">' + y.y + (y.y === 2010 ? ' (desde jul)' : !y.completo ? ' (en curso)' : '') + '</div><div class="p">' + esc(F.pctS(y.cambio, Math.abs(y.cambio) >= 10 ? 0 : undefined)) + '</div></div>').join('');
    let c = '<table class="tabla"><thead><tr><th>Halving</th><th class="n">Máximo del ciclo</th><th class="n">Fondo después</th></tr></thead><tbody>';
    for (const x of est.ciclos) {
      c += '<tr><td class="nw"><b>' + esc(F.fecha(x.halving, 'corta')) + '</b><span class="chico">' + esc(F.price(x.precioHalving)) + '</span></td>' +
        '<td class="n">' + esc(F.price(x.pico.v)) + '<span class="chico">' + esc(F.fecha(x.pico.t, 'corta')) + ' · ' + esc(F.pctS(x.subida, 0)) + ' en ' + esc(F.duracion(x.diasAlPico)) + '</span></td>' +
        '<td class="n">' + esc(F.price(x.fondo.v)) + '<span class="chico">' + esc(F.fecha(x.fondo.t, 'corta')) + ' · ' + esc(F.pctS(x.caida, 0)) + (x.cerrado ? '' : ' (en curso)') + '</span></td></tr>';
    }
    $('#tablaCiclos').innerHTML = c + '</tbody></table>';
    let d = '<table class="tabla"><thead><tr><th>Máximo</th><th>Fondo</th><th class="n">Caída</th><th class="n">Volvió al máximo</th></tr></thead><tbody>';
    for (const x of est.hist.caidas) {
      d += '<tr><td class="nw">' + esc(F.fecha(x.pico.t, 'corta')) + '<span class="chico">' + esc(F.price(x.pico.v)) + '</span></td><td class="nw">' + esc(F.fecha(x.fondo.t, 'corta')) + '<span class="chico">' + esc(F.price(x.fondo.v)) + '</span></td><td class="n">' + cp(x.pct, 0) + '</td>' +
        '<td class="n">' + (x.recup ? esc(F.fecha(x.recup, 'corta')) + '<span class="chico">' + esc(F.duracion(x.diasRecup)) + ' después del fondo</span>' : '<span class="tenue">todavía no</span><span class="chico">le falta ' + esc(F.pct(x.pico.v / ult.c - 1, 0)) + '</span>') + '</td></tr>';
    }
    $('#tablaCaidasHist').innerHTML = d + '</tbody></table>';
  }

  /* ---------- El analista ---------- */
  let escritura = null;
  let informeActual = [];
  let textoPlano = '';
  function segmentos(txt) {
    const out = [];
    const re = /\*\*(.+?)\*\*/g;
    let i = 0;
    let m;
    while ((m = re.exec(txt))) {
      if (m.index > i) out.push({ t: txt.slice(i, m.index), b: false });
      out.push({ t: m[1], b: true });
      i = re.lastIndex;
    }
    if (i < txt.length) out.push({ t: txt.slice(i), b: false });
    return out;
  }
  function htmlSeg(segs, n) {
    let h = '';
    let k = n;
    for (const s of segs) {
      if (k <= 0) break;
      const t = s.t.slice(0, k);
      k -= t.length;
      h += s.b ? '<strong>' + esc(t) + '</strong>' : esc(t);
    }
    return h;
  }
  const ETIQ_SEC = { periodo: 'El periodo', movimientos: 'Subidas y caídas', inversionistas: 'Inversionistas', comparacion: 'Comparación', compradores: 'Compradores y vendedores', historia: 'Historia', cierre: 'Cierre' };
  function pintarIndice(secs) {
    $('#anIndice').innerHTML = secs.map((s) => '<a href="#an-' + esc(s.id) + '" data-sec="' + esc(s.id) + '">' + (s.n ? '<span class="muestra" style="background: var(--inv-' + s.n + ')"></span>Inv. ' + s.n : esc(ETIQ_SEC[s.id] || s.titulo)) + '</a>').join('');
  }
  function estadoAn(x) {
    $('#anEstado').textContent = x === 'escribiendo' ? 'Escribiendo el análisis…' : 'Del ' + F.fecha(est.res.a, 'corta') + ' al ' + F.fecha(est.res.b, 'corta') + (est.inversionistas.some((q) => q.sim) ? ' · ' + est.inversionistas.filter((q) => q.sim).length + ' inversionistas' : '');
    $('#btnTodo').disabled = x !== 'escribiendo';
  }
  function detenerEscritura() {
    if (escritura) cancelAnimationFrame(escritura.raf);
    escritura = null;
  }
  function escribirAnalista(silencioso) {
    const secs = AN.informe(est);
    textoPlano = AN.texto(secs);
    if (silencioso && escritura) { escritura.pendiente = secs; return; }
    detenerEscritura();
    pintarInforme(secs, !silencioso && !reducido);
  }
  function pintarInforme(secs, animar) {
    informeActual = secs;
    const cont = $('#anTexto');
    const scroll = cont.scrollTop;
    pintarIndice(secs);
    cont.innerHTML = '';
    const nodos = [];
    for (const s of secs) {
      const sec = document.createElement('section');
      sec.id = 'an-' + s.id;
      const h = document.createElement('h3');
      h.innerHTML = (s.n ? '<span class="muestra" style="background: var(--inv-' + s.n + ')"></span>' : '') + esc(s.titulo);
      sec.appendChild(h);
      for (const p of s.parrafos) {
        const el = document.createElement('p');
        sec.appendChild(el);
        const segs = segmentos(p);
        nodos.push({ el, sec, segs, len: segs.reduce((a, x) => a + x.t.length, 0) });
      }
      if (animar) sec.hidden = true;
      cont.appendChild(sec);
    }
    if (!animar) {
      for (const n of nodos) n.el.innerHTML = htmlSeg(n.segs, Infinity);
      cont.scrollTop = scroll;
      estadoAn('listo');
      return;
    }
    cont.scrollTop = 0;
    estadoAn('escribiendo');
    escritura = { nodos, i: 0, k: 0, raf: 0, pendiente: null };
    const paso = () => {
      const e = escritura;
      if (!e) return;
      let presupuesto = 18;
      while (presupuesto > 0 && e.i < e.nodos.length) {
        const n = e.nodos[e.i];
        n.sec.hidden = false;
        const toma = Math.min(n.len - e.k, presupuesto);
        e.k += toma;
        presupuesto -= toma;
        const fin = e.k >= n.len;
        n.el.innerHTML = htmlSeg(n.segs, e.k) + (fin ? '' : '<span class="cursor" aria-hidden="true"></span>');
        if (fin) { e.i++; e.k = 0; presupuesto = 0; }
      }
      if (cont.scrollHeight > cont.clientHeight + 4 && cont.scrollHeight - cont.scrollTop - cont.clientHeight < 90) cont.scrollTop = cont.scrollHeight;
      if (e.i >= e.nodos.length) { terminarEscritura(); return; }
      e.raf = requestAnimationFrame(paso);
    };
    escritura.raf = requestAnimationFrame(paso);
  }
  function terminarEscritura() {
    const p = escritura && escritura.pendiente;
    detenerEscritura();
    if (p) pintarInforme(p, false); else estadoAn('listo');
  }
  function mostrarTodo() {
    if (!escritura) return;
    const p = escritura.pendiente || informeActual;
    detenerEscritura();
    pintarInforme(p, false);
  }
  async function copiarTexto(txt, b) {
    try {
      await navigator.clipboard.writeText(txt);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e2) { /* sin copiar */ }
      ta.remove();
    }
    b.textContent = 'Copiado';
    setTimeout(() => { b.textContent = 'Copiar'; }, 1600);
  }
  function copiarInforme() {
    if (!est) return;
    copiarTexto('ESTUDIO BTC · del ' + F.fecha(est.res.a, 'larga') + ' al ' + F.fecha(est.res.b, 'larga') + '\n\n' + textoPlano, $('#btnCopiar'));
  }

  /* ---------- Pestañas ---------- */
  const VISTAS = ['estudio', 'rent'];
  const vistaDeHash = () => (location.hash === '#rentabilidad' ? 'rent' : location.hash === '#estudio' ? 'estudio' : null);
  function ponerVista(v, op) {
    if (VISTAS.indexOf(v) < 0) v = 'estudio';
    const cambio = st.vista !== v;
    st.vista = v;
    for (const k of VISTAS) {
      const on = k === v;
      $(k === 'rent' ? '#vistaRent' : '#vistaEstudio').hidden = !on;
      const tab = $('.vistas [data-vista="' + k + '"]');
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    const hash = v === 'rent' ? '#rentabilidad' : '';
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
    guardarEstado();
    if (v === 'rent') pintarRent(); else redibujar();
    if (cambio && !(op && op.sinScroll)) window.scrollTo(0, 0);
  }

  /* ---------- Pestaña «Rentabilidad anual» ---------- */
  let grafBarras = null;
  let minis = [];
  let filasRent = [];
  let secsRent = [];
  const tasaTxt = () => R.tasaTxt(st.tasa);
  const mesTxt = () => R.mesTxt(st.tasa);
  const efTxt = () => R.efTxt(st.tasa);
  // Junto al campo de la tasa: a cuánto equivale al mes y al año
  function pintarTasaEq() { $('#tasaEq').textContent = '= ' + mesTxt() + ' cada mes, que equivale a ' + efTxt() + ' efectivo al año'; }
  const unirN = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);
  const dinero = (x) => '<span class="' + (x > 0.005 ? 'sube' : x < -0.005 ? 'baja' : '') + '">' + esc(F.usd(x, { sign: true })) + '</span>';
  const FMT_INV = { fmtPct: (x) => F.pctS(x, Math.abs(x) >= 10 ? 0 : undefined), fmtMult: (m) => (m >= 10 ? '×' + F.num(m, 0) : F.pctS(m - 1, 0)) };

  function leerTasa() {
    const el = $('#tasaDep');
    const v = F.leerMonto(el.value.replace(/%/g, ''));
    const ok = isNum(v) && v >= 0 && v <= 100;
    el.setAttribute('aria-invalid', String(!ok));
    $('#tasaError').hidden = ok;
    if (!ok) return;
    st.tasa = Math.round(v * 100) / 10000;
    pintarTasaEq();
    guardarEstado();
    pintarRent();
  }

  function pintarRent() {
    if (st.vista !== 'rent') return;
    const secciones = ['#rentKpis', '#secRentTabla', '#secRentBarras', '#secRentDia', '#anRent'];
    const mostrar = (si, msg) => {
      for (const id of secciones) $(id).hidden = !si;
      $('#rentVacio').hidden = si;
      if (!si) $('#rentVacioTxt').innerHTML = msg;
    };
    if (!est) { mostrar(false, 'Cargando los precios…'); return; }
    filasRent = est.inversionistas.filter((x) => x.sim).map((x) => R.calcular(x, st.tasa)).filter(Boolean);
    if (!filasRent.length) {
      minis = [];
      mostrar(false, 'No hay inversionistas para comparar. Agrégalos en la pestaña <button type="button" class="enlace" data-ir="estudio">Estudio del precio</button>.');
      return;
    }
    mostrar(true);
    const malos = st.inv.filter((q) => !filasRent.some((f) => f.n === q.n)).map((q) => q.n);
    pintarRentKpis();
    pintarRentTabla(malos);
    pintarRentBarras();
    pintarRentMinis();
    pintarRentTexto();
  }
  function redibujarRent() {
    if (!filasRent.length) return;
    if (grafBarras) grafBarras.dibujar();
    for (const m of minis) m.g.dibujar();
  }

  function pintarRentKpis() {
    const r = R.resumen(filasRent);
    const T = tasaTxt();
    const varios = r.n > 1;
    const k = (et, v, s) => '<div class="kpi"><div class="et">' + esc(et) + '</div><div class="v' + (v.replace(/<[^>]+>/g, '').length > 10 ? ' largo' : '') + '">' + v + '</div><div class="s">' + s + '</div></div>';
    const gan = r.ganan.slice().sort((p, q) => p.n - q.n).map((f) => f.n);
    $('#rentKpis').innerHTML = [
      k(varios ? 'Le ganaron al banco al ' + T : 'Frente al banco al ' + T, varios ? esc(F.num(gan.length, 0) + ' de ' + F.num(r.n, 0)) : esc(gan.length ? 'Le ganó' : r.pierden.length ? 'Quedó abajo' : 'Empató'), esc(varios ? (gan.length ? (gan.length === 1 ? 'El inversionista ' : 'Los inversionistas ') + unirN(gan) : 'Ninguno le ganó') : 'Inversionista ' + filasRent[0].n)),
      k(varios ? 'Todos juntos, en BTC' : 'En BTC', esc(F.usd(r.vale)), (varios ? 'Pusieron ' : 'Puso ') + esc(F.usd(r.puso)) + ' (' + cp(r.vale / r.puso - 1) + ')'),
      k(varios ? 'Todos juntos, en el banco' : 'En el banco', esc(F.usd(r.dep)), 'BTC ' + dinero(r.dif) + ' frente al banco'),
    ].join('');
  }

  // Cuánto puede bajar BTC (si le gana al banco) o cuánto tiene que subir (si está abajo) para empatar
  function margenEmpate(f) {
    if (f.precioFin >= f.empate) return (f.alDia ? 'puede bajar ' : 'podía bajar ') + F.pct(1 - f.empate / f.precioFin);
    return (f.alDia ? 'debe subir ' : 'debía subir ') + F.pct(f.empate / f.precioFin - 1);
  }
  /* Cuadro comparativo: los conceptos en filas y los inversionistas en columnas (son 5 como máximo, así que siempre
     cabe), en el orden del pedido: la ganancia, la ganancia repartida en el tiempo y la comparación con el banco. */
  function pintarRentTabla(malos) {
    const T = tasaTxt();
    const TM = mesTxt();
    const TE = efTxt();
    const fs = filasRent;
    const anual = (f) => f.compuesta != null;
    const sub = (t) => '<span class="chico">' + t + '</span>';
    const color = (x, t) => '<span class="' + (x > 0.00005 ? 'sube' : x < -0.00005 ? 'baja' : '') + '">' + t + '</span>';
    const FILAS = [
      { sec: 'Su inversión en BTC' },
      { et: 'Mantuvo', tit: 'Tiempo entre la compra y la fecha de revisión (o hoy)', v: (f) => esc(F.duracion(f.dias)) + sub(esc(F.num(f.anios, f.anios < 10 ? 2 : 1)) + ' años') },
      { et: 'Precio de compra', v: (f) => esc(F.price(f.precio)) },
      { et: 'Puso', v: (f) => esc(F.usd(f.monto)) },
      { et: 'Vale en BTC', tit: 'Lo que vale su BTC a la fecha de revisión (o hoy)', v: (f) => '<b>' + esc(F.usd(f.valor)) + '</b>' },
      { et: 'Ganancia total', v: (f) => cp(f.total) + sub(esc(F.usd(f.ganancia, { sign: true }))) },
      { sec: 'Ganancia repartida en el tiempo que la mantuvo' },
      { et: 'Por año (simple)', tit: 'Ganancia total dividida entre los años que la mantuvo', v: (f) => (anual(f) ? cp(f.simple) : '—' + sub(f.dias === 0 ? 'entró hoy' : 'menos de un mes')) },
      { et: 'Por mes (simple)', tit: 'Ganancia total dividida entre los meses que la mantuvo', v: (f) => (anual(f) ? cp(f.mensual) : '—') },
      { et: 'Anual compuesta', tit: 'La tasa fija que, reinvirtiendo cada año, lleva de lo que puso a lo que tiene (TCAC o CAGR). Se compara con la tasa efectiva del banco (' + TE + ')', fuerte: true, v: (f) => (anual(f) ? '<b>' + cp(f.compuesta) + (f.menosDeUnAnio ? '*' : '') + '</b>' + sub('banco: ' + esc(TE)) : '—') },
      { et: 'Mensual compuesta', tit: 'La tasa que, sumada al saldo cada mes como hace el banco, lleva de lo que puso a lo que tiene. El banco suma ' + TM + ' al mes', v: (f) => (f.mensualComp != null ? cp(f.mensualComp) + sub('banco: ' + esc(TM)) : '—') },
      { sec: 'Frente al banco al ' + T + ' anual con interés compuesto mensual', nota: TM + ' cada mes = ' + TE + ' efectivo al año' },
      { et: 'En el banco tendría', tit: 'Lo que tendría si el mismo dinero hubiera estado en el banco, con los intereses sumados al saldo cada mes', v: (f) => esc(F.usd(f.valorDep)) },
      { et: 'Intereses del banco', v: (f) => esc(F.usd(f.ganDep, { sign: true })) },
      { et: 'BTC frente al banco', tit: 'Lo que vale en BTC menos lo que tendría en el banco', fuerte: true, v: (f) => '<b>' + dinero(f.dif) + '</b>' + sub(f.gana ? 'le ganó' : f.pierde ? 'quedó abajo' : 'empató') },
      { et: 'Diferencia por año', tit: 'Rentabilidad anual compuesta de BTC menos la tasa efectiva del banco (' + TE + '); solo con un año o más', v: (f) => (f.difPuntos != null ? color(f.difPuntos, esc(F.num(f.difPuntos * 100, 1, true)) + ' puntos') : '—' + (f.anualiza ? sub('menos de un año') : '')) },
      { et: 'Precio de empate', tit: 'Precio de BTC con el que su inversión valdría lo mismo que en el banco: el precio de compra, con los mismos intereses del banco', v: (f) => esc(F.price(f.empate)) },
      { et: 'Para empatar, BTC…', tit: 'Cuánto puede bajar BTC desde el precio de hoy (o de la fecha de revisión) y seguir empatado con el banco, o cuánto tiene que subir para alcanzarlo', v: (f) => esc(margenEmpate(f)) },
    ];
    let h = '<table class="tabla rent"><thead><tr><th scope="col"><span class="vh">Concepto</span></th>' +
      fs.map((f) => '<th class="n" scope="col"><span class="inv-col"><span class="muestra punto" style="background: var(--inv-' + f.n + ')"></span>Inversionista ' + f.n + '</span>' +
        sub(esc(F.fecha(f.a, 'corta') + ' → ' + (f.alDia ? 'hoy' : F.fecha(f.b, 'corta')))) + '</th>').join('') + '</tr></thead><tbody>';
    for (const r of FILAS) {
      if (r.sec) { h += '<tr class="sec"><th scope="colgroup" colspan="' + (fs.length + 1) + '"><span>' + esc(r.sec) + (r.nota ? '<span class="sec-nota"> · ' + esc(r.nota) + '</span>' : '') + '</span></th></tr>'; continue; }
      h += '<tr' + (r.fuerte ? ' class="fuerte"' : '') + '><th scope="row"' + (r.tit ? ' title="' + esc(r.tit) + '"' : '') + '>' + esc(r.et) + '</th>' +
        fs.map((f) => '<td class="n">' + r.v(f) + '</td>').join('') + '</tr>';
    }
    $('#tablaRent').innerHTML = h + '</tbody></table>';
    const notas = [];
    if (filasRent.some((f) => f.anualiza && f.menosDeUnAnio)) notas.push('* Menos de un año: la tasa anual es una proyección.');
    if (malos.length) notas.push((malos.length === 1 ? 'El inversionista ' + malos[0] + ' tiene' : 'Los inversionistas ' + unirN(malos) + ' tienen') + ' datos incompletos: revísalos en la pestaña «Estudio del precio».');
    notas.push('Por año (simple) = ganancia total ÷ años. Anual compuesta = (lo que vale ÷ lo que puso) elevado a (1 ÷ años), menos 1; la mensual compuesta es lo mismo con meses.');
    notas.push('Banco = lo que puso × (1 + ' + T + ' ÷ 12) elevado a los meses completos (cada mes cierra el mismo día en que entró), más la parte proporcional de los días del mes en curso. Precio de empate = precio de compra × lo mismo que crece el dinero en el banco.');
    $('#notasRent').innerHTML = notas.map((x) => '<span>' + esc(x) + '</span>').join('');
  }

  function pintarRentBarras() {
    const T = tasaTxt();
    const filas = filasRent.map((f) => ({ n: f.n, r: f.compuesta, aviso: f.anualiza && f.menosDeUnAnio, nota: f.dias === 0 ? 'entró hoy' : 'menos de un mes: no se anualiza' }));
    $('#lienzoBarras').style.height = grafBarras.alto(filas.length) + 'px';
    grafBarras.dibujar({ filas, ref: R.efectiva(st.tasa), refTxt: 'Banco: ' + efTxt() + ' efectivo al año' });
    $('#notaBarras').textContent = 'Cada barra es la rentabilidad anual compuesta de un inversionista; la línea punteada es el banco: ' + T + ' anual con interés compuesto mensual, que equivale a ' + efTxt() + ' efectivo al año. Las barras que pasan a la derecha de esa línea le ganaron al banco.' + (filasRent.some((f) => f.anualiza && f.menosDeUnAnio) ? ' Las barras claras con * llevan menos de un año: su tasa anual es una proyección y, si es muy grande, la barra se corta (el número sí es el real).' : '');
  }
  function tipBarras(p) {
    const tip = $('#tipBarras');
    const f = p && filasRent.find((q) => q.n === p.fila.n);
    if (!f) { tip.hidden = true; return; }
    const fila = (a, b) => '<span>' + esc(a) + '</span><span>' + b + '</span>';
    tip.innerHTML = '<div class="t1">Inversionista ' + f.n + '</div><div class="rej">' +
      fila('Mantuvo', esc(F.duracion(f.dias))) +
      fila('Ganancia total', cp(f.total)) +
      (f.compuesta != null ? fila('Por año (simple)', cp(f.simple)) + fila('Anual compuesta', '<b>' + cp(f.compuesta) + (f.menosDeUnAnio ? '*' : '') + '</b>') : '') +
      fila('Banco', esc(efTxt()) + ' efectivo al año') +
      fila('BTC frente al banco', dinero(f.dif)) + '</div>';
    ponerTip(tip, p.x, p.y, p.W, p.H);
  }

  function veredicto(f) {
    if (f.dias === 0) return 'Entró hoy: todavía no hay recorrido.';
    let t = (f.alDia ? 'Hoy' : 'Al ' + esc(F.fecha(f.b, 'corta'))) + ': en BTC <b>' + esc(F.usd(f.valor)) + '</b> · en el banco <b>' + esc(F.usd(f.valorDep)) + '</b> · diferencia ' + dinero(f.dif) + '.';
    if (f.adelante != null) t += ' Estuvo por delante del banco el ' + esc(F.pct(f.adelante, f.adelante > 0 && f.adelante < 0.1 ? 1 : 0)) + ' de los días.';
    return t;
  }
  function pintarRentMinis() {
    const T = tasaTxt();
    const paso = 100 / filasRent.length;
    const multi = filasRent.map((f, i) => 'var(--inv-' + f.n + ') ' + (i * paso).toFixed(2) + '% ' + ((i + 1) * paso).toFixed(2) + '%').join(', ');
    $('#leyendaRent').innerHTML = '<span><span class="muestra multicolor" style="background: linear-gradient(90deg, ' + multi + ')"></span>Su inversión en BTC (con el color de cada inversionista)</span>' +
      '<span><span class="muestra linea punteada" style="border-color: var(--ink-2)"></span>El mismo dinero en el banco al ' + esc(T) + ' anual, con interés compuesto mensual</span>';
    const cont = $('#minis');
    cont.innerHTML = filasRent.map((f) =>
      '<div class="mini" data-n="' + f.n + '">' +
      '<h4><span class="muestra" style="background: var(--inv-' + f.n + ')"></span>Inversionista ' + f.n + ' · entró el ' + esc(F.fecha(f.a, 'corta')) + ' con ' + esc(F.usd(f.monto)) + '</h4>' +
      '<div class="lienzo alto-s"><canvas role="img" aria-label="' + esc('Inversionista ' + f.n + ': su inversión en BTC frente al mismo dinero en el banco al ' + T + ', día a día') + '"></canvas><div class="tip" hidden></div></div>' +
      '<p class="veredicto">' + veredicto(f) + '</p></div>').join('');
    minis = filasRent.map((f) => {
      const caja = cont.querySelector('.mini[data-n="' + f.n + '"]');
      const tip = caja.querySelector('.tip');
      const g = GR.inversionistas(caja.querySelector('canvas'), Object.assign({ onPunto: (p) => tipMini(p, f, tip), vacio: 'Entró hoy: todavía no hay recorrido.' }, FMT_INV));
      const pts = (k) => f.serie.map((q) => ({ t: q.t, m: q[k] / f.monto, valor: q[k], pct: q[k] / f.monto - 1 }));
      g.dibujar({ series: [
        { n: f.n, gris: true, punteada: true, rotulo: 'Banco', nombre: 'En el banco', puntos: pts('dep') },
        { n: f.n, rotulo: 'BTC', nombre: 'En BTC', puntos: pts('valor') },
      ] });
      return { f, g };
    });
  }
  function tipMini(p, f, tip) {
    const vb = p && p.valores.find((v) => !v.gris);
    const vd = p && p.valores.find((v) => v.gris);
    if (!vb && !vd) { tip.hidden = true; return; }
    let h = '<div class="t1">' + esc(mayus(F.fecha((vb || vd).p.t, 'diaSemana'))) + '</div>';
    if (vb) h += '<div class="fila-inv"><span class="muestra linea" style="border-color: var(--inv-' + f.n + ')"></span>En BTC<b>' + esc(F.usd(vb.p.valor)) + ' · ' + cp(vb.p.pct) + '</b></div>';
    if (vd) h += '<div class="fila-inv"><span class="muestra linea punteada" style="border-color: var(--ink-2)"></span>En el banco<b>' + esc(F.usd(vd.p.valor)) + ' · ' + cp(vd.p.pct) + '</b></div>';
    if (vb && vd) h += '<div class="fila-inv">Diferencia<b>' + dinero(vb.p.valor - vd.p.valor) + '</b></div>';
    tip.innerHTML = h;
    ponerTip(tip, p.x, 40, p.W, p.H);
  }

  function pintarRentTexto() {
    secsRent = R.informe(filasRent, st.tasa);
    $('#anRentEstado').textContent = 'Frente al banco al ' + tasaTxt() + ' anual con interés compuesto mensual · ' + filasRent.length + (filasRent.length === 1 ? ' inversionista' : ' inversionistas');
    $('#anRentTexto').innerHTML = secsRent.map((s) => '<section><h3>' + (s.n ? '<span class="muestra" style="background: var(--inv-' + s.n + ')"></span>' : '') + esc(s.titulo) + '</h3>' +
      s.parrafos.map((p) => '<p>' + htmlSeg(segmentos(p), Infinity) + '</p>').join('') + '</section>').join('');
  }
  function copiarRent() {
    if (!secsRent.length) return;
    copiarTexto('ESTUDIO BTC · RENTABILIDAD ANUAL FRENTE AL BANCO AL ' + tasaTxt() + ' ANUAL CON INTERÉS COMPUESTO MENSUAL\n\n' + AN.texto(secsRent), $('#btnCopiarRent'));
  }

  /* ---------- Arranque ---------- */
  async function iniciar() {
    grafVelas = GR.velas($('#cvVelas'), {
      fmtEje: F.usdEje,
      fmtPrecio: F.price,
      onPunto: tipVelas,
      onFijar: (f) => { velaFija = f; if (!f) $('#tipVelas').hidden = true; },
      onSeleccion: (va, vb) => {
        const intradia = A.TF[est.tf] && A.TF[est.tf].intradia;
        const a = intradia ? Math.floor(va.t / DIA) * DIA : Math.max(INICIO, va.t);
        const b = intradia ? Math.floor(vb.t / DIA) * DIA : vb.ultimo != null ? vb.ultimo : vb.t;
        ponerPeriodo(a, b, { tf: 'auto' });
      },
    });
    grafInv = GR.inversionistas($('#cvInv'), Object.assign({ onPunto: tipInv }, FMT_INV));
    grafBarras = GR.barras($('#cvBarras'), { onPunto: tipBarras, fmtPct: (x) => F.pctS(x, Math.abs(x) >= 10 ? 0 : 1), fmtEje: (x) => F.pctS(x, 0) });
    $('#tipVelas').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-accion]');
      if (!b) return;
      const ac = b.dataset.accion;
      const { a, b: fin } = periodo();
      if (ac === 'cerrar') soltarVela(); else if (ac === 'inv') agregarInv(+b.dataset.t);
      else if (ac === 'dentro') { velaFija = null; ponerPeriodo(+b.dataset.a, +b.dataset.b, { tf: 'auto' }); } else if (ac === 'desde') { velaFija = null; ponerPeriodo(+b.dataset.t, fin); } else if (ac === 'hasta') { velaFija = null; ponerPeriodo(a, +b.dataset.t); }
    });
    armarControles();
    ponerVista(vistaDeHash() || st.vista, { sinScroll: true });
    pintarListaInv();
    try {
      const r = await fetch('data/btc-diario.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      archivo = A.desdeArchivo(await r.json());
      todas = archivo.velas;
    } catch (e) {
      $('#rejilla').innerHTML = '<div class="panel error-carga">No pude cargar la historia de precios (' + esc(e.message) + '). Revisa la conexión y vuelve a abrir la página.</div>';
      $('#vivo').dataset.estado = 'error';
      $('#vivoTxt').textContent = 'Sin datos';
      return;
    }
    pintarListaInv();
    recalcular();
    const ok = await completarEnVivo();
    pintarVivo(ok);
    if (ok) { pintarListaInv(); recalcular({ silencioso: true }); }
    setInterval(async () => {
      if (document.hidden) return;
      const ok2 = await completarEnVivo();
      pintarVivo(ok2);
      if (ok2) recalcular({ silencioso: true });
    }, 120000);
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión */ }); });
  }
  iniciar();
})();
