/* Pruebas del Estudio BTC. Se corren abriendo tests/correr.html en el navegador (o con Node: node tests/pruebas.js).
   Primero con datos inventados, donde el resultado se conoce de antemano; después con la historia real. */
(function (root) {
  'use strict';
  const enNode = typeof module === 'object' && module.exports && typeof window === 'undefined';
  const A = enNode ? require('../js/analisis.js') : root.EB.analisis;
  const AN = enNode ? require('../js/analista.js') : root.EB.analista;
  const F = enNode ? require('../js/formato.js') : root.EB.fmt;
  const R = enNode ? require('../js/rentabilidad.js') : root.EB.rentabilidad;
  const DIA = A.DIA;

  const pruebas = [];
  const prueba = (nombre, fn) => pruebas.push({ nombre, fn });
  function ok(c, msg) { if (!c) throw new Error(msg || 'no se cumplió'); }
  function igual(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'esperaba ' + JSON.stringify(b) + ', salió ' + JSON.stringify(a)); }
  function cerca(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol || 1e-9))) throw new Error((msg ? msg + ': ' : '') + 'esperaba ' + b + ', salió ' + a); }

  /* Velas diarias inventadas a partir de cierres: abre en el cierre anterior. */
  function serie(cierres, desde) {
    const t0 = A.dia(desde || '2020-01-01');
    return cierres.map((c, i) => {
      const o = i ? cierres[i - 1] : c;
      return { t: t0 + i * DIA, o, h: Math.max(o, c) * 1.01, l: Math.min(o, c) * 0.99, c, v: 1000, tb: 500 };
    });
  }

  /* ---------- Formato ---------- */
  prueba('Formato de porcentajes, dólares, duraciones y montos', () => {
    F.setStyle('en');
    igual(F.pct(0.125), '12.5%');
    igual(F.pctS(-0.5), '−50.0%');
    igual(F.pctS(0.034), '+3.4%');
    igual(F.usd(1234.5), '$1,234.50');
    igual(F.duracion(400), '13 meses');
    igual(F.duracion(1), '1 día');
    igual(F.leerMonto('2.500'), 2500);
    igual(F.leerMonto('1k'), 1000);
    igual(F.leerMonto('1000-10%'), 900);
    ok(isNaN(F.leerMonto('abc')), 'un texto no es un monto');
    igual(F.price(2.49), '$2.49');
    igual(F.price(0.0495), '$0.0495');
    igual(F.price(47753.2), '$47,753');
    igual(F.vecesCorto(12.5), '×12.5');
    igual(F.vecesCorto(964515), '×965 mil');
    igual(F.vecesCorto(1000000), '×1 millón');
    igual(F.vecesCorto(2517845), '×2.5 millones');
    igual(F.vecesCorto(25e6), '×25 millones');
  });

  /* ---------- Velas ---------- */
  prueba('Agrupar en semanas empieza en lunes y marca las semanas incompletas', () => {
    const v = serie([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], '2020-01-01'); // miércoles 1 ene → martes 14 ene
    const s = A.agrupar(v, '1w');
    igual(s.length, 3, 'semanas');
    igual(s[0].t, Date.UTC(2019, 11, 30), 'la primera semana empieza el lunes 30 dic');
    igual(s[0].n, 5);
    igual(s[0].parcial, true);
    igual(s[1].parcial, false);
    igual(s[1].o, 5, 'abre en el cierre del domingo anterior');
    igual(s[1].c, 12);
    igual(s[2].parcial, true);
  });
  prueba('Agrupar en meses suma el volumen y guarda máximo y mínimo', () => {
    const v = serie([100, 120, 90, 150], '2021-01-30');
    const m = A.agrupar(v, '1M');
    igual(m.length, 2);
    igual(m[0].v, 2000);
    cerca(m[0].h, 121.2, 1e-9);
    igual(m[1].c, 150);
  });
  prueba('Velas de Binance: volumen en dólares, compras agresivas y vela en curso', () => {
    const ahora = Date.UTC(2026, 11, 10, 12);
    const rows = [[Date.UTC(2026, 11, 9), '100', '110', '90', '105', '1', Date.UTC(2026, 11, 10) - 1, '1050', 10, '0.6', '630', '0'],
      [Date.UTC(2026, 11, 10), '105', '108', '101', '107', '1', Date.UTC(2026, 11, 11) - 1, '700', 5, '0.3', '300', '0']];
    const v = A.desdeBinance(rows, ahora);
    igual(v.length, 2);
    igual(v[0].v, 1050);
    igual(v[0].tb, 630);
    igual(v[0].vivo, false);
    igual(v[1].vivo, true);
  });

  /* ---------- Resumen y movimientos ---------- */
  prueba('Resumen: cambio, máximo, mínimo, mayor caída y mayor subida', () => {
    const v = serie([100, 120, 90, 150, 135]);
    const r = A.resumen(v, v);
    cerca(r.cambio, 0.35, 1e-12, 'cambio');
    cerca(r.max.v, 151.5, 1e-9, 'máximo');
    cerca(r.min.v, 89.1, 1e-9, 'mínimo');
    cerca(r.caida.pct, -0.25, 1e-12, 'mayor caída');
    cerca(r.subida.pct, 150 / 90 - 1, 1e-12, 'mayor subida');
    igual(r.caida.recup, v[3].t, 'volvió a 120 el día 4');
  });
  prueba('Tramos: el zigzag corta cuando el precio se da vuelta el umbral', () => {
    const v = serie([100, 130, 100, 140, 105, 150]);
    const tr = A.tramos(v, 0.2);
    igual(tr.length, 5);
    igual(tr.map((x) => x.tipo).join(','), 'subida,caida,subida,caida,subida');
    const m = A.mayoresTramos(tr, 5);
    cerca(m.subidas[0].cambio, 150 / 105 - 1, 1e-12);
    cerca(m.caidas[0].cambio, -0.25, 1e-12);
    igual(tr[4].ultimo, true);
  });
  prueba('Extremos por vela: la mayor subida y la mayor caída', () => {
    const v = serie([100, 120, 90, 150, 135]);
    const e = A.extremos(v, null, 3);
    cerca(e.subidas[0].cambio, 150 / 90 - 1, 1e-12);
    cerca(e.caidas[0].cambio, -0.25, 1e-12);
  });

  /* ---------- Inversiones ---------- */
  prueba('Simular una compra única: mejor y peor momento, días en ganancia y recuperación', () => {
    const v = serie([100, 50, 200, 150]);
    const s = A.simular(v, { monto: 1000, compra: v[0].t, venta: null, modo: 'unica' });
    cerca(s.fin.btc, 10, 1e-12);
    cerca(s.fin.pct, 0.5, 1e-12);
    igual(s.mejor.t, v[2].t);
    igual(s.peor.t, v[1].t);
    igual(s.diasGanancia, 2);
    igual(s.diasPerdida, 1);
    igual(s.recup.t, v[2].t);
    igual(s.alDia, true);
  });
  prueba('Estado de cada inversionista', () => {
    const casos = [
      [[100, 110, 120, 130], 'siempreGano'],
      [[100, 80, 120], 'recupero'],
      [[100, 150, 90], 'devolvio'],
      [[100, 101, 90], 'pierde'],
      [[100, 90, 80], 'nuncaGano'],
    ];
    for (const [c, esperado] of casos) {
      const v = serie(c);
      const x = A.inversionista(v, { entrada: v[0].t, monto: 500, hasta: null }, [], {});
      igual(x.estado, esperado, c.join('→'));
    }
  });
  prueba('Inversionista con fecha de revisión: resultado a esa fecha y «si mantenía hasta hoy»', () => {
    const v = serie([100, 80, 120, 60]);
    const x = A.inversionista(v, { entrada: v[0].t, monto: 1000, hasta: v[2].t }, [], {});
    igual(x.sim.alDia, false);
    cerca(x.sim.fin.pct, 0.2, 1e-12);
    igual(x.estado, 'recupero');
    cerca(x.hoy.pct, -0.4, 1e-12);
    ok(x.sim.serie[3].tras, 'el último día queda después de la revisión');
  });
  prueba('Vender por miedo y tomar ganancias frente a mantener', () => {
    const v = serie([100, 60, 200]);
    const x = A.inversionista(v, { entrada: v[0].t, monto: 1000, hasta: null }, [], { panico: -0.3, toma: 1 });
    const pan = x.perfiles.find((p) => p.id === 'panico');
    const tom = x.perfiles.find((p) => p.id === 'toma');
    igual(pan.t, v[1].t);
    cerca(pan.valor, 600, 1e-9);
    cerca(pan.vsMantener, 1400, 1e-9);
    igual(tom.t, v[2].t);
    cerca(tom.vsMantener, 0, 1e-9);
  });

  /* ---------- Rentabilidad anual frente al banco (interés compuesto mensual) ---------- */
  const conN = (x, n) => Object.assign(x, { n });
  const i4 = 0.04 / 12; // lo que el banco suma cada mes al 4% anual
  prueba('Banco al 4% anual con interés compuesto mensual: suma 0.333% al saldo cada mes, el mismo día en que entró', () => {
    const d = A.dia;
    cerca(R.deposito(1000, 0.04, d('2021-01-01'), d('2022-01-01')), 1000 * Math.pow(1 + i4, 12), 1e-9);
    cerca(R.deposito(1000, 0.04, d('2021-01-01'), d('2022-01-01')), 1040.7415, 1e-4);
    // Días del mes en curso: su parte proporcional (15 de los 31 días de enero)
    cerca(R.deposito(1000, 0.04, d('2021-01-01'), d('2021-01-16')), 1000 * (1 + (i4 * 15) / 31), 1e-9);
    // Entró un 31: el mes cierra el último día de los meses más cortos (28 feb) y vuelve al 31 en marzo
    cerca(R.deposito(1000, 0.12, d('2021-01-31'), d('2021-02-28')), 1010, 1e-9);
    cerca(R.deposito(1000, 0.12, d('2021-01-31'), d('2021-03-01')), 1010 * (1 + 0.01 / 31), 1e-9);
    cerca(R.deposito(1000, 0.12, d('2021-01-31'), d('2021-03-31')), 1020.1, 1e-9);
    const m = R.meses(d('2020-01-15'), d('2020-03-30'));
    igual(m.n, 2);
    cerca(m.frac, 15 / 31, 1e-12);
    cerca(R.deposito(1000, 0.04, d('2021-01-01'), d('2021-01-01')), 1000, 1e-12);
    cerca(R.efectiva(0.04), Math.pow(1 + i4, 12) - 1, 1e-12);
    igual(R.tasaTxt(0.04), '4%');
    igual(R.tasaTxt(0.045), '4.5%');
    igual(R.mesTxt(0.04), '0.333%');
    igual(R.mesTxt(0.06), '0.5%');
    igual(R.efTxt(0.04), '4.07%');
  });
  prueba('Rentabilidad: de 100 a 200 en dos años → +50% por año simple, +41.4% compuesta; banco al 4% mensual', () => {
    // 1 ene 2021 → 1 ene 2023: 730 días, exactamente 24 meses
    const v = serie(Array.from({ length: 731 }, (_, i) => 100 + (100 * i) / 730), '2021-01-01');
    const x = conN(A.inversionista(v, { entrada: v[0].t, monto: 1000, hasta: null }, [], {}), 1);
    const r = R.calcular(x, 0.04);
    const banco = Math.pow(1 + i4, 24);
    igual(r.dias, 730);
    cerca(r.anios, 2, 1e-12);
    cerca(r.meses, 24, 1e-12);
    cerca(r.total, 1, 1e-9);
    cerca(r.simple, 0.5, 1e-9);
    cerca(r.mensual, 0.5 / 12, 1e-9);
    cerca(r.compuesta, Math.SQRT2 - 1, 1e-9);
    cerca(r.mensualComp, Math.pow(2, 1 / 24) - 1, 1e-9);
    cerca(r.valorDep, 1000 * banco, 1e-9);
    cerca(r.valorDep, 1083.14, 0.01);
    cerca(r.dif, 2000 - 1000 * banco, 1e-9);
    cerca(r.difPuntos, Math.SQRT2 - 1 - (Math.pow(1 + i4, 12) - 1), 1e-9);
    cerca(r.empate, 100 * banco, 1e-9);
    cerca(r.aniosIgualar, Math.log(2) / Math.log(1 + i4) / 12, 1e-9);
    ok(r.gana && !r.pierde, 'le gana al banco');
    igual(r.menosDeUnAnio, false);
    igual(r.racha.lado, 1);
    igual(r.racha.siempre, true, 'una línea que sube más rápido que el banco va por delante todos los días');
    cerca(r.adelante, 1, 1e-12);
  });
  prueba('Rentabilidad: menos de un mes no se anualiza, menos de un año se marca y el que pierde necesita subir para empatar', () => {
    const v = serie([100, 90, 95, 80]);
    const x = conN(A.inversionista(v, { entrada: v[0].t, monto: 500, hasta: null }, [], {}), 2);
    const r = R.calcular(x, 0.04);
    igual(r.dias, 3);
    igual(r.compuesta, null);
    igual(r.simple, null);
    ok(r.pierde && !r.gana, 'queda por debajo del banco');
    // Empieza el 1 ene 2020: 3 de los 31 días de enero
    cerca(r.empate, 100 * (1 + (i4 * 3) / 31), 1e-9);
    ok(r.distEmpate < 0, 'el precio está por debajo del de empate');
    igual(r.racha.lado, -1);
    igual(r.racha.siempre, true);
    const v2 = serie(Array.from({ length: 201 }, (_, i) => 100 + i * 0.1));
    const r2 = R.calcular(conN(A.inversionista(v2, { entrada: v2[0].t, monto: 1000, hasta: null }, [], {}), 3), 0.04);
    ok(r2.compuesta != null && r2.menosDeUnAnio, 'con 200 días se anualiza, pero queda marcado');
    igual(r2.difPuntos, null, 'con menos de un año no se restan puntos por año');
    // Con fecha de revisión: se mide hasta esa fecha
    const v3 = serie([100, 120, 150, 60]);
    const r3 = R.calcular(conN(A.inversionista(v3, { entrada: v3[0].t, monto: 1000, hasta: v3[2].t }, [], {}), 4), 0.04);
    igual(r3.dias, 2);
    cerca(r3.total, 0.5, 1e-12);
    igual(r3.alDia, false);
    igual(r3.serie.length, 3, 'la serie termina en la fecha de revisión');
  });

  /* ---------- Compradores, probabilidades e historia ---------- */
  prueba('Precio promedio de los compradores de un mes (ponderado por volumen)', () => {
    const t0 = A.dia('2022-03-01');
    const v = [{ t: t0, o: 100, h: 110, l: 90, c: 100, v: 1000, tb: 600 }, { t: t0 + DIA, o: 100, h: 220, l: 180, c: 200, v: 3000, tb: 1200 }];
    const cs = A.cohortes(v, t0, t0 + DIA, 'mes');
    igual(cs.length, 1);
    cerca(cs[0].precio, 175, 1e-9);
    cerca(cs[0].compra, 1800 / 4000, 1e-12);
  });
  prueba('Probabilidad de ganar: con un precio que solo sube, gana siempre', () => {
    const v = serie(Array.from({ length: 100 }, (_, i) => 100 + i));
    const p = A.probabilidades(v, null, null, [{ d: 30, nombre: '1 mes' }])[0];
    igual(p.n, 70);
    igual(p.prob, 1);
  });
  prueba('Historia: caídas de más de 50 % desde un máximo y su recuperación', () => {
    const v = serie([100, 200, 90, 80, 210, 300]);
    const h = A.historia(v, 0.5);
    igual(h.caidas.length, 1);
    cerca(h.caidas[0].pct, -0.6, 1e-12);
    igual(h.caidas[0].recup, v[4].t);
  });
  prueba('Contexto: distancia al máximo histórico', () => {
    const v = serie([100, 200, 150]);
    const c = A.contexto(v, v[2].t, []);
    cerca(c.dd, -0.25, 1e-12);
    igual(c.ath.t, v[1].t);
  });

  /* ---------- Con la historia real ---------- */
  async function historiaReal() {
    if (enNode) return A.desdeArchivo(JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'btc-diario.json'), 'utf8')));
    const r = await fetch('../data/btc-diario.json', { cache: 'no-cache' });
    return A.desdeArchivo(await r.json());
  }
  let real = null;
  prueba('Historia real: días seguidos, sin huecos y con precios coherentes', async () => {
    real = await historiaReal();
    const v = real.velas;
    ok(v.length > 5900, 'al menos 5.900 días');
    igual(v[0].t, A.dia('2010-07-17'));
    let saltos = 0;
    let malos = 0;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (i && x.t - v[i - 1].t !== DIA) saltos++;
      if (!(x.o > 0 && x.c > 0 && x.h >= Math.max(x.o, x.c) * 0.9999 && x.l <= Math.min(x.o, x.c) * 1.0001)) malos++;
    }
    igual(saltos, 0, 'días faltantes');
    igual(malos, 0, 'velas incoherentes');
  });
  prueba('El analista escribe todas las secciones sin números rotos', async () => {
    if (!real) real = await historiaReal();
    const v = real.velas;
    const ult = v[v.length - 1].t;
    const est = AN.estudiar(v, {
      a: v[0].t, b: ult, tf: '1M', umbral: 'auto',
      inversionistas: [
        { n: 1, entrada: A.dia('2017-12-17'), monto: 1000, hasta: null },
        { n: 2, entrada: A.dia('2020-03-12'), monto: 2500, hasta: null },
        { n: 3, entrada: A.dia('2013-12-04'), monto: 500, hasta: A.dia('2016-01-01') },
      ],
    });
    const secs = AN.informe(est);
    const ids = secs.map((s) => s.id);
    for (const id of ['periodo', 'movimientos', 'inversionistas', 'inv-1', 'inv-2', 'inv-3', 'comparacion', 'compradores', 'historia', 'cierre']) ok(ids.includes(id), 'falta la sección ' + id);
    ok(ids.indexOf('inversionistas') < ids.indexOf('movimientos'), 'los inversionistas van antes que el detalle del mercado');
    const txt = AN.texto(secs);
    ok(!/NaN|undefined|Infinity|null|\[object/.test(txt), 'hay un valor roto en el texto');
    ok(!/[{}]/.test(txt), 'quedó un número sin formato ({…}) en el texto');
    ok(!/ de el | a el /.test(txt), 'falta una contracción (del / al)');
    ok(!/\*\*/.test(txt), 'el texto plano no debe tener asteriscos');
    ok(/fecha de revisión/.test(secs.find((s) => s.id === 'inv-3').parrafos.join(' ')), 'el inversionista 3 tiene fecha de revisión');
    for (const s of secs) for (const p of s.parrafos) ok(p.length > 20, 'párrafo vacío en ' + s.id);
  });
  prueba('El analista también funciona con un periodo de pocos días y sin inversionistas', async () => {
    if (!real) real = await historiaReal();
    const v = real.velas;
    const ult = v[v.length - 1].t;
    const est = AN.estudiar(v, { a: ult - 9 * DIA, b: ult, tf: '1d', umbral: 'auto', inversionistas: [] });
    const txt = AN.texto(AN.informe(est));
    ok(txt.length > 400, 'texto demasiado corto');
    ok(!/NaN|undefined|Infinity/.test(txt), 'hay un valor roto en el texto');
  });
  prueba('El analista con el periodo de 2010 a 2012 (precios aproximados de Mt. Gox)', async () => {
    if (!real) real = await historiaReal();
    const v = real.velas;
    const est = AN.estudiar(v, { a: A.dia('2010-07-17'), b: A.dia('2012-11-27'), tf: '1w', umbral: 'auto', inversionistas: [{ n: 1, entrada: A.dia('2011-06-08'), monto: 100, hasta: null }] });
    const txt = AN.texto(AN.informe(est));
    ok(/Mt\. Gox/.test(txt), 'debe avisar que los precios son aproximados');
    ok(!/NaN|undefined|Infinity/.test(txt), 'hay un valor roto en el texto');
  });

  prueba('El analista de la rentabilidad escribe sin números rotos (historia real)', async () => {
    if (!real) real = await historiaReal();
    const v = real.velas;
    const ult = v[v.length - 1].t;
    const est = AN.estudiar(v, {
      a: v[0].t, b: ult, tf: '1M', umbral: 'auto',
      inversionistas: [
        { n: 1, entrada: A.dia('2017-12-17'), monto: 1000, hasta: null },
        { n: 2, entrada: A.dia('2020-03-12'), monto: 1000, hasta: null },
        { n: 3, entrada: A.dia('2013-12-04'), monto: 500, hasta: A.dia('2016-01-01') },
        { n: 4, entrada: ult - 200 * DIA, monto: 300, hasta: null },
        { n: 5, entrada: ult - 10 * DIA, monto: 300, hasta: null },
      ],
    });
    const filas = est.inversionistas.filter((x) => x.sim).map((x) => R.calcular(x, 0.04));
    igual(filas.length, 5);
    for (const f of filas) {
      cerca(f.valor, f.monto * (1 + f.total), 1e-6, 'valor del inversionista ' + f.n);
      if (f.compuesta != null) cerca(Math.pow(1 + f.compuesta, f.anios), 1 + f.total, 1e-9, 'la compuesta reconstruye el total');
    }
    const secs = R.informe(filas, 0.04);
    const ids = secs.map((s) => s.id);
    for (const id of ['resumen', 'r-1', 'r-2', 'r-3', 'r-4', 'r-5', 'lectura']) ok(ids.includes(id), 'falta la sección ' + id);
    const txt = AN.texto(secs);
    ok(!/NaN|undefined|Infinity|null|\[object/.test(txt), 'hay un valor roto en el texto');
    ok(!/ de el | a el /.test(txt), 'falta una contracción (del / al)');
    ok(!/Perdió −|llegó a estar −|caída de hasta −/.test(txt), 'doble negativo («perdió −20%»)');
    ok(/GIPS/.test(txt), 'debe avisar que con menos de un año anualizar es proyectar');
    ok(/interés compuesto mensual/.test(txt) && /0\.333% al mes/.test(txt) && /4\.07%/.test(txt), 'debe explicar que el banco suma 0.333% cada mes (4.07% efectivo)');
    ok(!/depósito al|frente al depósito/.test(txt), 'ya no se habla de un depósito anual: es el banco mensual');
    ok(/no tiene sentido anualizar/.test(secs.find((s) => s.id === 'r-5').parrafos.join(' ')), 'con 10 días no se anualiza');
    ok(/al 1 ene 2016/.test(secs.find((s) => s.id === 'r-3').parrafos.join(' ')), 'el inversionista 3 se mide hasta su fecha de revisión');
    for (const s of secs) for (const p of s.parrafos) ok(p.length > 20, 'párrafo vacío en ' + s.id);
  });

  /* ---------- Ejecutar ---------- */
  async function correr(informar) {
    const res = [];
    for (const p of pruebas) {
      try { await p.fn(); res.push({ nombre: p.nombre, ok: true }); } catch (e) { res.push({ nombre: p.nombre, ok: false, error: e && e.message ? e.message : String(e) }); }
      if (informar) informar(res[res.length - 1]);
    }
    return res;
  }
  if (enNode) {
    correr((r) => console.log((r.ok ? '✔ ' : '✘ ') + r.nombre + (r.ok ? '' : '\n    ' + r.error))).then((res) => {
      const mal = res.filter((r) => !r.ok).length;
      console.log('\n' + (res.length - mal) + ' de ' + res.length + ' pruebas pasaron');
      process.exitCode = mal ? 1 : 0;
    });
  } else root.correrPruebas = correr;
})(typeof self !== 'undefined' ? self : this);
