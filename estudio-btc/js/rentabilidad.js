/* Rentabilidad anual de cada inversionista y su comparación con un depósito a interés compuesto (pestaña
   «Rentabilidad anual»). Lógica pura: funciona en el navegador (window.EB.rentabilidad) y en Node (module.exports)
   para las pruebas. Parte de lo que ya calculó analisis.inversionista (la inversión de cada uno, día a día).
   En el texto, **así** = negrita. */
(function (root, factory) {
  const F = typeof module === 'object' && module.exports ? require('./formato.js') : root.EB.fmt;
  const mod = factory(F);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.EB = root.EB || {}).rentabilidad = mod;
})(typeof self !== 'undefined' ? self : this, function (F) {
  'use strict';

  const DIA = 86400000;
  const ANIO = 365; // días por año (convención financiera actual/365)
  const MIN_DIAS = 30; // con menos de un mes no se anualiza
  const isNum = (x) => typeof x === 'number' && isFinite(x);

  /* Lo que vale un depósito a interés compuesto: monto × (1 + tasa)^(días ÷ 365). */
  const deposito = (monto, tasa, dias) => monto * Math.pow(1 + tasa, dias / ANIO);

  /* La tasa sin decimales de sobra: 4% · 4.5% · 4.25% */
  function tasaTxt(t) {
    const x = t * 100;
    const d = Math.abs(x - Math.round(x)) < 1e-9 ? 0 : Math.abs(x * 10 - Math.round(x * 10)) < 1e-9 ? 1 : 2;
    return F.pct(t, d);
  }

  /* x: un inversionista de analisis.inversionista (con x.sim y x.n). tasa: fracción anual (0.04 = 4 %).
     Devuelve la ganancia total; repartida por año (simple = total ÷ años) y anual compuesta (la tasa fija que lleva de lo
     que puso a lo que tiene); lo que tendría en el depósito; el día a día frente al depósito y el precio de BTC con el
     que su inversión valdría lo mismo que el depósito (precio de empate). */
  function calcular(x, tasa) {
    if (!x || !x.sim || !isNum(tasa) || tasa <= -1) return null;
    const s = x.sim;
    const monto = s.fin.inv;
    if (!(monto > 0)) return null;
    const dias = Math.max(0, Math.round((s.b - s.a) / DIA));
    const anios = dias / ANIO;
    const valor = s.fin.valor;
    const mult = valor / monto;
    const total = mult - 1;
    const anualiza = dias >= MIN_DIAS;
    const simple = anualiza ? total / anios : null;
    const mensual = anualiza ? total / (anios * 12) : null;
    const compuesta = anualiza ? Math.pow(mult, 1 / anios) - 1 : null;
    const valorDep = deposito(monto, tasa, dias);
    const dif = valor - valorDep;
    const tol = monto * 1e-9;
    // Día a día, mientras la mantuvo: su inversión en BTC frente al depósito
    const serie = [];
    let adelante = 0;
    for (const p of s.serie) {
      if (p.tras) break;
      const dep = deposito(monto, tasa, (p.t - s.a) / DIA);
      serie.push({ t: p.t, valor: p.valor, dep });
      if (serie.length > 1 && p.valor - dep > tol) adelante++;
    }
    // De qué lado terminó (por delante o por detrás del depósito) y desde cuándo está de ese lado sin interrupción
    const lado = (q) => (q.valor - q.dep > tol ? 1 : q.valor - q.dep < -tol ? -1 : 0);
    let racha = null;
    if (serie.length > 1) {
      const l = lado(serie[serie.length - 1]);
      let k = serie.length - 1;
      while (k > 1 && lado(serie[k - 1]) === l) k--;
      racha = { lado: l, desde: serie[k].t, siempre: k === 1 };
    }
    const empate = x.precio * Math.pow(1 + tasa, dias / ANIO);
    return {
      n: x.n, a: s.a, b: s.b, alDia: s.alDia, monto, valor, btc: s.fin.btc, precio: x.precio, precioFin: s.fin.precio,
      dias, anios, total, ganancia: valor - monto, anualiza, menosDeUnAnio: dias < ANIO,
      simple, mensual, compuesta,
      // Los puntos por año solo con un año o más: con menos, la tasa anual es una proyección y la resta pierde sentido
      tasa, valorDep, ganDep: valorDep - monto, dif, difPuntos: compuesta == null || dias < ANIO ? null : compuesta - tasa,
      gana: dif > tol, pierde: dif < -tol,
      adelante: serie.length > 1 ? adelante / (serie.length - 1) : null,
      racha,
      empate, distEmpate: s.fin.precio / empate - 1,
      aniosIgualar: mult > 1 && tasa > 0 ? Math.log(mult) / Math.log(1 + tasa) : null,
      peor: s.peor && s.peor.pct < -0.0005 ? { pct: s.peor.pct, t: s.peor.t } : null,
      serie,
    };
  }

  /* Todos juntos: lo que pusieron, lo que valen en BTC y lo que valdrían en el depósito. */
  function resumen(filas) {
    const fs = (filas || []).filter(Boolean);
    const suma = (k) => fs.reduce((a, f) => a + f[k], 0);
    const puso = suma('monto');
    const vale = suma('valor');
    const dep = suma('valorDep');
    return { n: fs.length, puso, vale, dep, dif: vale - dep, ganan: fs.filter((f) => f.gana), pierden: fs.filter((f) => f.pierde) };
  }

  /* ---------- Texto del analista ---------- */
  const b = (s) => '**' + s + '**';
  const fc = (t) => F.fecha(t, 'corta');
  const unir = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);
  const anual = (f) => (f.compuesta != null ? F.pctS(f.compuesta) + ' anual' + (f.menosDeUnAnio ? '*' : '') : F.pctS(f.total) + ' en ' + F.duracion(f.dias));
  const clave = (f) => (f.compuesta != null ? f.compuesta : f.total);
  const aniosTxt = (x) => F.num(x, x < 10 ? 1 : 0) + (Math.abs(x - 1) < 0.05 ? ' año' : ' años');
  const nombres = (fs) => (fs.length === 1 ? 'el inversionista ' + fs[0].n + ' (' + anual(fs[0]) + ')' : 'los inversionistas ' + unir(fs.map((f) => f.n + ' (' + anual(f) + ')')));

  function parrafos(f, T) {
    const P = [];
    const hoy = f.alDia;
    if (f.dias === 0) {
      P.push('Entró hoy: todavía no hay tiempo que repartir ni intereses que comparar.');
      return P;
    }
    const hastaTxt = hoy ? 'a hoy' : 'al ' + fc(f.b);
    const gp = f.total >= 0.0005 ? 'Ganó ' + b(F.pctS(f.total)) + ' en total (' + F.usd(f.ganancia, { sign: true }) + ')' : f.total <= -0.0005 ? 'Perdió ' + b(F.pct(-f.total)) + ' en total (' + F.usd(-f.ganancia) + ')' : 'Quedó igual que al entrar';
    // 1. El tiempo y la rentabilidad por año
    if (!f.anualiza) {
      P.push('La mantuvo solo ' + b(F.duracion(f.dias)) + ' (del ' + fc(f.a) + ' ' + hastaTxt + '). ' + gp + '. Con menos de un mes no tiene sentido anualizar: cualquier movimiento chico, llevado a un año, se vuelve enorme.');
    } else {
      let t = 'Mantuvo su inversión ' + b(F.duracion(f.dias)) + ' (del ' + fc(f.a) + ' ' + hastaTxt + ', ' + F.num(f.anios, f.anios < 10 ? 2 : 1) + ' años). ' + gp + '. ';
      t += 'Dividido entre los años que la mantuvo, son ' + b(F.pctS(f.simple) + ' por año') + ' (' + F.pctS(f.mensual) + ' por mes). ';
      t += 'Con interés compuesto, es decir, la tasa fija que reinvirtiendo año tras año lleva de lo que puso a lo que ' + (hoy ? 'tiene' : 'tenía') + ', equivale a ' + b(F.pctS(f.compuesta) + ' anual') + '.';
      if (f.menosDeUnAnio) t += ' Como la mantuvo menos de un año, esa tasa anual es una proyección: supone que el resto del año se repite lo mismo.';
      P.push(t);
    }
    // 2. Frente al depósito
    let d = 'Si esos ' + F.usd(f.monto) + ' hubieran estado en un depósito al ' + T + ' anual compuesto, ' + (hoy ? 'hoy serían ' : 'al ' + fc(f.b) + ' habrían sido ') + b(F.usd(f.valorDep)) + ' (' + F.usd(f.ganDep, { sign: true }) + ' de intereses). ';
    if (f.gana) {
      d += 'BTC le dio ' + b(F.usd(f.dif) + ' más') + (f.difPuntos != null ? ', ' + F.num(f.difPuntos * 100, 1) + ' puntos más por año' : '') + '.';
      if (f.aniosIgualar != null && f.aniosIgualar > f.anios * 1.5) d += ' Al ' + T + ', el depósito habría necesitado ' + b(aniosTxt(f.aniosIgualar)) + ' para llegar a lo mismo.';
    } else if (f.pierde) {
      d += 'Frente al depósito ' + (hoy ? 'le faltan ' : 'le faltaban ') + b(F.usd(-f.dif)) + (f.difPuntos != null ? ', ' + F.num(-f.difPuntos * 100, 1) + ' puntos menos por año' : '') + '.';
      if (f.total >= 0.0005) d += ' Ganó, pero menos que el depósito.';
    } else d += 'Quedó prácticamente igual que el depósito.';
    P.push(d);
    // 3. El camino: cuánto tiempo estuvo por delante y qué tuvo que aguantar
    let c = '';
    const r = f.racha;
    const pctDias = (x) => F.pct(x, x > 0 && x < 0.1 ? 1 : 0);
    if (r && r.lado > 0) c = r.siempre ? 'Estuvo por delante del depósito todos los días.' : 'Estuvo por delante del depósito el ' + pctDias(f.adelante) + ' de los días; ' + (hoy ? 'le gana sin interrupción desde el ' : 'le ganaba sin interrupción desde el ') + fc(r.desde) + '.';
    else if (r && r.lado < 0) c = r.siempre ? 'Nunca estuvo por delante del depósito.' : 'Estuvo por delante del depósito el ' + pctDias(f.adelante) + ' de los días, pero ' + (hoy ? 'está por debajo desde el ' : 'estaba por debajo desde el ') + fc(r.desde) + '.';
    if (f.peor) c += (f.gana ? ' Para lograrlo tuvo que aguantar una caída de hasta ' + b(F.pct(-f.peor.pct)) + ' sobre lo que puso (el ' + fc(f.peor.t) + '), algo que en un depósito no pasa.' : ' En el camino llegó a estar ' + b(F.pct(-f.peor.pct)) + ' por debajo de lo que puso (el ' + fc(f.peor.t) + ').');
    else c += ' Nunca estuvo por debajo de lo que puso.';
    P.push(c.trim());
    // 4. El precio de empate
    const sobre = F.pctS(f.empate / f.precioFin - 1);
    if (f.gana) P.push(hoy ? 'Aunque BTC bajara hasta ' + b(F.price(f.empate)) + ' (' + sobre + ' desde hoy), todavía empataría con el depósito.' : 'A esa fecha, aunque BTC hubiera bajado hasta ' + b(F.price(f.empate)) + ' (' + sobre + '), todavía habría empatado con el depósito.');
    else if (f.pierde) P.push(hoy ? 'Para empatar con el depósito, BTC tendría que subir a ' + b(F.price(f.empate)) + ' (' + sobre + ' desde hoy)' + (f.tasa > 0 ? ', y esa meta sube ' + T + ' cada año que pasa' : '') + '.' : 'A esa fecha, para empatar con el depósito BTC tenía que estar en ' + b(F.price(f.empate)) + ' (' + sobre + ' sobre el precio de ese día).');
    return P;
  }

  /* filas: resultado de calcular() para cada inversionista. Secciones { id, n, titulo, parrafos } como las del analista. */
  function informe(filas, tasa) {
    const fs = (filas || []).filter(Boolean);
    if (!fs.length) return [];
    const T = tasaTxt(tasa);
    const r = resumen(fs);
    const S = [];
    // En resumen
    const R = [];
    const gan = r.ganan.slice().sort((p, q) => clave(q) - clave(p));
    const per = r.pierden.slice().sort((p, q) => clave(p) - clave(q));
    if (fs.length === 1) {
      const f = fs[0];
      R.push('El inversionista ' + f.n + (f.gana ? ' le ganó' : f.pierde ? ' quedó por debajo de' : ' empató con') + ' un depósito al ' + T + ' anual compuesto: ' + b(anual(f)) + (f.compuesta != null ? ' frente a ' + T + ' anual.' : '.'));
    } else {
      let t;
      if (!gan.length) t = 'Ninguno de los ' + fs.length + ' inversionistas le ganó a un depósito al ' + T + ' anual compuesto: ' + nombres(per.length ? per : fs) + '.';
      else if (gan.length === fs.length) t = 'Los ' + fs.length + ' inversionistas le ganaron a un depósito al ' + T + ' anual compuesto: ' + nombres(gan) + '.';
      else {
        t = 'De los ' + fs.length + ' inversionistas, ' + (gan.length === 1 ? 'uno le ganó' : gan.length + ' le ganaron') + ' a un depósito al ' + T + ' anual compuesto: ' + nombres(gan) + '.';
        if (per.length) t += ' ' + (per.length === 1 ? 'Quedó por debajo ' : 'Quedaron por debajo ') + nombres(per) + '.';
      }
      R.push(t);
      const corte = fs.some((f) => !f.alDia);
      R.push('Todos juntos pusieron ' + F.usd(r.puso) + '. Con BTC ' + (corte ? 'llegaron a' : 'hoy tienen') + ' ' + b(F.usd(r.vale)) + (corte ? ' (contando a cada uno hasta su fecha de revisión o hasta hoy)' : '') + '; al ' + T + ' ' + (corte ? 'habrían llegado a' : 'tendrían') + ' ' + b(F.usd(r.dep)) + ': BTC ' + (r.dif >= 0 ? 'dejó ' + b(F.usd(r.dif) + ' más') : 'dejó ' + b(F.usd(-r.dif) + ' menos')) + '.');
    }
    S.push({ id: 'resumen', titulo: 'En resumen', parrafos: R });
    // Cada inversionista
    for (const f of fs) S.push({ id: 'r-' + f.n, n: f.n, titulo: 'Inversionista ' + f.n + ' · entró el ' + fc(f.a), parrafos: parrafos(f, T) });
    // Cómo leer los números
    const L = [];
    const ej = fs.filter((f) => f.compuesta != null && !f.menosDeUnAnio).sort((p, q) => Math.abs(q.simple - q.compuesta) - Math.abs(p.simple - p.compuesta))[0];
    L.push(b('Por año (simple)') + ' es la ganancia total dividida entre los años: fácil de calcular, pero en plazos largos exagera, porque no toma en cuenta que lo ganado también gana.' + (ej && Math.abs(ej.simple - ej.compuesta) > 0.02 ? ' Por ejemplo, el inversionista ' + ej.n + ' tiene ' + F.pctS(ej.simple) + ' por año simple, pero ' + F.pctS(ej.compuesta) + ' anual compuesto.' : ''));
    L.push('Para comparar con un depósito a interés compuesto, la medida correcta es la ' + b('anual compuesta') + ' (TCAC, o CAGR en inglés): la tasa fija que, reinvirtiendo cada año, lleva de lo que se puso a lo que se tiene.');
    if (fs.some((f) => f.anualiza && f.menosDeUnAnio)) L.push('Con menos de un año, anualizar es proyectar: las normas internacionales para presentar rendimientos (GIPS) piden no anualizar plazos menores a un año. Aquí van marcados con un asterisco (*).');
    if (fs.some((f) => f.dias > 0 && !f.anualiza)) L.push('Con menos de un mes no se anualiza: solo se muestra lo que ganó o perdió.');
    L.push('El depósito rinde el ' + T + ' efectivo anual con los intereses reinvertidos (calculado día a día de forma equivalente), sin impuestos ni inflación. BTC se valora al precio de cierre de cada día, sin comisiones.');
    L.push('Un depósito no baja nunca; BTC sí. Por eso, además de la rentabilidad, conviene mirar cuánto tuvo que aguantar cada uno en el camino. Es un estudio educativo con precios históricos: no es asesoría financiera.');
    S.push({ id: 'lectura', titulo: 'Cómo leer estos números', parrafos: L });
    return S;
  }

  return { ANIO, MIN_DIAS, deposito, tasaTxt, calcular, resumen, informe };
});
