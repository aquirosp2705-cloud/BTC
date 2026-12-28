/* El analista: junta todos los cálculos del periodo (estudiar) y escribe el informe en lenguaje sencillo (informe).
   Lógica pura: funciona en el navegador (window.EB.analista) y en Node (module.exports) para las pruebas.
   Todo número del texto sale de los datos; los hechos históricos, de eventos.js. En el texto, **así** = negrita. */
(function (root, factory) {
  const deps = typeof module === 'object' && module.exports
    ? { A: require('./analisis.js'), E: require('./eventos.js'), F: require('./formato.js') }
    : { A: root.EB.analisis, E: root.EB.eventos, F: root.EB.fmt };
  const mod = factory(deps.A, deps.E, deps.F);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.EB = root.EB || {}).analista = mod;
})(typeof self !== 'undefined' ? self : this, function (A, E, F) {
  'use strict';

  const DIA = 86400000;
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const HALVINGS = E.HALVINGS.map((h) => Object.assign({ ts: A.dia(h.f) }, h)).concat([Object.assign({ ts: A.dia(E.PROXIMO_HALVING.f) }, E.PROXIMO_HALVING)]);

  /* ---------- Cálculos del periodo ---------- */
  const cacheTodo = { ref: null, n: 0, ult: 0, prob: null, hist: null, ciclos: null, vol: null };
  function deTodo(todas) {
    const ult = todas[todas.length - 1];
    if (cacheTodo.ref !== todas || cacheTodo.n !== todas.length || cacheTodo.ult !== ult.c) {
      cacheTodo.ref = todas;
      cacheTodo.n = todas.length;
      cacheTodo.ult = ult.c;
      cacheTodo.prob = A.probabilidades(todas, null, null);
      cacheTodo.hist = A.historia(todas, 0.5);
      cacheTodo.ciclos = ciclos(todas);
      const r = A.resumen(todas.filter((x) => !x.aprox), null);
      cacheTodo.vol = r ? r.vol : null;
    }
    return cacheTodo;
  }

  /* Ciclos de halving: el máximo que llegó después de cada halving y el fondo posterior. */
  function ciclos(todas) {
    const out = [];
    for (let k = 0; k < E.HALVINGS.length; k++) {
      const h = A.dia(E.HALVINGS[k].f);
      const i0 = A.idxDesde(todas, h);
      const i1 = Math.min(todas.length - 1, A.idxHasta(todas, h + 900 * DIA));
      if (i0 >= todas.length || i1 <= i0) continue;
      let pk = i0;
      for (let i = i0; i <= i1; i++) if (todas[i].c > todas[pk].c) pk = i;
      const j1 = Math.min(todas.length - 1, A.idxHasta(todas, todas[pk].t + 600 * DIA));
      let fo = pk;
      for (let i = pk; i <= j1; i++) if (todas[i].c < todas[fo].c) fo = i;
      const cerrado = todas[pk].t + 600 * DIA <= todas[todas.length - 1].t && i1 < todas.length - 1;
      out.push({ n: k + 1, halving: h, precioHalving: todas[i0].c, pico: { t: todas[pk].t, v: todas[pk].c }, fondo: { t: todas[fo].t, v: todas[fo].c }, diasAlPico: Math.round((todas[pk].t - h) / DIA), diasAlFondo: Math.round((todas[fo].t - todas[pk].t) / DIA), subida: todas[pk].c / todas[i0].c - 1, caida: todas[fo].c / todas[pk].c - 1, cerrado });
    }
    return out;
  }

  /* o: { a, b (ms), tf ('auto' o id), velasTf (velas de horas ya bajadas, opcional), prevClose, umbral ('auto' o
        fracción) } */
  function estudiar(todas, o) {
    const per = A.rango(todas, o.a, o.b);
    if (!per.length) return null;
    const res = A.resumen(per, todas);
    // Con 'auto' se elige entre día, semana y mes: las velas de horas solo se usan si la app ya las bajó (velasTf)
    const tf = o.tf && o.tf !== 'auto' ? o.tf : A.tfAuto(res.dias, false);
    const usarIntra = A.TF[tf] && A.TF[tf].intradia;
    const velas = usarIntra && o.velasTf ? o.velasTf : A.agrupar(per, usarIntra ? '1d' : tf);
    const tfReal = usarIntra && !o.velasTf ? '1d' : tf;
    const iPrev = A.idxDesde(todas, per[0].t) - 1;
    const prevClose = o.prevClose != null ? o.prevClose : iPrev >= 0 ? todas[iPrev].c : null;
    const ext = A.extremos(velas, usarIntra && o.velasTf ? null : prevClose, 5);
    const umbral = o.umbral && o.umbral !== 'auto' ? +o.umbral : A.umbralAuto(res.dias);
    const tr = A.tramos(per, umbral);
    const t0 = deTodo(todas);
    const por = A.cohortePor(res.dias);
    return {
      todas, per, res, tf: tfReal, tfPedido: tf, velas, ext, umbral, tramos: tr, mayores: A.mayoresTramos(tr, 5),
      ctxIni: A.contexto(todas, per[0].t, HALVINGS), ctxFin: A.contexto(todas, per[per.length - 1].t, HALVINGS),
      ctxHoy: A.contexto(todas, todas[todas.length - 1].t, HALVINGS),
      cohortePor: por, cohortes: A.cohortes(todas, o.a, o.b, por),
      probPer: A.probabilidades(todas, o.a, o.b), probTodo: t0.prob, hist: t0.hist, ciclos: t0.ciclos, volHist: t0.vol,
      picos: A.picosVolumen(todas, o.a, o.b), presion: A.presionExtremos(per, 3),
      eventos: E.enRango(per[0].t, per[per.length - 1].t),
      halvings: HALVINGS.filter((h) => h.ts >= per[0].t && h.ts <= per[per.length - 1].t && !h.aprox),
    };
  }

  /* ---------- Escritura ---------- */
  const b = (s) => '**' + s + '**';
  const fl = (t) => F.fecha(t, 'larga');
  const fc = (t) => F.fecha(t, 'corta');
  const sube = (x) => (x >= 0 ? 'subió' : 'cayó');
  const pctAbs = (x) => F.pct(Math.abs(x));
  const ganaPierde = (x, gan, per, emp) => (Math.abs(x) < 0.0005 ? emp || 'quedó igual' : x > 0 ? gan : per);
  const ORD = ['', 'primer', 'segundo', 'tercer', 'cuarto', 'quinto'];
  const NOMBRE_COH = { semana: 'semana', mes: 'mes', trimestre: 'trimestre', anio: 'año' };
  const PLURAL_COH = { semana: 'semanas', mes: 'meses', trimestre: 'trimestres', anio: 'años' };
  const MODO_COH = { semana: 'semana', mes: 'mesLarga', trimestre: 'trimestre', anio: 'anio' };
  const ORD_TRIM = ['primer', 'segundo', 'tercer', 'cuarto'];
  /* El nombre del grupo con su artículo, listo para «en …»: «la semana del 12 jul 2021», «julio de 2017», «el tercer trimestre de 2017», «el año 2025». */
  const cohNombre = (c, por) => (por === 'semana' ? 'la ' + F.fecha(c.desde, 'semana')
    : por === 'mes' ? F.fecha(c.k, 'mesLarga')
      : por === 'trimestre' ? 'el ' + ORD_TRIM[Math.floor(new Date(c.k).getUTCMonth() / 3)] + ' trimestre de ' + F.fecha(c.k, 'anio')
        : 'el año ' + F.fecha(c.k, 'anio'));
  /* «de» + nombre, con la contracción: «del año 2010», «de julio de 2017». */
  const de = (s) => (s.startsWith('el ') ? 'del ' + s.slice(3) : 'de ' + s);
  /* «entre 12 y 18 meses», «entre 3 meses y 2 años», o una sola duración si son iguales. */
  function rango(d1, d2) {
    const x = F.duracion(d1);
    const y = F.duracion(d2);
    if (x === y) return x;
    const mx = x.match(/^(\d+) (días|meses|años)$/);
    const my = y.match(/^(\d+) (días|meses|años)$/);
    return 'entre ' + (mx && my && mx[2] === my[2] ? mx[1] : x) + ' y ' + y;
  }
  const P50 = () => F.pct(0.5, 0);

  function evCerca(t, dias) {
    const e = E.cercanos(t, dias || 4)[0];
    return e ? ' Coincidió con un hecho importante: ' + b(F.enTexto(e.t)) + ' (' + F.fecha(e.ts, 'diaMes') + '): ' + F.enTexto(e.d).replace(/\.$/, '') + '.' : '';
  }
  function calificaVol(v, hist) {
    if (!isNum(v)) return '';
    const ref = isNum(hist) ? ' (el promedio de BTC desde 2013 es ' + F.pct(hist, 0) + ')' : '';
    if (v < 0.35) return 'baja para BTC' + ref;
    if (v < 0.6) return 'moderada para BTC' + ref;
    if (v < 0.9) return 'alta, en el rango normal de BTC' + ref;
    return 'muy alta, típica de burbujas y pánicos' + ref;
  }
  function faseTexto(c) {
    if (!c) return '';
    if (c.dd >= -0.0001) return 'estaba en su máximo histórico';
    const base = 'estaba ' + b(pctAbs(c.dd)) + ' por debajo de su máximo histórico de entonces (cierre de ' + F.price(c.ath.v) + ', el ' + fl(c.ath.t) + ')';
    if (c.fase === 'maximos') return base + ': prácticamente en máximos';
    if (c.fase === 'correccion') return base + ': una corrección normal dentro de una tendencia';
    if (c.fase === 'bajista') return base + ': en mercado bajista';
    return base + ': en un mercado bajista profundo, la zona donde en el pasado se formaron los suelos';
  }
  function halvTexto(c) {
    if (!c) return '';
    if (!c.halvingPrev) return 'Todavía no había ocurrido ningún halving (el primero fue el ' + fl(HALVINGS[0].ts) + ').';
    const n = E.HALVINGS.findIndex((h) => A.dia(h.f) === c.halvingPrev.ts) + 1;
    const sig = c.halvingNext ? ' y faltaban ' + (c.halvingNext.aprox ? 'unos ' : '') + F.duracion(c.diasHastaHalving) + ' para el siguiente' + (c.halvingNext.aprox ? ' (estimado para abril de 2028)' : '') : '';
    return 'Habían pasado ' + F.duracion(c.diasDesdeHalving) + ' desde el ' + ORD[n] + ' halving (' + fc(c.halvingPrev.ts) + ')' + sig + '.';
  }

  /* El informe: [{ id, titulo, parrafos: [texto] }] */
  function informe(est, opt) {
    if (!est) return [];
    const o = opt || {};
    const S = [];
    const r = est.res;
    const tf = A.TF[est.tf] || A.TF['1d'];

    /* 1. El periodo en una mirada */
    {
      const P = [];
      const vivo = r.vivo ? ' (el último dato es de hoy y todavía se mueve)' : '';
      let t1 = 'Entre el ' + b(fl(r.a)) + ' y el ' + b(fl(r.b)) + vivo + ' —' + F.duracion(r.dias) + '—, BTC pasó de ' + b(F.price(r.ini)) + ' a ' + b(F.price(r.fin)) + ': ' + sube(r.cambio) + ' ' + b(pctAbs(r.cambio)) + '.';
      if (r.mult >= 2) t1 += ' Multiplicó su valor ' + F.veces(r.mult) + '.';
      else if (r.mult <= 0.5) t1 += ' Perdió más de la mitad de su valor.';
      if (isNum(r.cagr)) t1 += ' Eso equivale a ' + b(F.pctS(r.cagr)) + ' por año (rendimiento anual compuesto).';
      P.push(t1);
      const desdeElInicio = est.per[0].t <= est.todas[0].t + 7 * DIA;
      P.push((desdeElInicio
        ? 'El periodo arranca con los primeros precios registrados en Mt. Gox, el primer mercado grande de BTC (julio de 2010); antes de esa fecha casi no hay registros de precio.'
        : 'Al empezar el periodo, BTC ' + faseTexto(est.ctxIni) + '.') + ' ' + halvTexto(est.ctxIni));
      const orden = r.max.t > r.min.t ? 'Primero tocó fondo y después hizo su máximo.' : r.max.t < r.min.t ? 'Primero hizo su máximo y después tocó fondo.' : '';
      const techo = r.max.v / r.min.v;
      P.push('El precio más alto fue ' + b(F.price(r.max.v)) + ' (' + fl(r.max.t) + ') y el más bajo ' + b(F.price(r.min.v)) + ' (' + fl(r.min.t) + '). ' + orden + (techo >= 11 ? ' Del piso al techo, el precio se multiplicó ' + F.veces(techo) + '.' : ' Entre el piso y el techo hubo una distancia de ' + F.pct(techo - 1) + '.'));
      if (isNum(r.vol)) P.push('La volatilidad fue de ' + b(F.pct(r.vol, 0)) + ' anual: ' + calificaVol(r.vol, est.volHist) + '. De cada 100 días, ' + Math.round((100 * r.arriba) / r.n) + ' cerraron al alza y ' + Math.round((100 * r.abajo) / r.n) + ' a la baja.');
      if (est.halvings.length) {
        P.push('Dentro del periodo hubo ' + (est.halvings.length === 1 ? 'un halving' : est.halvings.length + ' halvings') + ' (' + est.halvings.map((h) => fc(h.ts)).join(', ') + '): cada uno partió a la mitad la cantidad de BTC nuevos que entran al mercado.');
      }
      if (r.aprox) P.push('Ojo: antes de mayo de 2013 las velas vienen de Mt. Gox, el mercado principal de entonces; sus máximos y mínimos son reales, pero la apertura y el cierre de cada día son el precio promedio de ese día.');
      S.push({ id: 'periodo', titulo: 'El periodo en una mirada', parrafos: P });
    }

    /* 2. Las subidas y caídas más fuertes */
    {
      const P = [];
      const ms = est.mayores.subidas[0];
      const mc = est.mayores.caidas[0];
      if (ms) P.push('La subida más fuerte del periodo fue de ' + b(F.price(ms.desde.v)) + ' (' + fc(ms.desde.t) + ') a ' + b(F.price(ms.hasta.v)) + ' (' + fc(ms.hasta.t) + '): ' + b(F.pctS(ms.cambio)) + ' en ' + F.duracion(ms.dias) + (ms.ultimo ? ', y podría seguir: es el último tramo del periodo' : '') + '.' + evCerca(ms.desde.t, 10));
      if (mc) {
        let t = 'La caída más dura fue de ' + b(F.price(mc.desde.v)) + ' (' + fc(mc.desde.t) + ') a ' + b(F.price(mc.hasta.v)) + ' (' + fc(mc.hasta.t) + '): ' + b(F.pctS(mc.cambio)) + ' en ' + F.duracion(mc.dias) + '.';
        const j = A.idxDesde(est.todas, mc.hasta.t);
        let rec = null;
        for (let i = j + 1; i < est.todas.length; i++) if (est.todas[i].c >= mc.desde.v) { rec = est.todas[i].t; break; }
        t += rec ? ' BTC volvió a ese precio el ' + fl(rec) + ', ' + F.duracion((rec - mc.hasta.t) / DIA) + ' después del fondo.' : ' BTC todavía no vuelve a ese precio: le falta ' + F.pct(mc.desde.v / est.todas[est.todas.length - 1].c - 1) + ' de subida.';
        P.push(t + evCerca(mc.desde.t, 10));
      }
      if (!ms && !mc) P.push('En este periodo el precio no hizo movimientos de más de ' + F.pct(est.umbral, 0) + ' en una sola dirección.');
      const nS = est.tramos.filter((x) => x.tipo === 'subida').length;
      const nC = est.tramos.length - nS;
      if (est.tramos.length > 1) P.push('Contando solo los movimientos de al menos ' + F.pct(est.umbral, 0) + ', hubo ' + nS + (nS === 1 ? ' tramo de subida' : ' tramos de subida') + ' y ' + nC + (nC === 1 ? ' de caída.' : ' de caída.') + ' Los ves numerados en el gráfico y en la tabla.');
      const s1 = est.ext.subidas[0];
      const c1 = est.ext.caidas[0];
      const quien = ETIQUETA[est.tf] || 'La vela';
      const inc = (x) => (x.parcial || x.vivo ? ' (Esa vela todavía no está completa dentro del periodo.)' : '');
      if (s1) P.push(quien + ' con la mayor subida fue ' + b(fechaVela(s1.t, est.tf)) + ': ' + b(F.pctS(s1.cambio)) + ' (de ' + F.price(s1.desde) + ' a ' + F.price(s1.hasta) + ').' + inc(s1) + evCerca(s1.t, 3));
      if (c1) P.push(quien + ' con la mayor caída fue ' + b(fechaVela(c1.t, est.tf)) + ': ' + b(F.pctS(c1.cambio)) + ' (de ' + F.price(c1.desde) + ' a ' + F.price(c1.hasta) + ').' + inc(c1) + evCerca(c1.t, 3));
      if (s1 && c1 && Math.abs(c1.cambio) > Math.abs(s1.cambio) * 1.15) P.push('Las caídas fueron más bruscas que las subidas: típico de BTC, que suele subir por la escalera y bajar por el ascensor.');
      S.push({ id: 'movimientos', titulo: 'Las subidas y caídas más fuertes', parrafos: P });
    }

    /* 3. Compradores y vendedores */
    {
      const P = [];
      const cs = est.cohortes;
      const por = est.cohortePor;
      if (cs.length >= 2) {
        const gan = cs.filter((c) => c.alFinal > 0).length;
        const ganHoy = cs.filter((c) => c.hoy > 0).length;
        const best = cs.slice().sort((x, y) => y.alFinal - x.alFinal)[0];
        const worst = cs.slice().sort((x, y) => x.alFinal - y.alFinal)[0];
        P.push('Agrupé a los compradores por ' + NOMBRE_COH[por] + ' de compra. El precio de cada grupo es el promedio de lo que se pagó ese ' + NOMBRE_COH[por] + ', ponderado por lo que se negoció cada día: el costo del comprador típico. De los ' + cs.length + ' grupos, ' + b(gan + (gan === 1 ? ' terminó el periodo ganando' : ' terminaron el periodo ganando')) + ' y ' + b(cs.length - gan + ' perdiendo') + '.');
        P.push('Los que mejor compraron fueron los ' + b(de(cohNombre(best, por))) + ': pagaron en promedio ' + F.price(best.precio) + ' y al final del periodo ' + ganaPierde(best.alFinal, 'ganaban ' + b(F.pctS(best.alFinal)), 'perdían ' + b(F.pctS(best.alFinal))) + '. Los peor parados, los ' + b(de(cohNombre(worst, por))) + ': pagaron ' + F.price(worst.precio) + ' y ' + ganaPierde(worst.alFinal, 'aun así ganaban ' + b(F.pctS(worst.alFinal)), 'perdían ' + b(F.pctS(worst.alFinal))) + '.');
        const sufrio = cs.filter((c) => c.peor && c.peor.pct < 0).sort((x, y) => x.peor.pct - y.peor.pct)[0];
        if (sufrio) P.push('El grupo que más sufrió en el camino fue el ' + de(cohNombre(sufrio, por)) + ': antes del final del periodo llegó a estar ' + b(F.pctS(sufrio.peor.pct)) + ' (' + fc(sufrio.peor.t) + '). Quien no aguantó esa caída y vendió, convirtió la pérdida en real.');
        if (est.res.b < est.todas[est.todas.length - 1].t - 2 * DIA) P.push('¿Y hoy? ' + b(F.num(ganHoy, 0) + ' de ' + F.num(cs.length, 0)) + ' grupos de compradores de este periodo están en ganancia con el precio actual (' + F.price(est.todas[est.todas.length - 1].c) + ').');
        const vendioAlto = cs.slice().sort((x, y) => y.precio - x.precio)[0];
        const vendioBajo = cs.slice().sort((x, y) => x.precio - y.precio)[0];
        P.push('Del otro lado están los vendedores. Quien vendió en ' + cohNombre(vendioAlto, por) + ' (a ' + F.price(vendioAlto.precio) + ' en promedio) ' + (vendioAlto.alFinal < 0 ? 'acertó: se ahorró una caída de ' + b(pctAbs(vendioAlto.alFinal)) + ' hasta el final del periodo.' : 'igual dejó de ganar ' + b(F.pct(vendioAlto.alFinal)) + '.') + ' Quien vendió en ' + cohNombre(vendioBajo, por) + ' (a ' + F.price(vendioBajo.precio) + ') ' + (vendioBajo.alFinal > 0 ? 'vendió en la peor zona: dejó de ganar ' + b(F.pct(vendioBajo.alFinal)) + '.' : 'evitó una caída de ' + b(pctAbs(vendioBajo.alFinal)) + '.'));
      }
      const pr = est.res.presion;
      if (pr) {
        const dom = pr.compra > 0.505 ? 'dominaron los compradores' : pr.compra < 0.495 ? 'dominaron los vendedores' : 'hubo un empate casi exacto';
        const desde = pr.desde > est.res.a + DIA ? ' (desde el ' + fc(pr.desde) + ', que es desde cuando hay este dato)' : '';
        P.push('¿Quién empujó el precio? En cada operación hay un comprador y un vendedor; lo que cambia es quién tuvo prisa. En Binance' + desde + ', el ' + b(F.pct(pr.compra)) + ' del volumen fueron compras agresivas (compradores que aceptaron el precio pedido para entrar ya) y el ' + b(F.pct(1 - pr.compra)) + ' ventas agresivas: ' + b(dom) + '. Los compradores ganaron ' + F.num(pr.diasCompra, 0) + ' de ' + F.num(pr.dias, 0) + ' días.');
        if (est.presion && est.presion.vendedores[0]) {
          const v = est.presion.vendedores[0];
          const c = est.presion.compradores[0];
          P.push('El día de más presión vendedora fue el ' + b(fl(v.t)) + ' (' + F.pct(1 - v.compra) + ' del volumen fueron ventas agresivas) y el de más presión compradora, el ' + b(fl(c.t)) + ' (' + F.pct(c.compra) + ' compras agresivas).');
        }
      } else if (est.res.b < A.INICIO_BINANCE) {
        P.push('Antes de agosto de 2017 no hay registro público de quién empujó el precio (compras o ventas agresivas). Para esos años uso el volumen negociado.');
      }
      const cap = est.picos.capitulacion[0];
      const euf = est.picos.euforia[0];
      if (cap) P.push('Hubo días de **pánico vendedor (capitulación)**: el peor fue el ' + b(fl(cap.t)) + ', cuando BTC cayó ' + b(pctAbs(cap.cambio)) + ' con ' + F.veces(cap.ratio) + ' el volumen normal. Ese tipo de día suele marcar que los más asustados ya vendieron.' + evCerca(cap.t, 3));
      if (euf) P.push('Y días de **euforia**: el ' + b(fl(euf.t)) + ' subió ' + b(F.pct(euf.cambio)) + ' con ' + F.veces(euf.ratio) + ' el volumen normal: compradores entrando con prisa.' + evCerca(euf.t, 3));
      if (!P.length) P.push('El periodo es muy corto para agrupar compradores; amplíalo para ver cómo les fue a los que compraron cada semana o cada mes.');
      S.push({ id: 'compradores', titulo: 'Compradores y vendedores', parrafos: P });
    }

    /* 4. Lo que enseña la historia */
    {
      const P = [];
      const pt = est.probTodo.filter((x) => x.n > 0);
      const g = (d) => pt.find((x) => x.d === d);
      const p1 = g(365);
      const p4 = g(1461);
      const p1m = g(30);
      if (p1 && p4 && p1m) {
        P.push('Miré todos los días desde julio de 2010 como posibles días de compra. Quien mantuvo **1 mes** estaba ganando en el ' + b(F.pct(p1m.prob, 0)) + ' de los casos; quien mantuvo **1 año**, en el ' + b(F.pct(p1.prob, 0)) + '; y quien mantuvo **4 años**, en el ' + b(F.pct(p4.prob, 0)) + '. Mientras más tiempo, menos importó el día de compra.');
        if (p4.peor) P.push('El peor caso a 4 años fue comprar el ' + fl(p4.peor.t) + ': ' + F.pctS(p4.peor.r) + ' cuatro años después. El peor a 1 año, comprar el ' + fl(p1.peor.t) + ': ' + F.pctS(p1.peor.r) + '.');
      }
      const pp = est.probPer.find((x) => x.d === 365);
      if (pp && pp.n >= 20 && est.res.dias >= 30) P.push('Solo para tu periodo: de los ' + F.num(pp.n, 0) + ' días de compra que ya cumplieron un año, ' + b(F.pct(pp.prob, 0)) + ' estaban ganando al año (la mitad ganó más de ' + F.pctS(pp.mediana) + ').');
      const cg = est.hist.caidas;
      if (cg.length) {
        const cerradas = cg.filter((c) => c.recup);
        const lista = cg.map((c) => F.fecha(c.pico.t, 'anio') + ': ' + F.pctS(c.pct)).join(' · ');
        let t = 'Desde 2010, BTC tuvo ' + b(cg.length + ' caídas de más de ' + P50()) + ' desde un máximo histórico (' + lista + ').';
        if (cerradas.length) {
          const dr = cerradas.map((c) => c.diasRecup);
          t += ' Volver al máximo anterior le tomó ' + rango(Math.min(...dr), Math.max(...dr)) + ' desde el fondo.';
        }
        const abierta = cg.find((c) => c.abierta);
        if (abierta) t += ' La caída actual empezó el ' + fl(abierta.pico.t) + ' (máximo de ' + F.price(abierta.pico.v) + '); el fondo hasta ahora es ' + F.price(abierta.fondo.v) + ' (' + fc(abierta.fondo.t) + ', ' + F.pctS(abierta.pct) + ').';
        P.push(t);
      }
      const cy = est.ciclos.filter((c) => c.diasAlPico > 30);
      if (cy.length >= 3) {
        const cerr = cy.filter((c) => c.cerrado);
        const dp = cerr.map((c) => c.diasAlPico);
        const df = cerr.map((c) => c.diasAlFondo);
        const cf = cerr.map((c) => c.caida);
        if (cerr.length >= 2) P.push('Un patrón de los ciclos anteriores: después de cada halving, el máximo del ciclo llegó ' + rango(Math.min(...dp), Math.max(...dp)) + ' más tarde, y el fondo del mercado bajista siguiente, ' + rango(Math.min(...df), Math.max(...df)) + ' después de ese máximo, con caídas de ' + pctAbs(Math.max(...cf)) + ' a ' + pctAbs(Math.min(...cf)) + '. Cuatro ciclos son pocos para una regla: tómalo como referencia, no como promesa.');
        const ult = cy[cy.length - 1];
        if (!ult.cerrado) P.push('En el ciclo actual (' + ORD[ult.n] + ' halving, ' + fc(ult.halving) + '), el máximo fue ' + F.price(ult.pico.v) + ' el ' + fl(ult.pico.t) + ', ' + F.duracion(ult.diasAlPico) + ' después del halving; desde ahí, lo más bajo ha sido ' + F.price(ult.fondo.v) + ' (' + fc(ult.fondo.t) + ', ' + F.pctS(ult.caida) + ').');
      }
      const ch = est.ctxHoy;
      if (ch && isNum(ch.vsM200s)) {
        const bajo = isNum(est.hist.bajo200) ? ' Desde ' + F.fecha(est.hist.desde200, 'anio') + ', BTC pasó solo el ' + b(F.pct(est.hist.bajo200, 0)) + ' de los días por debajo de esa media: históricamente, esa zona fue de suelos y de compras de largo plazo.' : '';
        P.push('La **media de 200 semanas** (el precio promedio de los últimos cuatro años, más o menos) está hoy en ' + b(F.price(ch.m200s)) + ', y el precio está ' + b(pctAbs(ch.vsM200s) + (ch.vsM200s >= 0 ? ' por encima' : ' por debajo')) + '.' + bajo);
      }
      if (ch) P.push('Hoy, ' + fl(ch.t) + ', BTC ' + faseTexto(ch).replace(/^estaba/, 'está').replace('de entonces ', '') + '. ' + halvTexto(ch).replace(/^Habían pasado/, 'Han pasado').replace('y faltaban', 'y faltan'));
      S.push({ id: 'historia', titulo: 'Lo que enseña la historia', parrafos: P });
    }

    S.push({ id: 'cierre', titulo: 'Para cerrar', parrafos: [cierre(est, o)] });
    return S;
  }

  const ETIQUETA = { '1h': 'La hora', '4h': 'La vela de 4 horas', '1d': 'El día', '1w': 'La semana', '1M': 'El mes', '3M': 'El trimestre', '1y': 'El año' };
  /* La vela con su artículo, para usar en una frase: «el lunes 12 de abril de 2021», «la semana del 12 jul 2021». */
  function fechaVela(t, tf) {
    if (tf === '1h' || tf === '4h') return 'la del ' + F.fecha(t, 'hora');
    if (tf === '1w') return 'la ' + F.fecha(t, 'semana');
    if (tf === '1M') return F.fecha(t, 'mesLarga');
    if (tf === '3M') return 'el ' + F.fecha(t, 'trimestre');
    if (tf === '1y') return F.fecha(t, 'anio');
    return 'el ' + F.fecha(t, 'diaSemana');
  }

  function cierre(est) {
    const r = est.res;
    const ideas = [];
    if (r.caida && r.caida.pct < -0.5) ideas.push('En este periodo hubo una caída de más de la mitad: con BTC, cuánto se invierte importa tanto como cuándo.');
    else if (isNum(r.vol) && r.vol > 0.9) ideas.push('Fue un periodo de volatilidad muy alta: conviene invertir solo lo que se puede dejar quieto varios años.');
    const base = ideas.length ? ideas.join(' ') + ' ' : '';
    return base + 'Este estudio es educativo y se basa en precios históricos: **no es asesoría financiera** y el pasado no garantiza lo que viene. Cambia el periodo o la vela y vuelvo a escribir el análisis.';
  }

  /* Texto plano del informe (para copiar). */
  function texto(secciones) {
    return secciones.map((s) => s.titulo.toUpperCase() + '\n\n' + s.parrafos.map((p) => p.replace(/\*\*/g, '')).join('\n\n')).join('\n\n');
  }

  return { HALVINGS, estudiar, informe, texto, ciclos, fechaVela };
});
