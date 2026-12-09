/* Calendario de próximos eventos del mercado (EE. UU.) en hora de Ecuador. Lógica pura, sin dependencias.
   Funciona en el navegador (window.CC.events) y en Node (module.exports) para las pruebas.

   Fuentes oficiales (no hay una fuente gratuita que se pueda leer desde la app, así que las fechas van aquí):
   - Reserva Federal: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm (calendario 2027 revisado el 12-nov-2026)
   - BLS (empleo, IPC, IPP, JOLTS): https://www.bls.gov/schedule/news_release/
   - BEA (PIB y PCE): https://www.bea.gov/news/schedule
   Revisadas el 8-dic-2026. Cubren hasta diciembre de 2027: al acercarse esa fecha hay que agregar 2028.
   También están las de octubre y noviembre de 2026 que ya salieron (agregadas el 9-dic-2026) para «Ya salieron»;
   sus resultados están en data/resultados.json.
   Las horas oficiales están en hora de Nueva York; se convierten a hora de Ecuador (UTC−5 todo el año), así que
   cuando EE. UU. está en horario de verano (marzo–noviembre) el mismo evento sale una hora antes en Ecuador. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.CC = root.CC || {}).events = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TZ_NY = 'America/New_York';
  const TZ_EC = 'America/Guayaquil';
  const DAY = 86400000;
  const REVIEWED = '2026-12-08';
  const COVERS_UNTIL = '2027-12-31';

  const SRC = {
    fed: { name: 'Reserva Federal', url: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm' },
    bls: { name: 'BLS (Departamento de Trabajo)', url: 'https://www.bls.gov/schedule/news_release/' },
    bea: { name: 'BEA (Departamento de Comercio)', url: 'https://www.bea.gov/news/schedule' },
    deribit: { name: 'Deribit', url: 'https://www.deribit.com/kb/deribit-introduction' },
  };

  /* Qué es cada evento y por qué puede mover a BTC (lenguaje sencillo). imp: 3 alta, 2 media, 1 baja. */
  const TYPES = {
    fomc: {
      name: 'Decisión de tasas de la Fed (FOMC)', short: 'Tasas de la Fed', imp: 3, src: 'fed',
      what: 'La Reserva Federal de EE. UU. anuncia si sube, baja o mantiene la tasa de interés. Es el evento que más mueve al mercado: tasas más bajas suelen favorecer a BTC y tasas más altas suelen pesarle. Media hora después, el presidente de la Fed da una conferencia de prensa que también mueve el precio.',
    },
    minutes: {
      name: 'Actas de la Fed (minutas de la última reunión)', short: 'Actas de la Fed', imp: 2, src: 'fed',
      what: 'El detalle de lo que discutieron en la última reunión de tasas. Si muestran más ganas de subir tasas (o de bajarlas) de lo que se pensaba, el mercado reacciona.',
    },
    cpi: {
      name: 'Inflación de EE. UU. (IPC / CPI)', short: 'Inflación IPC', imp: 3, src: 'bls',
      what: 'Cuánto subieron los precios al consumidor el mes anterior. Si sale más alta de lo esperado, el mercado teme tasas altas por más tiempo y BTC suele caer; si sale más baja, suele subir. Los movimientos fuertes pasan en los primeros minutos.',
    },
    nfp: {
      name: 'Informe de empleo de EE. UU. (nóminas NFP y desempleo)', short: 'Empleo NFP', imp: 3, src: 'bls',
      what: 'Cuántos empleos se crearon el mes pasado y cuánto está el desempleo. Mueve fuerte al dólar, a las bolsas y a BTC apenas sale. Mucho empleo puede significar tasas altas por más tiempo; poco empleo, que la Fed baje tasas.',
    },
    pce: {
      name: 'Inflación PCE (la que más mira la Fed), ingresos y gasto', short: 'Inflación PCE', imp: 2, src: 'bea',
      what: 'Otra medida de inflación, la preferida de la Reserva Federal para decidir las tasas. Se lee igual que el IPC: más alta de lo esperado suele pesarle a BTC.',
    },
    ppi: {
      name: 'Inflación al productor (IPP / PPI)', short: 'Inflación IPP', imp: 2, src: 'bls',
      what: 'Cuánto subieron los precios que cobran las empresas. Adelanta lo que puede pasar con la inflación al consumidor.',
    },
    gdp: {
      name: 'PIB de EE. UU. (crecimiento de la economía)', short: 'PIB', imp: 2, src: 'bea',
      what: 'Cuánto creció la economía en el trimestre. La primera estimación es la que más mueve al mercado; la segunda y la tercera solo la corrigen.',
    },
    jolts: {
      name: 'Vacantes de empleo (JOLTS)', short: 'Vacantes JOLTS', imp: 1, src: 'bls',
      what: 'Cuántos puestos de trabajo buscan llenar las empresas. Da una pista de cómo viene el empleo antes del informe grande (NFP).',
    },
    opex: {
      name: 'Vencimiento de opciones de BTC (Deribit)', short: 'Vencen opciones BTC', imp: 1, src: 'deribit',
      what: 'Vencen los contratos de opciones de bitcoin del mes en Deribit (el mayor mercado de opciones de BTC), siempre el último viernes a las 08:00 UTC. Cerca de esa hora puede haber movimientos bruscos o el precio puede quedar «pegado» a ciertos niveles. Los de fin de trimestre (marzo, junio, septiembre y diciembre) son los más grandes.',
    },
  };

  /* Fechas oficiales (hora de Nueva York). [fecha de publicación, periodo que informa] */
  const FOMC = [['2026-10-28'], ['2026-12-09', 'sep'], ['2027-01-27'], ['2027-03-17'], ['2027-04-28'], ['2027-06-09'], ['2027-07-28'], ['2027-09-15'], ['2027-11-17']];
  const CPI = [['2026-11-10', '2026-10'], ['2026-12-10', '2026-11'], ['2027-01-13', '2026-12'], ['2027-02-11', '2027-01'], ['2027-03-10', '2027-02'], ['2027-04-13', '2027-03'], ['2027-05-12', '2027-04'], ['2027-06-10', '2027-05'], ['2027-07-14', '2027-06'], ['2027-08-11', '2027-07'], ['2027-09-14', '2027-08'], ['2027-10-14', '2027-09'], ['2027-11-10', '2027-10'], ['2027-12-10', '2027-11']];
  const NFP = [['2026-11-06', '2026-10'], ['2026-12-04', '2026-11'], ['2027-01-08', '2026-12'], ['2027-02-05', '2027-01'], ['2027-03-05', '2027-02'], ['2027-04-02', '2027-03'], ['2027-05-07', '2027-04'], ['2027-06-04', '2027-05'], ['2027-07-02', '2027-06'], ['2027-08-06', '2027-07'], ['2027-09-03', '2027-08'], ['2027-10-08', '2027-09'], ['2027-11-05', '2027-10'], ['2027-12-03', '2027-11']];
  const PPI = [['2026-11-13', '2026-10'], ['2026-12-15', '2026-11'], ['2027-01-14', '2026-12'], ['2027-02-12', '2027-01'], ['2027-03-12', '2027-02'], ['2027-04-14', '2027-03'], ['2027-05-13', '2027-04'], ['2027-06-11', '2027-05'], ['2027-07-15', '2027-06'], ['2027-08-10', '2027-07'], ['2027-09-10', '2027-08'], ['2027-10-15', '2027-09'], ['2027-11-12', '2027-10'], ['2027-12-15', '2027-11']];
  const JOLTS = [['2026-11-03', '2026-09'], ['2026-12-01', '2026-10'], ['2027-01-05', '2026-11'], ['2027-02-02', '2026-12'], ['2027-03-09', '2027-01'], ['2027-03-30', '2027-02'], ['2027-05-04', '2027-03'], ['2027-06-02', '2027-04'], ['2027-06-29', '2027-05'], ['2027-08-03', '2027-06'], ['2027-08-31', '2027-07'], ['2027-10-05', '2027-08'], ['2027-11-02', '2027-09'], ['2027-12-01', '2027-10']];
  const PCE = [['2026-10-29', '2026-09'], ['2026-11-25', '2026-10'], ['2026-12-23', '2026-11'], ['2027-01-28', '2026-12'], ['2027-02-25', '2027-01'], ['2027-03-31', '2027-02'], ['2027-04-29', '2027-03'], ['2027-05-27', '2027-04'], ['2027-06-25', '2027-05'], ['2027-07-29', '2027-06'], ['2027-08-25', '2027-07'], ['2027-09-30', '2027-08'], ['2027-10-28', '2027-09'], ['2027-11-24', '2027-10'], ['2027-12-22', '2027-11']];
  /* [fecha, trimestre, estimación 1 = primera (avance), 2 = segunda, 3 = tercera] */
  const GDP = [['2026-10-29', '2026-3', 1], ['2026-11-25', '2026-3', 2], ['2026-12-23', '2026-3', 3], ['2027-01-28', '2026-4', 1], ['2027-02-25', '2026-4', 2], ['2027-03-31', '2026-4', 3], ['2027-04-29', '2027-1', 1], ['2027-05-27', '2027-1', 2], ['2027-06-25', '2027-1', 3], ['2027-07-29', '2027-2', 1], ['2027-08-25', '2027-2', 2], ['2027-09-30', '2027-2', 3], ['2027-10-28', '2027-3', 1], ['2027-11-24', '2027-3', 2], ['2027-12-22', '2027-3', 3]];

  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const monthName = (ym) => { const [y, m] = ym.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; };
  const QN = ['', '1.er', '2.º', '3.er', '4.º'];
  const EST = ['', 'primera estimación', 'segunda estimación', 'tercera estimación'];

  /* Diferencia (ms) entre la hora local de `tz` y UTC en el instante ts. */
  const DTF = {};
  function tzOffset(ts, tz) {
    const f = DTF[tz] || (DTF[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    const p = {};
    for (const x of f.formatToParts(ts)) p[x.type] = x.value;
    const h = +p.hour === 24 ? 0 : +p.hour;
    return Date.UTC(+p.year, +p.month - 1, +p.day, h, +p.minute, +p.second) - Math.floor(ts / 1000) * 1000;
  }
  /* Fecha y hora "de pared" en una zona horaria → instante UTC (ms). */
  function zonedToUtc(date, hm, tz) {
    const [y, mo, d] = date.split('-').map(Number);
    const [h, mi] = (hm || '00:00').split(':').map(Number);
    const wall = Date.UTC(y, mo - 1, d, h, mi);
    let ts = wall - tzOffset(wall, tz);
    ts = wall - tzOffset(ts, tz); // segunda vuelta por si cruza un cambio de horario
    return ts;
  }
  const ny = (date, hm) => zonedToUtc(date, hm, TZ_NY);

  /* Último viernes de un mes (UTC). */
  function lastFriday(y, m) {
    const d = new Date(Date.UTC(y, m + 1, 0));
    const back = (d.getUTCDay() - 5 + 7) % 7;
    return Date.UTC(y, m, d.getUTCDate() - back);
  }

  /* Fecha (AAAA-MM-DD) en una zona horaria. */
  const DK = {};
  function dateIn(ts, tz) {
    const f = DK[tz] || (DK[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
    const p = {};
    for (const x of f.formatToParts(ts)) p[x.type] = x.value;
    return p.year + '-' + p.month + '-' + p.day;
  }

  /* Todos los eventos conocidos, en orden. Cada uno: { id, key, type, ts (UTC ms), name, short, sub, imp, what, src, extra, ref, est }
     key = tipo + fecha de Nueva York (p. ej. «cpi:2026-12-10»): con ella se buscan sus resultados en data/resultados.json.
     ref = qué informa: el mes del dato («2026-11»), el trimestre del PIB («2026-3», con est = número de estimación) o la
     fecha de la reunión de la Fed (decisión y actas). Lo usa tools/resultados.js para buscar el resultado. */
  function all(now) {
    const ev = [];
    const add = (type, ts, sub, o) => {
      const T = TYPES[type];
      ev.push(Object.assign({ id: type + '-' + ts, key: type + ':' + dateIn(ts, TZ_NY), type, ts, name: T.name, short: T.short, sub: sub || '', imp: T.imp, what: T.what, src: SRC[T.src] }, o || {}));
    };
    for (const [d, sep] of FOMC) {
      add('fomc', ny(d, '14:00'), sep ? 'Con proyecciones económicas de la Fed' : '', { extra: { label: 'Conferencia de prensa', ts: ny(d, '14:30') }, ref: d });
      // Las actas salen 3 semanas después de la decisión, a las 14:00 de Nueva York.
      const dd = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + 21 * DAY).toISOString().slice(0, 10);
      add('minutes', ny(dd, '14:00'), 'De la reunión del ' + Number(d.slice(8, 10)) + ' de ' + MONTHS[+d.slice(5, 7) - 1] + ' (la Fed las publica 3 semanas después)', { ref: d });
    }
    for (const [d, ym] of CPI) add('cpi', ny(d, '08:30'), 'Dato de ' + monthName(ym), { ref: ym });
    for (const [d, ym] of NFP) add('nfp', ny(d, '08:30'), 'Dato de ' + monthName(ym), { ref: ym });
    for (const [d, ym] of PPI) add('ppi', ny(d, '08:30'), 'Dato de ' + monthName(ym), { ref: ym });
    for (const [d, ym] of JOLTS) add('jolts', ny(d, '10:00'), 'Dato de ' + monthName(ym), { ref: ym });
    for (const [d, ym] of PCE) add('pce', ny(d, '08:30'), 'Dato de ' + monthName(ym), { ref: ym });
    for (const [d, q, e] of GDP) {
      const [y, n] = q.split('-');
      add('gdp', ny(d, '08:30'), QN[+n] + ' trimestre ' + y + ', ' + EST[e], { imp: e === 1 ? 2 : 1, ref: q, est: e });
    }
    // Vencimientos de opciones de BTC: último viernes de cada mes, 08:00 UTC (de 2 meses atrás a 12 meses adelante).
    const base = new Date(isFinite(now) ? now : Date.now());
    for (let k = -2; k < 13; k++) {
      const y = base.getUTCFullYear() + Math.floor((base.getUTCMonth() + k) / 12);
      const m = (((base.getUTCMonth() + k) % 12) + 12) % 12;
      const q = m % 3 === 2;
      add('opex', lastFriday(y, m) + 8 * 3600000, q ? 'Vencimiento trimestral (el más grande)' : 'Vencimiento mensual', q ? { imp: 2, short: 'Vencen opciones BTC (trimestral)' } : null);
    }
    ev.sort((a, b) => a.ts - b.ts || b.imp - a.imp);
    return ev;
  }

  /* Próximos eventos: desde un poco antes de ahora (lo que acaba de salir sigue visible 2 h) hasta `days` días. */
  function upcoming(now, opt) {
    const o = opt || {};
    const from = now - (o.keepPastMs == null ? 2 * 3600000 : o.keepPastMs);
    const to = now + (o.days || 60) * DAY;
    const minImp = o.minImp || 1;
    return all(now).filter((e) => e.ts >= from && e.ts <= to && e.imp >= minImp);
  }

  /* Lo que ya salió en los últimos `days` días (por defecto 45), lo más reciente primero. */
  function recent(now, opt) {
    const o = opt || {};
    const from = now - (o.days || 45) * DAY;
    const minImp = o.minImp || 1;
    return all(now).filter((e) => e.ts <= now && e.ts >= from && e.imp >= minImp).sort((a, b) => b.ts - a.ts || b.imp - a.imp);
  }

  /* ---------- Formato en hora de Ecuador ---------- */
  const FMT = {};
  const ec = (k, opts) => FMT[k] || (FMT[k] = new Intl.DateTimeFormat('es-EC', Object.assign({ timeZone: TZ_EC }, opts)));
  const time = (ts) => ec('t', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts);
  const dayKey = (ts) => { const p = {}; for (const x of ec('k', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ts)) p[x.type] = x.value; return p.year + '-' + p.month + '-' + p.day; };
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  function dayLabel(ts, now) {
    const k = dayKey(ts);
    const long = cap(ec('d', { weekday: 'long', day: 'numeric', month: 'long' }).format(ts));
    if (k === dayKey(now)) return { k, rel: 'Hoy', long };
    if (k === dayKey(now + DAY)) return { k, rel: 'Mañana', long };
    if (k === dayKey(now - DAY)) return { k, rel: 'Ayer', long };
    return { k, rel: '', long };
  }
  /* "en 3 h 20 min", "en 2 días", "hace 15 min" */
  function until(ts, now) {
    const d = ts - now;
    const a = Math.abs(d);
    const min = Math.round(a / 60000);
    let s;
    if (min < 1) s = 'menos de 1 min';
    else if (min < 60) s = min + ' min';
    else if (a < 2 * DAY) { const h = Math.floor(min / 60); const m = min % 60; s = h + ' h' + (m && h < 10 ? ' ' + m + ' min' : ''); }
    else s = Math.round(a / DAY) + ' días';
    return d >= 0 ? 'en ' + s : 'hace ' + s;
  }
  /* Diferencia de Ecuador con Nueva York ese día: 0 (invierno de EE. UU.) o −1 h (verano de EE. UU.). */
  const nyAhead = (ts) => (tzOffset(ts, TZ_NY) - tzOffset(ts, TZ_EC)) / 3600000;

  return { TZ_NY, TZ_EC, REVIEWED, COVERS_UNTIL, TYPES, SRC, zonedToUtc, tzOffset, lastFriday, dateIn, all, upcoming, recent, time, dayKey, dayLabel, until, nyAhead };
});
