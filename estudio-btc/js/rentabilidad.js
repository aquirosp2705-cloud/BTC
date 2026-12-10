/* Rentabilidad anual de cada inversionista y su comparación con el banco (pestaña «Rentabilidad anual»).
   El banco paga una tasa anual con interés compuesto mensual: cada mes suma al saldo la tasa ÷ 12.
   Lógica pura: funciona en el navegador (window.EB.rentabilidad) y en Node (module.exports) para las pruebas.
   Parte de lo que ya calculó analisis.inversionista (la inversión de cada uno, día a día). En el texto, **así** = negrita. */
(function (root, factory) {
  const F = typeof module === 'object' && module.exports ? require('./formato.js') : root.EB.fmt;
  const mod = factory(F);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.EB = root.EB || {}).rentabilidad = mod;
})(typeof self !== 'undefined' ? self : this, function (F) {
  'use strict';

  const DIA = 86400000;
  const ANIO = 365; // días por año para anualizar BTC (convención financiera actual/365)
  const MIN_DIAS = 30; // con menos de un mes no se anualiza
  const isNum = (x) => typeof x === 'number' && isFinite(x);

  /* ---------- El banco: interés compuesto mensual ---------- */
  // La fecha t0 corrida n meses, el mismo día del mes (o el último, si ese día no existe: 31 ene → 28 feb → 31 mar)
  function sumarMeses(t0, n) {
    const d = new Date(t0);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + n;
    const ultimo = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Date.UTC(y, m, Math.min(d.getUTCDate(), ultimo)) + (((t0 % DIA) + DIA) % DIA);
  }
  /* Meses entre a y t: los completos (n, cada uno cierra el mismo día del mes en que entró) y la parte del mes en curso. */
  function meses(a, t) {
    if (!(t > a)) return { n: 0, frac: 0, total: 0 };
    const da = new Date(a);
    const dt = new Date(t);
    let n = (dt.getUTCFullYear() - da.getUTCFullYear()) * 12 + (dt.getUTCMonth() - da.getUTCMonth());
    while (n > 0 && sumarMeses(a, n) > t) n--;
    while (sumarMeses(a, n + 1) <= t) n++;
    const ini = sumarMeses(a, n);
    const frac = (t - ini) / (sumarMeses(a, n + 1) - ini);
    return { n, frac, total: n + frac };
  }
  /* Cuánto crece $1 en el banco de a a t: cada mes completo suma la tasa ÷ 12 al saldo (compuesto); los días del mes en
     curso ganan su parte proporcional sobre ese saldo (todavía sin sumarse). */
  function factorBanco(tasa, a, t) {
    const m = meses(a, t);
    const i = tasa / 12;
    return Math.pow(1 + i, m.n) * (1 + i * m.frac);
  }
  const deposito = (monto, tasa, a, t) => monto * factorBanco(tasa, a, t);
  // Tasa efectiva anual: lo que rinde en un año con los intereses de cada mes ganando intereses (4% mensual → 4.07%)
  const efectiva = (tasa) => Math.pow(1 + tasa / 12, 12) - 1;

  /* Porcentajes sin ceros de sobra: 4% · 4.5% · 0.333% · 4.07% */
  function pctCorto(f, maxD) {
    const x = f * 100;
    let d = maxD;
    while (d > 0 && Math.abs(x * Math.pow(10, d - 1) - Math.round(x * Math.pow(10, d - 1))) < 1e-7) d--;
    return F.pct(f, d);
  }
  const tasaTxt = (t) => pctCorto(t, 2);
  const mesTxt = (t) => pctCorto(t / 12, 3);
  const efTxt = (t) => pctCorto(efectiva(t), 2);

  /* x: un inversionista de analisis.inversionista (con x.sim y x.n). tasa: fracción anual del banco (0.04 = 4 %).
     Devuelve la ganancia total; repartida por año (simple = total ÷ años), anual compuesta (la tasa fija que lleva de lo
     que puso a lo que tiene) y mensual compuesta (lo mismo, mes a mes, como el banco); lo que tendría en el banco; el día
     a día frente al banco y el precio de BTC con el que su inversión valdría lo mismo que el banco (precio de empate). */
  function calcular(x, tasa) {
    if (!x || !x.sim || !isNum(tasa) || tasa < 0) return null;
    const s = x.sim;
    const monto = s.fin.inv;
    if (!(monto > 0)) return null;
    const dias = Math.max(0, Math.round((s.b - s.a) / DIA));
    const anios = dias / ANIO;
    const m = meses(s.a, s.b);
    const valor = s.fin.valor;
    const mult = valor / monto;
    const total = mult - 1;
    const anualiza = dias >= MIN_DIAS;
    const simple = anualiza ? total / anios : null;
    const mensual = anualiza ? total / (anios * 12) : null;
    const compuesta = anualiza ? Math.pow(mult, 1 / anios) - 1 : null;
    const mensualComp = anualiza && m.total > 0 ? Math.pow(mult, 1 / m.total) - 1 : null;
    const fBanco = factorBanco(tasa, s.a, s.b);
    const valorDep = monto * fBanco;
    const dif = valor - valorDep;
    const tol = monto * 1e-9;
    const tasaEf = efectiva(tasa);
    // Día a día, mientras la mantuvo: su inversión en BTC frente al banco
    const serie = [];
    let adelante = 0;
    for (const p of s.serie) {
      if (p.tras) break;
      const dep = monto * factorBanco(tasa, s.a, p.t);
      serie.push({ t: p.t, valor: p.valor, dep });
      if (serie.length > 1 && p.valor - dep > tol) adelante++;
    }
    // De qué lado terminó (por delante o por detrás del banco) y desde cuándo está de ese lado sin interrupción
    const lado = (q) => (q.valor - q.dep > tol ? 1 : q.valor - q.dep < -tol ? -1 : 0);
    let racha = null;
    if (serie.length > 1) {
      const l = lado(serie[serie.length - 1]);
      let k = serie.length - 1;
      while (k > 1 && lado(serie[k - 1]) === l) k--;
      racha = { lado: l, desde: serie[k].t, siempre: k === 1 };
    }
    // El precio de empate crece igual que el dinero en el banco
    const empate = x.precio * fBanco;
    return {
      n: x.n, a: s.a, b: s.b, alDia: s.alDia, monto, valor, btc: s.fin.btc, precio: x.precio, precioFin: s.fin.precio,
      dias, anios, meses: m.total, total, ganancia: valor - monto, anualiza, menosDeUnAnio: dias < ANIO,
      simple, mensual, compuesta, mensualComp,
      tasa, tasaMes: tasa / 12, tasaEf, valorDep, ganDep: valorDep - monto, dif,
      // Puntos por año frente a la tasa efectiva del banco, solo con un año o más: con menos, la tasa anual es una
      // proyección y la resta pierde sentido
      difPuntos: compuesta == null || dias < ANIO ? null : compuesta - tasaEf,
      gana: dif > tol, pierde: dif < -tol,
      adelante: serie.length > 1 ? adelante / (serie.length - 1) : null,
      racha,
      empate, distEmpate: s.fin.precio / empate - 1,
      // Años que el banco necesitaría para multiplicar el dinero lo mismo que BTC (meses ÷ 12)
      aniosIgualar: mult > 1 && tasa > 0 ? Math.log(mult) / Math.log(1 + tasa / 12) / 12 : null,
      peor: s.peor && s.peor.pct < -0.0005 ? { pct: s.peor.pct, t: s.peor.t } : null,
      serie,
    };
  }

  /* Todos juntos: lo que pusieron, lo que valen en BTC y lo que valdrían en el banco. */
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

  function parrafos(f, T, TM, TE) {
    const P = [];
    const hoy = f.alDia;
    if (f.dias === 0) {
      P.push('Entró hoy: todavía no hay tiempo que repartir ni intereses que comparar.');
      return P;
    }
    const hastaTxt = hoy ? 'a hoy' : 'al ' + fc(f.b);
    const gp = f.total >= 0.0005 ? 'Ganó ' + b(F.pctS(f.total)) + ' en total (' + F.usd(f.ganancia, { sign: true }) + ')' : f.total <= -0.0005 ? 'Perdió ' + b(F.pct(-f.total)) + ' en total (' + F.usd(-f.ganancia) + ')' : 'Quedó igual que al entrar';
    // 1. El tiempo y la rentabilidad por año y por mes
    if (!f.anualiza) {
      P.push('La mantuvo solo ' + b(F.duracion(f.dias)) + ' (del ' + fc(f.a) + ' ' + hastaTxt + '). ' + gp + '. Con menos de un mes no tiene sentido anualizar: cualquier movimiento chico, llevado a un año, se vuelve enorme.');
    } else {
      let t = 'Mantuvo su inversión ' + b(F.duracion(f.dias)) + ' (del ' + fc(f.a) + ' ' + hastaTxt + ', ' + F.num(f.anios, f.anios < 10 ? 2 : 1) + ' años). ' + gp + '. ';
      t += 'Dividido entre los años que la mantuvo, son ' + b(F.pctS(f.simple) + ' por año') + ' (' + F.pctS(f.mensual) + ' por mes). ';
      t += 'Con interés compuesto, es decir, la tasa fija que reinvirtiendo lleva de lo que puso a lo que ' + (hoy ? 'tiene' : 'tenía') + ', equivale a ' + b(F.pctS(f.compuesta) + ' anual') + (f.mensualComp != null ? ', o ' + b(F.pctS(f.mensualComp) + ' cada mes') + ' (el banco: ' + TM + ' al mes)' : '') + '.';
      if (f.menosDeUnAnio) t += ' Como la mantuvo menos de un año, la tasa anual es una proyección: supone que el resto del año se repite lo mismo.';
      P.push(t);
    }
    // 2. Frente al banco
    let d = 'Si esos ' + F.usd(f.monto) + ' hubieran estado en el banco al ' + T + ' anual con interés compuesto mensual (' + TM + ' cada mes, que se suma al saldo), ' + (hoy ? 'hoy serían ' : 'al ' + fc(f.b) + ' habrían sido ') + b(F.usd(f.valorDep)) + ' (' + F.usd(f.ganDep, { sign: true }) + ' de intereses). ';
    if (f.gana) {
      d += 'BTC le dio ' + b(F.usd(f.dif) + ' más') + (f.difPuntos != null ? ', ' + F.num(f.difPuntos * 100, 1) + ' puntos más por año que el ' + TE + ' efectivo del banco' : '') + '.';
      if (f.aniosIgualar != null && f.aniosIgualar > f.anios * 1.5) d += ' Al ' + T + ', el banco habría necesitado ' + b(aniosTxt(f.aniosIgualar)) + ' para llegar a lo mismo.';
    } else if (f.pierde) {
      d += 'Frente al banco ' + (hoy ? 'le faltan ' : 'le faltaban ') + b(F.usd(-f.dif)) + (f.difPuntos != null ? ', ' + F.num(-f.difPuntos * 100, 1) + ' puntos menos por año que el ' + TE + ' efectivo del banco' : '') + '.';
      if (f.total >= 0.0005) d += ' Ganó, pero menos que el banco.';
    } else d += 'Quedó prácticamente igual que el banco.';
    P.push(d);
    // 3. El camino: cuánto tiempo estuvo por delante y qué tuvo que aguantar
    let c = '';
    const r = f.racha;
    const pctDias = (x) => F.pct(x, x > 0 && x < 0.1 ? 1 : 0);
    if (r && r.lado > 0) c = r.siempre ? 'Estuvo por delante del banco todos los días.' : 'Estuvo por delante del banco el ' + pctDias(f.adelante) + ' de los días; ' + (hoy ? 'le gana sin interrupción desde el ' : 'le ganaba sin interrupción desde el ') + fc(r.desde) + '.';
    else if (r && r.lado < 0) c = r.siempre ? 'Nunca estuvo por delante del banco.' : 'Estuvo por delante del banco el ' + pctDias(f.adelante) + ' de los días, pero ' + (hoy ? 'está por debajo desde el ' : 'estaba por debajo desde el ') + fc(r.desde) + '.';
    if (f.peor) c += (f.gana ? ' Para lograrlo tuvo que aguantar una caída de hasta ' + b(F.pct(-f.peor.pct)) + ' sobre lo que puso (el ' + fc(f.peor.t) + '), algo que en el banco no pasa.' : ' En el camino llegó a estar ' + b(F.pct(-f.peor.pct)) + ' por debajo de lo que puso (el ' + fc(f.peor.t) + ').');
    else c += ' Nunca estuvo por debajo de lo que puso.';
    P.push(c.trim());
    // 4. El precio de empate
    const sobre = F.pctS(f.empate / f.precioFin - 1);
    if (f.gana) P.push(hoy ? 'Aunque BTC bajara hasta ' + b(F.price(f.empate)) + ' (' + sobre + ' desde hoy), todavía empataría con el banco.' : 'A esa fecha, aunque BTC hubiera bajado hasta ' + b(F.price(f.empate)) + ' (' + sobre + '), todavía habría empatado con el banco.');
    else if (f.pierde) P.push(hoy ? 'Para empatar con el banco, BTC tendría que subir a ' + b(F.price(f.empate)) + ' (' + sobre + ' desde hoy)' + (f.tasa > 0 ? ', y esa meta sube ' + TM + ' cada mes que pasa' : '') + '.' : 'A esa fecha, para empatar con el banco BTC tenía que estar en ' + b(F.price(f.empate)) + ' (' + sobre + ' sobre el precio de ese día).');
    return P;
  }

  /* filas: resultado de calcular() para cada inversionista. Secciones { id, n, titulo, parrafos } como las del analista. */
  function informe(filas, tasa) {
    const fs = (filas || []).filter(Boolean);
    if (!fs.length) return [];
    const T = tasaTxt(tasa);
    const TM = mesTxt(tasa);
    const TE = efTxt(tasa);
    const banco = ' al ' + T + ' anual con interés compuesto mensual';
    const r = resumen(fs);
    const S = [];
    // En resumen
    const R = [];
    const gan = r.ganan.slice().sort((p, q) => clave(q) - clave(p));
    const per = r.pierden.slice().sort((p, q) => clave(p) - clave(q));
    if (fs.length === 1) {
      const f = fs[0];
      R.push('El inversionista ' + f.n + (f.gana ? ' le ganó al banco' : f.pierde ? ' quedó por debajo del banco' : ' empató con el banco') + banco + ': ' + b(anual(f)) + (f.compuesta != null ? ' frente al ' + TE + ' efectivo anual del banco.' : '.'));
      R.push('Puso ' + F.usd(f.monto) + '. Con BTC ' + (f.alDia ? 'hoy tiene ' : 'llegó a ') + b(F.usd(f.valor)) + '; en el banco ' + (f.alDia ? 'tendría ' : 'habría llegado a ') + b(F.usd(f.valorDep)) + '.');
    } else {
      let t;
      if (!gan.length) t = 'Ninguno de los ' + fs.length + ' inversionistas le ganó al banco' + banco + ': ' + nombres(per.length ? per : fs) + '.';
      else if (gan.length === fs.length) t = 'Los ' + fs.length + ' inversionistas le ganaron al banco' + banco + ': ' + nombres(gan) + '.';
      else {
        t = 'De los ' + fs.length + ' inversionistas, ' + (gan.length === 1 ? 'uno le ganó' : gan.length + ' le ganaron') + ' al banco' + banco + ': ' + nombres(gan) + '.';
        if (per.length) t += ' ' + (per.length === 1 ? 'Quedó por debajo ' : 'Quedaron por debajo ') + nombres(per) + '.';
      }
      R.push(t);
      const corte = fs.some((f) => !f.alDia);
      R.push('Todos juntos pusieron ' + F.usd(r.puso) + '. Con BTC ' + (corte ? 'llegaron a' : 'hoy tienen') + ' ' + b(F.usd(r.vale)) + (corte ? ' (contando a cada uno hasta su fecha de revisión o hasta hoy)' : '') + '; en el banco ' + (corte ? 'habrían llegado a' : 'tendrían') + ' ' + b(F.usd(r.dep)) + ': BTC ' + (r.dif >= 0 ? 'dejó ' + b(F.usd(r.dif) + ' más') : 'dejó ' + b(F.usd(-r.dif) + ' menos')) + '.');
    }
    S.push({ id: 'resumen', titulo: 'En resumen', parrafos: R });
    // Cada inversionista
    for (const f of fs) S.push({ id: 'r-' + f.n, n: f.n, titulo: 'Inversionista ' + f.n + ' · entró el ' + fc(f.a), parrafos: parrafos(f, T, TM, TE) });
    // Cómo leer los números
    const L = [];
    const ej = fs.filter((f) => f.compuesta != null && !f.menosDeUnAnio).sort((p, q) => Math.abs(q.simple - q.compuesta) - Math.abs(p.simple - p.compuesta))[0];
    L.push(b('Por año (simple)') + ' es la ganancia total dividida entre los años: fácil de calcular, pero en plazos largos exagera, porque no toma en cuenta que lo ganado también gana.' + (ej && Math.abs(ej.simple - ej.compuesta) > 0.02 ? ' Por ejemplo, el inversionista ' + ej.n + ' tiene ' + F.pctS(ej.simple) + ' por año simple, pero ' + F.pctS(ej.compuesta) + ' anual compuesto.' : ''));
    L.push('Para comparar con el banco, la medida correcta es la ' + b('anual compuesta') + ' (TCAC, o CAGR en inglés): la tasa fija que, reinvirtiendo, lleva de lo que se puso a lo que se tiene.' + (tasa > 0 ? ' Se compara con la tasa ' + b('efectiva') + ' del banco: ' + T + ' anual con interés compuesto mensual equivale a ' + TE + ' al año, porque cada mes los intereses también ganan intereses. La ' + b('mensual compuesta') + ' es lo mismo mes a mes, y se compara con el ' + TM + ' que el banco suma cada mes.' : ''));
    if (fs.some((f) => f.anualiza && f.menosDeUnAnio)) L.push('Con menos de un año, anualizar es proyectar: las normas internacionales para presentar rendimientos (GIPS) piden no anualizar plazos menores a un año. Aquí van marcados con un asterisco (*).');
    if (fs.some((f) => f.dias > 0 && !f.anualiza)) L.push('Con menos de un mes no se anualiza: solo se muestra lo que ganó o perdió.');
    L.push('Cómo se calcula el banco: el ' + T + ' anual se divide en 12 (' + TM + ' al mes) y se suma al saldo cada mes, el mismo día en que entró el dinero; en el mes en curso, los días que van ganan su parte proporcional. Sin impuestos ni inflación. BTC se valora al precio de cierre de cada día, sin comisiones.');
    L.push('El saldo en el banco no baja nunca; BTC sí. Por eso, además de la rentabilidad, conviene mirar cuánto tuvo que aguantar cada uno en el camino. Es un estudio educativo con precios históricos: no es asesoría financiera.');
    S.push({ id: 'lectura', titulo: 'Cómo leer estos números', parrafos: L });
    return S;
  }

  return { ANIO, MIN_DIAS, meses, sumarMeses, factorBanco, deposito, efectiva, tasaTxt, mesTxt, efTxt, calcular, resumen, informe };
});
