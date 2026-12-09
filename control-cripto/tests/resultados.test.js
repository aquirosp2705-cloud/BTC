// Pruebas del buscador automático de resultados (tools/). Correr: node tests/resultados.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const lib = require('../tools/resultados-lib.js');
const tool = require('../tools/resultados.js');
const events = require('../js/events.js');
const impact = require('../js/impact.js');

// Copia fija de data/resultados.json del 9-dic-2026 (hasta la Fed de ese día). Las pruebas de «qué falta» y de las pasadas
// completas usan esta copia, no el archivo real: el real cambia cada vez que la tarea automática guarda un resultado.
const FIXTURE = path.join(__dirname, 'fixtures', 'resultados.json');

// Serie mensual de FRED a partir de un índice que crece `g` % por mes desde `start` (con algunos meses a mano).
function monthly(from, to, start, g, over) {
  const lines = ['observation_date,X'];
  let v = start;
  for (let d = from; d <= to; d = lib.monthDate(d.slice(0, 7), 1)) {
    const x = over && over[d] !== undefined ? over[d] : Math.round(v * 1000) / 1000;
    lines.push(d + ',' + (x === null ? '' : x));
    v *= 1 + g / 100;
  }
  return lines.join('\n');
}

test('CSV de FRED: encabezado nuevo o viejo, datos que faltan y respuestas que no son CSV', () => {
  const a = lib.parseFredCsv('observation_date,CPIAUCSL\n2025-09-01,324.368\n2025-10-01,\n2025-11-01,325.031\n');
  assert.equal(a.get('2025-09-01'), 324.368);
  assert.equal(a.get('2025-10-01'), null);
  assert.equal(a.get('2025-11-01'), 325.031);
  const b = lib.parseFredCsv('DATE,UNRATE\r\n2026-10-01,4.1\r\n2026-11-01,.\r\n');
  assert.equal(b.get('2026-10-01'), 4.1);
  assert.equal(b.get('2026-11-01'), null);
  assert.equal(lib.parseFredCsv('<!DOCTYPE html><html>Error</html>'), null);
  assert.equal(lib.parseFredCsv(''), null);
});

test('fechas de las observaciones: meses y trimestres', () => {
  assert.equal(lib.monthDate('2026-11', 0), '2026-11-01');
  assert.equal(lib.monthDate('2026-01', -1), '2025-12-01');
  assert.equal(lib.monthDate('2026-11', -13), '2025-10-01');
  assert.equal(lib.quarterDate('2026-3', 0), '2026-07-01');
  assert.equal(lib.quarterDate('2026-1', -1), '2025-10-01');
});

test('inflación: variación del mes (ajustada) y de 12 meses (sin ajustar), con el dato anterior', () => {
  const head = lib.parseFredCsv(monthly('2025-01-01', '2026-11-01', 300, 0.3, { '2026-11-01': 326.1, '2026-10-01': 325.0, '2026-09-01': 323.4 }));
  const core = lib.parseFredCsv(monthly('2025-01-01', '2026-11-01', 310, 0.26));
  const nsa = lib.parseFredCsv(monthly('2025-01-01', '2026-11-01', 299, 0.29));
  const it = lib.inflationItem({ head, core, headNsa: nsa, coreNsa: core }, '2026-11');
  assert.equal(it.mom, 0.3); // 326,1 / 325,0
  assert.equal(it.prevMom, 0.5); // 325,0 / 323,4
  assert.equal(it.coreMom, 0.3); // 0,26 % redondeado
  assert.equal(it.prevCoreMom, 0.3);
  assert.equal(it.yoy, 3.5);
  assert.equal(typeof it.coreYoy, 'number');
  // El mes todavía no salió
  assert.equal(lib.inflationItem({ head, core }, '2026-12'), null);
  // Una serie todavía no se actualizó: espera, salvo que ya pasaron horas (partialOk)
  const late = lib.parseFredCsv(monthly('2025-01-01', '2026-10-01', 310, 0.25));
  assert.equal(lib.inflationItem({ head, core: late }, '2026-11'), null);
  const p = lib.inflationItem({ head, core: late }, '2026-11', true);
  assert.equal(p.mom, 0.3);
  assert.equal(p.coreMom, undefined);
  // Una serie pedida que no llegó (FRED no respondió → null) también hace esperar, aunque las demás estén
  assert.equal(lib.inflationItem({ head, core: null, headNsa: nsa, coreNsa: core }, '2026-11'), null);
  assert.equal(lib.inflationItem({ head, core, headNsa: null, coreNsa: core }, '2026-11'), null);
  // …y nunca se reemplaza por otra: sin la serie sin ajustar no hay cifra de 12 meses (la ajustada no es la oficial)
  const q = lib.inflationItem({ head, core, headNsa: null, coreNsa: core }, '2026-11', true);
  assert.equal(q.mom, 0.3);
  assert.equal(q.yoy, undefined);
  assert.equal(typeof q.coreYoy, 'number');
  assert.equal(q.note, undefined);
});

test('inflación: sin el dato de hace un año (cierre del gobierno de 2025) no hay cifra de 12 meses y se explica', () => {
  const nsa = lib.parseFredCsv(monthly('2025-01-01', '2026-10-01', 299, 0.29, { '2025-10-01': null }));
  const head = lib.parseFredCsv(monthly('2025-01-01', '2026-10-01', 300, 0.3));
  const it = lib.inflationItem({ head, headNsa: nsa }, '2026-10');
  assert.equal(it.yoy, undefined);
  assert.equal(it.prevYoy, undefined);
  assert.match(it.note, /no hay cifra de 12 meses: no hay dato de octubre de 2025/);
});

test('redondeo como en los boletines: la mitad se aleja del cero', () => {
  assert.equal(lib.rnd(0.25, 1), 0.3);
  assert.equal(lib.rnd(-0.25, 1), -0.3);
  assert.equal(lib.rnd(0.24999, 1), 0.2);
  assert.equal(lib.rnd(-0.04, 1), 0); // sin «−0»
  assert.ok(!Object.is(lib.rnd(-0.04, 1), -0));
});

test('empleo: empleos creados, desempleo, dato anterior y corrección de los dos meses anteriores', () => {
  const pay = lib.parseFredCsv('observation_date,PAYEMS\n2026-07-01,160000\n2026-08-01,160050\n2026-09-01,160150\n2026-10-01,160290\n2026-11-01,160284\n');
  const un = lib.parseFredCsv('observation_date,UNRATE\n2026-10-01,4.1\n2026-11-01,4.0\n');
  // El informe anterior (octubre) había dicho: octubre +165, septiembre +60
  const it = lib.nfpItem(pay, un, '2026-11', { jobs: 165, prevJobs: 60 });
  assert.equal(it.jobs, -6);
  assert.equal(it.prevJobs, 140);
  assert.equal(it.unemp, 4.0);
  assert.equal(it.prevUnemp, 4.1);
  // (140 − 165) + (100 − 60) = +15
  assert.match(it.note, /septiembre y octubre se corrigieron al alza: \{15\} mil empleos más/);
  const down = lib.nfpItem(pay, un, '2026-11', { jobs: 200, prevJobs: 150 });
  assert.match(down.note, /a la baja: \{110\} mil empleos menos/);
  assert.equal(lib.nfpItem(pay, un, '2026-12', null), null); // todavía no salió
  // En enero BLS revisa toda la serie: no se calcula la corrección
  const jan = lib.parseFredCsv('observation_date,PAYEMS\n2025-10-01,1\n2025-11-01,2\n2025-12-01,3\n2026-01-01,4\n');
  const unj = lib.parseFredCsv('observation_date,UNRATE\n2026-01-01,4.0\n');
  assert.equal(lib.nfpItem(jan, unj, '2026-01', { jobs: 1, prevJobs: 1 }).note, undefined);
});

test('vacantes (miles → millones) y PIB (1.ª estimación contra el trimestre anterior; 2.ª contra la anterior)', () => {
  const j = lib.parseFredCsv('observation_date,JTSJOL\n2026-09-01,7530\n2026-10-01,7740\n');
  assert.deepEqual(lib.joltsItem(j, '2026-10'), { openings: 7.74, prevOpenings: 7.53 });
  assert.equal(lib.joltsItem(j, '2026-11'), null);
  const g = lib.parseFredCsv('observation_date,A191RL1Q225SBEA\n2026-04-01,2.2\n2026-07-01,3.4\n');
  assert.deepEqual(lib.gdpItem(g, '2026-3', 1, null, false), { gdp: 3.4, prevGdp: 2.2 });
  assert.equal(lib.gdpItem(g, '2026-4', 1, null, false), null);
  // 2.ª estimación: FRED todavía muestra la 1.ª (igual a la anterior) → espera, salvo que ya pasaron horas
  assert.equal(lib.gdpItem(g, '2026-3', 2, 3.4, false), null);
  const sure = lib.gdpItem(g, '2026-3', 2, 3.4, true);
  assert.equal(sure.prevEstGdp, 3.4);
  const g2 = lib.parseFredCsv('observation_date,A191RL1Q225SBEA\n2026-04-01,2.2\n2026-07-01,4.3\n');
  const it = lib.gdpItem(g2, '2026-3', 2, 3.4, false);
  assert.equal(it.gdp, 4.3);
  assert.equal(it.prevEstGdp, 3.4);
  assert.equal(it.note, 'Es la segunda estimación del 3.er trimestre: la primera había dado {3.4} %.');
});

// Comunicados con la redacción de la Fed (párrafos como en federalreserve.gov)
const ST = {
  hike: '<div id="article"><p>Recent indicators suggest that economic activity has been expanding at a solid pace.</p><p>In support of its goals, the Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4&#8209;1/4 to 4-1/2 percent. In considering the extent and timing of additional adjustments to the target range for the federal funds rate, the Committee will carefully assess incoming data.</p><p>Voting for the monetary policy action were Jerome H. Powell, Chair; John C. Williams, Vice Chair; Michael S. Barr; Michelle W. Bowman; Susan M. Collins; Lisa D. Cook; Austan D. Goolsbee; Philip N. Jefferson; Alberto G. Musalem; Jeffrey R. Schmid; Stephen I. Miran; and Christopher J. Waller.</p></div>',
  holdDissentUp: '<p>In support of its goals, the Committee decided to maintain the target range for the federal funds rate at 3-3/4 to 4 percent.</p><p>Voting for the monetary policy action were Jerome H. Powell, Chair; John C. Williams, Vice Chair; Michael S. Barr; Michelle W. Bowman; Susan M. Collins; Austan D. Goolsbee; Philip N. Jefferson; Alberto G. Musalem; Stephen I. Miran; and Christopher J. Waller. Voting against the action were Lisa D. Cook and Beth M. Hammack, who preferred to raise the target range for the federal funds rate by 1/4 percentage point at this meeting.</p>',
  cutTwoDissents: '<p>In support of its goals and in light of the shift in the balance of risks, the Committee decided to lower the target range for the federal funds rate by 1/4 percentage point to 3-3/4 to 4 percent.</p><p>Voting for the monetary policy action were Jerome H. Powell, Chair; John C. Williams, Vice Chair; Michael S. Barr; Michelle W. Bowman; Susan M. Collins; Lisa D. Cook; Austan D. Goolsbee; Philip N. Jefferson; Alberto G. Musalem; and Christopher J. Waller. Voting against this action were Stephen I. Miran, who preferred to lower the target range for the federal funds rate by 1/2 percentage point at this meeting, and Jeffrey R. Schmid, who preferred no change to the target range for the federal funds rate at this meeting.</p>',
  hikeNoAmount: '<p>In support of its goals, the Committee decided to raise the target range for the federal funds rate to 5&#8209;1/4 to 5&#8209;1/2&nbsp;percent.</p><p>Voting for the monetary policy action were Jerome H. Powell, Chair; John C. Williams, Vice Chair; Michael S. Barr; Michelle W. Bowman; Lisa D. Cook; Austan D. Goolsbee; Patrick Harker; Philip N. Jefferson; Neel Kashkari; Lorie K. Logan; and Christopher J. Waller.</p>',
};

test('comunicado de la Fed con el formato de 2026: «by a 10-2 vote» y aparte quién votó en contra', () => {
  const p = lib.parseStatement('<p>The Committee decided to maintain the target range for the federal funds rate at 3-3/4 to 4 percent, in support of the Federal Reserve&#39;s dual mandate.</p><p>The Federal Open Market Committee approved the following statement for release by a 10 &ndash; 2 vote:</p><p>Voting against the monetary policy action were Lisa D. Cook and Beth M. Hammack, who preferred to raise the target range for the federal funds rate by 1/4 percentage point at this meeting.</p>');
  assert.equal(p.vote, '10 a 2');
  assert.deepEqual(p.against, [{ names: ['Lisa D. Cook', 'Beth M. Hammack'], dir: 'raise', amt: 0.25 }]);
  const q = lib.parseStatement('<p>The Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent, in support of the Federal Reserve&#39;s dual mandate.</p><p>The Federal Open Market Committee approved the following statement for release by a 12-0 vote:</p>');
  assert.deepEqual([q.action, q.lo, q.hi, q.amt, q.vote], ['raise', 4, 4.25, 0.25, '12 a 0']);
  // «Absent and not voting» no es un voto en contra
  const r = lib.parseStatement('<p>the Committee decided to maintain the target range for the federal funds rate at 4-1/4 to 4-1/2 percent.</p><p>Voting for the monetary policy action were Jerome H. Powell, Chair; John C. Williams, Vice Chair; Michael S. Barr; Susan M. Collins; Lisa D. Cook; Austan D. Goolsbee; Philip N. Jefferson; Alberto G. Musalem; and Jeffrey R. Schmid. Voting against this action were Michelle W. Bowman and Christopher J. Waller, who preferred to lower the target range for the federal funds rate by 1/4 percentage point at this meeting. Absent and not voting was Adriana D. Kugler.</p>');
  assert.equal(r.vote, '9 a 2');
  assert.deepEqual(r.against, [{ names: ['Michelle W. Bowman', 'Christopher J. Waller'], dir: 'lower', amt: 0.25 }]);
});

test('comunicado de la Fed: subida con cuánto subió, votación unánime', () => {
  const p = lib.parseStatement(ST.hike);
  assert.equal(p.action, 'raise');
  assert.equal(p.lo, 4.25);
  assert.equal(p.hi, 4.5);
  assert.equal(p.amt, 0.25);
  assert.equal(p.vote, '12 a 0');
  const it = lib.fomcItem(p, null, 4.5);
  assert.deepEqual([it.prevLo, it.prevHi], [4, 4.25]);
  assert.equal(it.note, 'Era lo esperado.');
  assert.equal(it.bias, undefined); // la lectura normal: subió → suele pesarle
  const d = impact.describe('fomc', it, {});
  assert.match(d.lines[0], /La Fed subió la tasa 0,25 puntos: quedó en 4,25 %–4,50 % \(antes 4,00 %–4,25 %\)/);
  assert.equal(d.bias, 'neg');
});

test('comunicado de la Fed: pausa con dos votos para subir → «pausa con ganas de subir»', () => {
  const p = lib.parseStatement(ST.holdDissentUp);
  assert.equal(p.action, 'hold');
  assert.deepEqual([p.lo, p.hi], [3.75, 4]);
  assert.equal(p.vote, '10 a 2');
  assert.deepEqual(p.against, [{ names: ['Lisa D. Cook', 'Beth M. Hammack'], dir: 'raise', amt: 0.25 }]);
  const it = lib.fomcItem(p, null, null);
  assert.deepEqual([it.prevLo, it.prevHi], [3.75, 4]);
  assert.equal(it.note, 'Votaron en contra Lisa Cook y Beth Hammack, que querían subirla {0.25} puntos.');
  assert.equal(it.bias, 'neg');
  const d = impact.describe('fomc', it, {});
  assert.match(d.lines.join(' '), /La Fed mantuvo la tasa en 3,75 %–4,00 %\. Votación: 10 a 2\. Votaron en contra Lisa Cook y Beth Hammack, que querían subirla 0,25 puntos\./);
  assert.equal(d.bias, 'neg');
});

test('comunicado de la Fed: baja con dos votos en contra distintos', () => {
  const p = lib.parseStatement(ST.cutTwoDissents);
  assert.equal(p.action, 'lower');
  assert.deepEqual([p.lo, p.hi, p.amt], [3.75, 4, 0.25]);
  assert.equal(p.vote, '10 a 2');
  assert.deepEqual(p.against, [
    { names: ['Stephen I. Miran'], dir: 'lower', amt: 0.5 },
    { names: ['Jeffrey R. Schmid'], dir: 'hold', amt: null },
  ]);
  const it = lib.fomcItem(p, null, 4);
  assert.deepEqual([it.prevLo, it.prevHi], [4, 4.25]);
  assert.equal(it.note, 'Era lo esperado. Votaron en contra Stephen Miran, que quería bajarla {0.50} puntos, y Jeffrey Schmid, que quería mantenerla.');
  assert.equal(it.bias, undefined);
  assert.equal(impact.describe('fomc', it, {}).bias, 'pos');
});

test('comunicado de la Fed: subida sin decir cuánto (usa la tasa anterior) y sorpresa frente a lo esperado', () => {
  const p = lib.parseStatement(ST.hikeNoAmount);
  assert.deepEqual([p.action, p.lo, p.hi, p.amt], ['raise', 5.25, 5.5, null]);
  assert.equal(p.vote, '11 a 0');
  const it = lib.fomcItem(p, { lo: 5, hi: 5.25 }, 5.25);
  assert.deepEqual([it.prevLo, it.prevHi], [5, 5.25]);
  assert.match(it.note, /^No era lo esperado: el mercado esperaba que el techo del rango quedara en \{5\.25\} %\.$/);
  assert.equal(it.bias, 'neg');
  // Una tasa anterior que no cuadra con «subió» no se usa; sin tasa anterior no se arma (la app diría «sin cambio»)
  assert.equal(lib.fomcItem(p, { lo: 5.25, hi: 5.5 }, null), null);
  assert.equal(lib.fomcItem(p, null, 5.5), null);
  assert.equal(lib.fitsPrev(p, { lo: 5, hi: 5.25 }), true);
  assert.equal(lib.fitsPrev(p, { lo: 5.5, hi: 5.75 }), false);
  assert.equal(lib.parseStatement('<p>Nothing to see.</p>'), null);
});

test('actas: la página tiene que ser la de las actas', () => {
  assert.deepEqual(lib.minutesItem('<h3>Minutes of the Federal Open Market Committee</h3><p>October 27-28, 2026</p>', '2026-10-28'), { note: 'Ya están publicadas las actas de la reunión del 28 de octubre.' });
  assert.equal(lib.minutesItem('<p>Page not found</p>', '2026-10-28'), null);
  // La de otra reunión no sirve
  assert.equal(lib.minutesItem('<p>Minutes of the Federal Open Market Committee September 15-16, 2026</p>', '2026-10-28'), null);
  // Reunión entre dos meses: «January 31-February 1, 2028»
  assert.ok(lib.minutesItem('<p>Minutes of the Federal Open Market Committee January 31-February 1, 2028 A joint meeting</p>', '2028-02-01'));
});

test('lo esperado (Forex Factory): números, unidades y el día de Nueva York', () => {
  assert.equal(lib.ffNum('0.3%'), 0.3);
  assert.equal(lib.ffNum('-0.1%'), -0.1);
  assert.equal(lib.ffNum('55K'), 55);
  assert.equal(lib.ffNum('7.40M'), 7.4);
  assert.equal(lib.ffNum(''), null);
  const day = (ts) => events.dateIn(ts, events.TZ_NY);
  const rows = lib.parseFF(JSON.stringify([
    { title: 'Core CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', impact: 'High', forecast: '0.3%', previous: '0.3%' },
    { title: 'CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', impact: 'High', forecast: '0.2%', previous: '0.4%' },
    { title: 'CPI y/y', country: 'USD', date: '2026-12-10T08:30:00-05:00', impact: 'High', forecast: '', previous: '' },
    { title: 'CPI m/m', country: 'CAD', date: '2026-12-10T08:30:00-05:00', impact: 'High', forecast: '0.9%', previous: '0.1%' },
    { title: 'Federal Funds Rate', country: 'USD', date: '2026-12-09T14:00:00-05:00', impact: 'High', forecast: '4.25%', previous: '4.00%' },
    { title: 'Non-Farm Employment Change', country: 'USD', date: '2026-12-04T08:30:00-05:00', impact: 'High', forecast: '86K', previous: '144K' },
  ]), day);
  assert.deepEqual(lib.forecastsFor('cpi', '2026-12-10', rows), { fcMom: 0.2, fcCoreMom: 0.3 });
  assert.deepEqual(lib.forecastsFor('fomc', '2026-12-09', rows), { fcHi: 4.25 });
  assert.deepEqual(lib.forecastsFor('nfp', '2026-12-04', rows), { fcJobs: 86 });
  assert.deepEqual(lib.forecastsFor('cpi', '2026-12-11', rows), {});
  assert.equal(lib.parseFF('<html>rate limited</html>', day), null);
});

test('qué falta buscar: ya salió (con unos minutos de margen), sin resultado y de las últimas 3 semanas', () => {
  const now = Date.UTC(2026, 11, 10, 13, 40); // 08:40 de Nueva York del 10-dic: el IPC salió hace 10 min
  const evs = events.all(now);
  const R = require('./fixtures/resultados.json').items;
  assert.deepEqual(lib.pending(evs, R, now).map((e) => e.key), ['cpi:2026-12-10']);
  assert.deepEqual(lib.pending(evs, R, Date.UTC(2026, 11, 10, 13, 33)).map((e) => e.key), []); // salió hace 3 min
  // Nunca vuelve a buscar los que ya tienen resultado, ni los de hace más de 3 semanas
  const empty = lib.pending(evs, {}, now).map((e) => e.key);
  assert.ok(empty.includes('fomc:2026-12-09') && empty.includes('nfp:2026-12-04'));
  assert.ok(!empty.includes('cpi:2026-11-10'));
  assert.ok(!empty.some((k) => k.startsWith('opex:')));
});

test('control antes de guardar: números fuera de rango o textos rotos no se guardan', () => {
  assert.equal(lib.check('cpi', { mom: 0.3, coreMom: 0.2 }, impact), null);
  assert.match(lib.check('cpi', { mom: 33 }, impact), /fuera de rango/);
  assert.match(lib.check('cpi', { mom: 0.3, fcMom: 'x' }, impact), /fuera de rango/);
  assert.match(lib.check('nfp', { jobs: 50, note: 'roto {x}' }, impact), /texto con errores/);
  assert.match(lib.check('cpi', {}, impact), /no se puede leer/);
});

test('el archivo: un resultado por línea, en orden, y se puede volver a leer igual', () => {
  const data = { about: 'x', updated: 'y', items: { 'fomc:2026-12-09': { note: 'n', lo: 4, hi: 4.25 }, 'cpi:2026-11-10': { mom: 0.4 } } };
  const t = lib.formatFile(data);
  const lines = t.split('\n');
  assert.equal(lines[3], '  "items": {');
  assert.equal(lines[4], '    "cpi:2026-11-10": {"mom": 0.4},');
  assert.equal(lines[5], '    "fomc:2026-12-09": {"lo": 4, "hi": 4.25, "note": "n"}');
  assert.deepEqual(JSON.parse(t).items['fomc:2026-12-09'], { lo: 4, hi: 4.25, note: 'n' });
  // El archivo real ya está en ese formato (así la tarea automática no reescribe nada sin motivo)
  const real = fs.readFileSync(path.join(__dirname, '..', 'data', 'resultados.json'), 'utf8');
  const evs = events.all(Date.UTC(2026, 11, 9));
  const ts = new Map(evs.map((e) => [e.key, e.ts]));
  assert.equal(lib.formatFile(JSON.parse(real), (k) => ts.get(k)), real);
});

// Una pasada completa con fuentes de mentira: el IPC de noviembre sale el 10-dic
function fakeFetch(map) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    for (const [re, body] of map) {
      if (re.test(url)) {
        if (body === 404) return { ok: false, status: 404, text: async () => '' };
        return { ok: true, status: 200, text: async () => body };
      }
    }
    return { ok: false, status: 503, text: async () => 'down' };
  };
  f.calls = calls;
  return f;
}

test('pasada completa: encuentra el IPC, le suma lo esperado, lo guarda y no toca lo demás', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'res-'));
  const file = path.join(dir, 'resultados.json');
  const orig = fs.readFileSync(FIXTURE, 'utf8');
  fs.writeFileSync(file, orig);
  const head = monthly('2023-12-01', '2026-11-01', 300, 0.3, { '2026-11-01': 336.0, '2026-10-01': 335.0 });
  const f = fakeFetch([
    [/id=CPIAUCSL&/, head],
    [/id=CPILFESL&/, monthly('2023-12-01', '2026-11-01', 310, 0.25)],
    [/id=CPIAUCNS&/, monthly('2023-12-01', '2026-11-01', 299, 0.29)],
    [/id=CPILFENS&/, monthly('2023-12-01', '2026-11-01', 309, 0.26)],
    [/ff_calendar_thisweek/, JSON.stringify([{ title: 'CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', forecast: '0.2%' }, { title: 'Core CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', forecast: '0.3%' }])],
  ]);
  const logs = [];
  const r = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: f, file, log: (m) => logs.push(m), warn: (m) => logs.push('WARN ' + m) });
  assert.deepEqual(r.added, ['cpi:2026-12-10']);
  assert.equal(r.changed, true);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const it = saved.items['cpi:2026-12-10'];
  assert.equal(it.mom, 0.3);
  assert.equal(it.fcMom, 0.2);
  assert.equal(it.fcCoreMom, 0.3);
  assert.equal(it.auto, true);
  assert.equal(it.src, 'https://www.bls.gov/news.release/archives/cpi_12102026.htm');
  assert.equal(saved.updated, '2026-12-10T13:50:00Z');
  // Lo que ya estaba quedó igual
  const before = JSON.parse(orig).items;
  for (const k of Object.keys(before)) assert.deepEqual(saved.items[k], before[k]);
  assert.match(impact.describe('cpi', it, {}).why, /más alta de lo esperado/);
  // Segunda pasada: nada que hacer, no pide nada a la red
  const f2 = fakeFetch([]);
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 14, 5), fetch: f2, file, log: () => {}, warn: () => {} });
  assert.deepEqual(r2.added, []);
  assert.equal(r2.changed, false);
  assert.equal(f2.calls.length, 0);
});

test('pasada completa: si FRED todavía no tiene el mes o no responde, no guarda nada y lo intenta después', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'res-'));
  const file = path.join(dir, 'resultados.json');
  const orig = fs.readFileSync(FIXTURE, 'utf8');
  fs.writeFileSync(file, orig);
  const old = monthly('2023-12-01', '2026-10-01', 300, 0.3);
  const logs = [];
  const r = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: fakeFetch([[/fred/, old]]), file, log: (m) => logs.push(m), warn: (m) => logs.push('WARN ' + m) });
  assert.deepEqual(r.added, []);
  assert.equal(fs.readFileSync(file, 'utf8'), orig);
  assert.ok(logs.some((l) => /cpi:2026-12-10: todavía no/.test(l)));
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: fakeFetch([]), file, log: () => {}, warn: () => {} });
  assert.deepEqual(r2.added, []);
  assert.equal(fs.readFileSync(file, 'utf8'), orig);
});

// Las 4 series del IPC hasta noviembre (el IPC del 10-dic) y lo esperado de ese día
const CPI_OK = [
  [/id=CPIAUCSL&/, monthly('2023-12-01', '2026-11-01', 300, 0.3, { '2026-11-01': 336.0, '2026-10-01': 335.0 })],
  [/id=CPILFESL&/, monthly('2023-12-01', '2026-11-01', 310, 0.25)],
  [/id=CPIAUCNS&/, monthly('2023-12-01', '2026-11-01', 299, 0.29)],
  [/id=CPILFENS&/, monthly('2023-12-01', '2026-11-01', 309, 0.26)],
];
const FF_CPI = [/ff_calendar_thisweek/, JSON.stringify([{ title: 'CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', forecast: '0.2%' }, { title: 'Core CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', forecast: '0.3%' }])];
function copyFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'res-'));
  const file = path.join(dir, 'resultados.json');
  fs.writeFileSync(file, fs.readFileSync(FIXTURE, 'utf8'));
  return file;
}
const quiet = { log: () => {}, warn: () => {} };

test('pasada completa: si FRED no entrega una de las series, no guarda a medias; pasadas 6 h guarda lo que hay', async () => {
  const file = copyFixture();
  const orig = fs.readFileSync(file, 'utf8');
  const noCore = CPI_OK.filter(([re]) => !/CPILFESL/.test(String(re))).concat([FF_CPI]); // la subyacente ajustada no responde
  const logs = [];
  const r = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: fakeFetch(noCore), file, log: (m) => logs.push(m), warn: (m) => logs.push('WARN ' + m) });
  assert.deepEqual(r.added, []);
  assert.deepEqual(r.seen, ['cpi:2026-12-10']); // el dato ya salió: se anota cuándo se vio, nada más
  const mid = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(mid.visto, { 'cpi:2026-12-10': '2026-12-10T13:50:00Z' });
  assert.deepEqual(mid.items, JSON.parse(orig).items);
  assert.ok(logs.some((l) => /cpi:2026-12-10: todavía no — FRED no respondió \(CPILFESL\)/.test(l)), logs.join('\n'));
  // Si a la pasada siguiente responde, se guarda completo (y se borra de «visto»)
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 14, 5), fetch: fakeFetch(CPI_OK.concat([FF_CPI])), file, ...quiet });
  assert.deepEqual(r2.added, ['cpi:2026-12-10']);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.visto, undefined);
  const full = saved.items['cpi:2026-12-10'];
  assert.equal(typeof full.coreMom, 'number');
  assert.equal(full.fcCoreMom, 0.3);
  // Si en 6 h nunca respondió, se guarda lo que hay (sin la subyacente del mes). Forex Factory lo lista el día previsto:
  // las 6 h se cuentan desde la hora prevista, aunque el buscador lo vea recién ahora.
  const file2 = copyFixture();
  const r3 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 19, 50), fetch: fakeFetch(noCore), file: file2, ...quiet });
  assert.deepEqual(r3.added, ['cpi:2026-12-10']);
  const part = JSON.parse(fs.readFileSync(file2, 'utf8')).items['cpi:2026-12-10'];
  assert.equal(part.mom, 0.3);
  assert.equal(part.coreMom, undefined);
  assert.equal(part.fcCoreMom, undefined);
  assert.equal(typeof part.coreYoy, 'number');
});

test('pasada completa: si Forex Factory no responde, espera hasta 2 h; después guarda comparando con el dato anterior', async () => {
  const file = copyFixture();
  const orig = fs.readFileSync(file, 'utf8');
  const logs = [];
  const r = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: fakeFetch(CPI_OK), file, log: (m) => logs.push(m), warn: (m) => logs.push('WARN ' + m) });
  assert.deepEqual(r.added, []);
  assert.deepEqual(r.seen, ['cpi:2026-12-10']);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).items, JSON.parse(orig).items);
  assert.ok(logs.some((l) => /cpi:2026-12-10: todavía no — Forex Factory no respondió/.test(l)), logs.join('\n'));
  // Responde en la pasada siguiente: se guarda con lo esperado
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 14, 5), fetch: fakeFetch(CPI_OK.concat([FF_CPI])), file, ...quiet });
  assert.deepEqual(r2.added, ['cpi:2026-12-10']);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).items['cpi:2026-12-10'].fcMom, 0.2);
  // Una página de «Request Denied» tampoco sirve; pasadas 2 h desde que se vio el dato se guarda sin lo esperado
  const file2 = copyFixture();
  const denied = CPI_OK.concat([[/ff_calendar_thisweek/, '<html>Request Denied</html>']]);
  assert.deepEqual((await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 35), fetch: fakeFetch(denied), file: file2, ...quiet })).added, []);
  assert.deepEqual((await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 15, 20), fetch: fakeFetch(denied), file: file2, ...quiet })).added, []);
  const r3 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 15, 35), fetch: fakeFetch(denied), file: file2, ...quiet });
  assert.deepEqual(r3.added, ['cpi:2026-12-10']);
  const it = JSON.parse(fs.readFileSync(file2, 'utf8')).items['cpi:2026-12-10'];
  assert.equal(it.mom, 0.3);
  assert.equal(it.fcMom, undefined);
  assert.equal(it.late, undefined); // se vio a tiempo: la reacción se mide desde la hora prevista
});

test('pasada completa: 3.ª estimación del PIB igual a la 2.ª: solo se guarda cuando el PCE del mismo boletín ya está en FRED', async () => {
  const file = copyFixture();
  const gdp = [/id=A191RL1Q225SBEA&/, 'observation_date,A191RL1Q225SBEA\n2026-04-01,2.2\n2026-07-01,4.3\n']; // igual que la 2.ª (4,3)
  const pceOld = [[/id=PCEPI&/, monthly('2023-12-01', '2026-10-01', 120, 0.2)], [/id=PCEPILFE&/, monthly('2023-12-01', '2026-10-01', 121, 0.2)]];
  const pceNew = [[/id=PCEPI&/, monthly('2023-12-01', '2026-11-01', 120, 0.2)], [/id=PCEPILFE&/, monthly('2023-12-01', '2026-11-01', 121, 0.2)]];
  const ffRow = (title, date, forecast) => ({ title, country: 'USD', date, forecast });
  const ffDay = [/ff_calendar_thisweek/, JSON.stringify([ffRow('Final GDP q/q', '2026-12-23T08:30:00-05:00', '4.2%'), ffRow('Core PCE Price Index m/m', '2026-12-23T08:30:00-05:00', '0.2%')])];
  // Pasadas más de 4 h, pero BEA no publicó (el PCE de noviembre no está): el 4,3 sigue siendo la 2.ª estimación
  const r1 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 23, 18, 5), fetch: fakeFetch([gdp, ffDay, ...pceOld]), file, ...quiet });
  assert.ok(!r1.added.includes('gdp:2026-12-23'));
  // Con el PCE de noviembre en FRED, BEA ya publicó: la 3.ª estimación quedó igual
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 23, 18, 20), fetch: fakeFetch([gdp, ffDay, ...pceNew]), file, ...quiet });
  assert.ok(r2.added.includes('gdp:2026-12-23') && r2.added.includes('pce:2026-12-23'), r2.added.join(','));
  const it = JSON.parse(fs.readFileSync(file, 'utf8')).items['gdp:2026-12-23'];
  assert.deepEqual([it.gdp, it.prevEstGdp], [4.3, 4.3]);
  assert.match(it.note, /tercera estimación .* la segunda había dado \{4\.3\} %/);
  // Antes de las 4 h no se acepta un número igual aunque el PCE ya esté
  const file2 = copyFixture();
  const r3 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 23, 14, 5), fetch: fakeFetch([gdp, ffDay, ...pceNew]), file: file2, ...quiet });
  assert.ok(!r3.added.includes('gdp:2026-12-23') && r3.added.includes('pce:2026-12-23'), r3.added.join(','));
  // A BEA le movieron el PIB al día siguiente (el PCE salió el 23): el 4,3 del 23 no es la 3.ª estimación
  const file3 = copyFixture();
  const ffMoved = [/ff_calendar_thisweek/, JSON.stringify([ffRow('Core PCE Price Index m/m', '2026-12-23T08:30:00-05:00', '0.2%'), ffRow('Final GDP q/q', '2026-12-24T08:30:00-05:00', '4.2%')])];
  const r4 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 23, 18, 20), fetch: fakeFetch([gdp, ffMoved, ...pceNew]), file: file3, ...quiet });
  assert.deepEqual(r4.added, ['pce:2026-12-23']);
  // El 24 sale de verdad (4,1): se guarda con la hora en que salió
  const gdp24 = [/id=A191RL1Q225SBEA&/, 'observation_date,A191RL1Q225SBEA\n2026-04-01,2.2\n2026-07-01,4.1\n'];
  const r5 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 24, 13, 35), fetch: fakeFetch([gdp24, ffMoved]), file: file3, ...quiet });
  assert.deepEqual(r5.added, ['gdp:2026-12-23']);
  const g = JSON.parse(fs.readFileSync(file3, 'utf8')).items['gdp:2026-12-23'];
  assert.deepEqual([g.gdp, g.prevEstGdp, g.fcGdp, g.at], [4.1, 4.3, 4.2, '2026-12-24T13:30:00Z']);
  assert.match(g.note, /Salió con retraso: el 24 de diciembre\.$/);
  // Forex Factory lista el PCE del 23 pero ningún PIB esta semana: tampoco se acepta el número igual
  const file4 = copyFixture();
  const ffNoGdp = [/ff_calendar_thisweek/, JSON.stringify([ffRow('Core PCE Price Index m/m', '2026-12-23T08:30:00-05:00', '0.2%')])];
  const r6 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 23, 18, 20), fetch: fakeFetch([gdp, ffNoGdp, ...pceNew]), file: file4, ...quiet });
  assert.deepEqual(r6.added, ['pce:2026-12-23']);
  // La semana siguiente Forex Factory ya no lista nada del 23 (el PIB lo movieron a otra semana): sigue sin aceptarse
  const r7 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 28, 16, 5), fetch: fakeFetch([gdp, [/ff_calendar_thisweek/, '[]'], ...pceNew]), file: file4, ...quiet });
  assert.deepEqual(r7.added, []);
  // Sin Forex Factory no se sabe si BEA publicó: se espera; al día siguiente (misma semana) lo lista el 23 y se guarda
  const file5 = copyFixture();
  const r8 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 23, 18, 20), fetch: fakeFetch([gdp, ...pceNew]), file: file5, ...quiet });
  assert.ok(!r8.added.includes('gdp:2026-12-23'), r8.added.join(','));
  const r9 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 24, 12, 5), fetch: fakeFetch([gdp, ffDay, ...pceNew]), file: file5, ...quiet });
  assert.deepEqual(r9.added, ['pce:2026-12-23', 'gdp:2026-12-23']); // el PCE también esperaba a Forex Factory
  const g9 = JSON.parse(fs.readFileSync(file5, 'utf8')).items['gdp:2026-12-23'];
  assert.deepEqual([g9.gdp, g9.prevEstGdp, g9.fcGdp, g9.at, g9.late], [4.3, 4.3, 4.2, undefined, undefined]);
});

test('pasada completa: la Fed sube sin decir cuánto y no se sabe la tasa de antes → espera; con FRED, la toma de ahí', async () => {
  const file = copyFixture();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete data.items['fomc:2026-12-09'];
  delete data.items['fomc:2026-10-28'];
  fs.writeFileSync(file, JSON.stringify(data));
  const st = [/monetary20261209a\.htm/, ST.hikeNoAmount];
  const ff = [/ff_calendar_thisweek/, JSON.stringify([{ title: 'Federal Funds Rate', country: 'USD', date: '2026-12-09T14:00:00-05:00', forecast: '5.50%' }])];
  const logs = [];
  const r1 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 9, 19, 5), fetch: fakeFetch([st, ff]), file, log: (m) => logs.push(m), warn: () => {} });
  assert.deepEqual(r1.added, []);
  assert.ok(logs.some((l) => /fomc:2026-12-09: todavía no — no se sabe la tasa de antes/.test(l)), logs.join('\n'));
  const fedLo = [/id=DFEDTARL&/, 'observation_date,DFEDTARL\n2026-12-07,5.00\n2026-12-08,5.00\n2026-12-09,5.25\n'];
  const fedHi = [/id=DFEDTARU&/, 'observation_date,DFEDTARU\n2026-12-07,5.25\n2026-12-08,5.25\n2026-12-09,5.50\n'];
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 9, 19, 20), fetch: fakeFetch([st, ff, fedLo, fedHi]), file, ...quiet });
  assert.deepEqual(r2.added, ['fomc:2026-12-09']);
  const it = JSON.parse(fs.readFileSync(file, 'utf8')).items['fomc:2026-12-09'];
  assert.deepEqual([it.lo, it.hi, it.prevLo, it.prevHi, it.fcHi], [5.25, 5.5, 5, 5.25, 5.5]);
  assert.match(impact.describe('fomc', it, {}).lines[0], /^La Fed subió la tasa 0[.,]25 puntos/);
});

test('pasada completa: si el dato salió otro día (cierre del gobierno), se usa ese día; si no se sabe, no se mide la reacción', async () => {
  // El IPC previsto para el 10-dic sale el viernes 18: Forex Factory lo lista ese día, con lo esperado
  const file = copyFixture();
  const ff18 = [/ff_calendar_thisweek/, JSON.stringify([{ title: 'CPI m/m', country: 'USD', date: '2026-12-18T08:30:00-05:00', forecast: '0.2%' }, { title: 'Core CPI m/m', country: 'USD', date: '2026-12-18T08:30:00-05:00', forecast: '0.4%' }])];
  const r = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 14, 5), fetch: fakeFetch(CPI_OK.concat([ff18])), file, ...quiet });
  assert.ok(r.added.includes('cpi:2026-12-10'), r.added.join(','));
  const it = JSON.parse(fs.readFileSync(file, 'utf8')).items['cpi:2026-12-10'];
  assert.equal(it.at, '2026-12-18T13:30:00Z');
  assert.deepEqual([it.fcMom, it.fcCoreMom], [0.2, 0.4]);
  assert.equal(it.src, 'https://www.bls.gov/news.release/archives/cpi_12182026.htm');
  assert.match(it.note, /Salió con retraso: el 18 de diciembre\.$/);
  assert.equal(it.late, undefined);
  assert.equal(lib.check('cpi', it, impact), null);
  // Forex Factory no lo lista (o no responde) y apareció más de 36 h tarde: se guarda, pero sin medir la reacción
  const file2 = copyFixture();
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 14, 5), fetch: fakeFetch(CPI_OK.concat([[/ff_calendar_thisweek/, '[]']])), file: file2, ...quiet });
  assert.ok(r2.added.includes('cpi:2026-12-10'));
  const lt = JSON.parse(fs.readFileSync(file2, 'utf8')).items['cpi:2026-12-10'];
  assert.equal(lt.late, true);
  assert.equal(lt.at, undefined);
  assert.equal(lt.src, undefined); // el boletín de BLS lleva la fecha real, que no se sabe
  assert.match(lt.note, /Apareció 8 días después de la fecha prevista: puede que haya salido con retraso\.$/);
  assert.equal(lib.check('cpi', lt, impact), null);
  // Salió el día previsto (Forex Factory lo lista ese día) aunque se cargó tarde: nada que marcar
  const file3 = copyFixture();
  const ff10 = [/ff_calendar_thisweek/, JSON.stringify([{ title: 'CPI m/m', country: 'USD', date: '2026-12-10T08:30:00-05:00', forecast: '0.2%' }])];
  await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 12, 2, 0), fetch: fakeFetch(CPI_OK.concat([ff10])), file: file3, ...quiet });
  const ok = JSON.parse(fs.readFileSync(file3, 'utf8')).items['cpi:2026-12-10'];
  assert.deepEqual([ok.at, ok.late, ok.fcMom], [undefined, undefined, 0.2]);
  assert.equal(ok.src, 'https://www.bls.gov/news.release/archives/cpi_12102026.htm');
  // releaseInfo: el mismo día → a tiempo; otro día ya pasado → ese; ninguno → no se sabe
  const day = (ts) => events.dateIn(ts, events.TZ_NY);
  const rows = lib.parseFF(JSON.stringify([{ title: 'CPI m/m', country: 'USD', date: '2026-12-18T08:30:00-05:00' }]), day);
  assert.deepEqual(lib.releaseInfo('cpi', rows, '2026-12-18', Date.UTC(2026, 11, 18, 14)), { on: true });
  assert.deepEqual(lib.releaseInfo('cpi', rows, '2026-12-10', Date.UTC(2026, 11, 18, 14)), { ts: Date.UTC(2026, 11, 18, 13, 30), day: '2026-12-18' });
  assert.equal(lib.releaseInfo('cpi', rows, '2026-12-10', Date.UTC(2026, 11, 18, 12)), null); // todavía no salió
  assert.equal(lib.releaseInfo('ppi', rows, '2026-12-15', Date.UTC(2026, 11, 18, 14)), null);
  assert.equal(lib.releaseInfo('cpi', null, '2026-12-10', Date.UTC(2026, 11, 18, 14)), null);
});

test('pasada completa: la decisión de la Fed sale del comunicado; las actas, de su página', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'res-'));
  const file = path.join(dir, 'resultados.json');
  const data = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  delete data.items['fomc:2026-12-09'];
  fs.writeFileSync(file, JSON.stringify(data));
  const f = fakeFetch([
    [/monetary20261209a\.htm/, ST.hike.replace('4&#8209;1/4 to 4-1/2', '4 to 4-1/4')],
    [/ff_calendar_thisweek/, JSON.stringify([{ title: 'Federal Funds Rate', country: 'USD', date: '2026-12-09T14:00:00-05:00', forecast: '4.25%' }])],
  ]);
  const r = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 9, 19, 5), fetch: f, file, log: () => {}, warn: () => {} });
  assert.deepEqual(r.added, ['fomc:2026-12-09']);
  const it = JSON.parse(fs.readFileSync(file, 'utf8')).items['fomc:2026-12-09'];
  assert.deepEqual([it.lo, it.hi, it.prevLo, it.prevHi, it.fcHi, it.vote], [4, 4.25, 3.75, 4, 4.25, '12 a 0']);
  assert.equal(it.src, 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm');
  // Actas: antes de publicarse (404) no hay nada; después, sí
  delete data.items['minutes:2026-11-18'];
  fs.writeFileSync(file, JSON.stringify(data));
  const at = Date.UTC(2026, 10, 18, 19, 5);
  const r1 = await tool.run({ retryMs: 0, now: at, fetch: fakeFetch([[/fomcminutes20261028/, 404]]), file, log: () => {}, warn: () => {} });
  assert.deepEqual(r1.added, []);
  const page = [/fomcminutes20261028/, '<h3>Minutes of the Federal Open Market Committee</h3><p>October 27-28, 2026</p>'];
  const ffMin = (date) => [/ff_calendar_thisweek/, JSON.stringify([{ title: 'FOMC Meeting Minutes', country: 'USD', date, forecast: '' }])];
  // Forex Factory no responde: se espera (dice qué día salieron)
  const r2 = await tool.run({ retryMs: 0, now: at, fetch: fakeFetch([page]), file, ...quiet });
  assert.deepEqual([r2.added, r2.seen], [[], ['minutes:2026-11-18']]);
  const r3 = await tool.run({ retryMs: 0, now: at + 15 * 60000, fetch: fakeFetch([page, ffMin('2026-11-18T14:00:00-05:00')]), file, ...quiet });
  assert.deepEqual(r3.added, ['minutes:2026-11-18']);
  const mi = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(mi.items['minutes:2026-11-18'].at, undefined);
  assert.equal(mi.visto, undefined);
  // Si las publicaron un día antes, la reacción se mide desde entonces
  fs.writeFileSync(file, JSON.stringify(data));
  const r4 = await tool.run({ retryMs: 0, now: at, fetch: fakeFetch([page, ffMin('2026-11-17T14:00:00-05:00')]), file, ...quiet });
  assert.deepEqual(r4.added, ['minutes:2026-11-18']);
  const early = JSON.parse(fs.readFileSync(file, 'utf8')).items['minutes:2026-11-18'];
  assert.equal(early.at, '2026-11-17T19:00:00Z');
  assert.match(early.note, /Salió antes de lo previsto: el 17 de noviembre\.$/);
});

test('pasada completa: un dato que sale días después espera a estar completo y a lo esperado, como uno a tiempo', async () => {
  // El IPC previsto para el 10-dic sale el viernes 18. A las 13:35 FRED todavía no tiene las series sin ajustar.
  const ff18 = [/ff_calendar_thisweek/, JSON.stringify([{ title: 'CPI m/m', country: 'USD', date: '2026-12-18T08:30:00-05:00', forecast: '0.2%' }, { title: 'Core CPI m/m', country: 'USD', date: '2026-12-18T08:30:00-05:00', forecast: '0.4%' }])];
  const sa = CPI_OK.filter(([re]) => /CPIAUCSL|CPILFESL/.test(String(re)));
  const nsaOld = [[/id=CPIAUCNS&/, monthly('2023-12-01', '2026-10-01', 299, 0.29)], [/id=CPILFENS&/, monthly('2023-12-01', '2026-10-01', 309, 0.26)]];
  const file = copyFixture();
  const r1 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 13, 35), fetch: fakeFetch(sa.concat(nsaOld, [ff18])), file, ...quiet });
  assert.ok(!r1.added.includes('cpi:2026-12-10'), r1.added.join(','));
  // 15 minutos después ya están todas: se guarda completo, con la hora en que salió
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 13, 50), fetch: fakeFetch(CPI_OK.concat([ff18])), file, ...quiet });
  assert.ok(r2.added.includes('cpi:2026-12-10'), r2.added.join(','));
  const it = JSON.parse(fs.readFileSync(file, 'utf8')).items['cpi:2026-12-10'];
  assert.deepEqual([typeof it.yoy, typeof it.coreYoy, it.fcMom, it.at], ['number', 'number', 0.2, '2026-12-18T13:30:00Z']);
  // Si nunca llegan las sin ajustar, se guarda lo que hay pasadas 6 h desde que salió (no desde la fecha prevista)
  const file2 = copyFixture();
  assert.ok(!(await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 19, 20), fetch: fakeFetch(sa.concat(nsaOld, [ff18])), file: file2, ...quiet })).added.includes('cpi:2026-12-10'));
  assert.ok((await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 19, 35), fetch: fakeFetch(sa.concat(nsaOld, [ff18])), file: file2, ...quiet })).added.includes('cpi:2026-12-10'));
  // Forex Factory no responde la primera vez que se ve: se espera, y con la respuesta se sabe cuándo salió
  const file3 = copyFixture();
  const r3 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 13, 35), fetch: fakeFetch(CPI_OK), file: file3, ...quiet });
  assert.ok(!r3.added.includes('cpi:2026-12-10') && r3.seen.includes('cpi:2026-12-10'));
  const r4 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 13, 50), fetch: fakeFetch(CPI_OK.concat([ff18])), file: file3, ...quiet });
  assert.ok(r4.added.includes('cpi:2026-12-10'));
  const it3 = JSON.parse(fs.readFileSync(file3, 'utf8')).items['cpi:2026-12-10'];
  assert.deepEqual([it3.at, it3.late, it3.fcCoreMom], ['2026-12-18T13:30:00Z', undefined, 0.4]);
  // Sigue sin responder: pasadas 2 h desde que se vio, se guarda sin lo esperado y sin medir la reacción
  const file4 = copyFixture();
  for (const [h, m] of [[13, 35], [15, 20]]) assert.ok(!(await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, h, m), fetch: fakeFetch(CPI_OK), file: file4, ...quiet })).added.includes('cpi:2026-12-10'));
  assert.ok((await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 18, 15, 35), fetch: fakeFetch(CPI_OK), file: file4, ...quiet })).added.includes('cpi:2026-12-10'));
  const it4 = JSON.parse(fs.readFileSync(file4, 'utf8')).items['cpi:2026-12-10'];
  assert.deepEqual([it4.late, it4.fcMom, it4.src], [true, undefined, undefined]);
  assert.match(it4.note, /Apareció 8 días después de la fecha prevista/);
});

test('«visto»: se anota una sola vez, el archivo queda en su formato y se borra lo que ya no espera', async () => {
  const file = copyFixture();
  const evs = events.all(Date.UTC(2026, 11, 10));
  const ts = new Map(evs.map((e) => [e.key, e.ts]));
  const partial = CPI_OK.filter(([re]) => !/CPILFENS/.test(String(re))).concat([[/id=CPILFENS&/, monthly('2023-12-01', '2026-10-01', 309, 0.26)], FF_CPI]);
  const r1 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 35), fetch: fakeFetch(partial), file, ...quiet });
  assert.deepEqual([r1.added, r1.seen, r1.changed], [[], ['cpi:2026-12-10'], true]);
  const t1 = fs.readFileSync(file, 'utf8');
  assert.equal(lib.formatFile(JSON.parse(t1), (k) => ts.get(k)), t1);
  assert.match(t1, /\n  "visto": \{"cpi:2026-12-10":"2026-12-10T13:35:00Z"\},\n  "items": \{\n/);
  // La pasada siguiente, todavía a medias: no cambia nada (no hay nada que guardar)
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: fakeFetch(partial), file, ...quiet });
  assert.deepEqual([r2.added, r2.seen, r2.changed], [[], [], false]);
  assert.equal(fs.readFileSync(file, 'utf8'), t1);
  // Una clave que ya no se busca (tiene resultado o pasó de las 3 semanas) se borra sola
  const d = JSON.parse(t1);
  d.visto['cpi:2026-11-10'] = '2026-11-10T13:35:00Z';
  d.visto['ppi:2026-10-15'] = '2026-10-15T12:35:00Z';
  fs.writeFileSync(file, lib.formatFile(d, (k) => ts.get(k)));
  const r3 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 14, 5), fetch: fakeFetch(partial), file, ...quiet });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).visto, { 'cpi:2026-12-10': '2026-12-10T13:35:00Z' });
  assert.equal(r3.changed, true);
  // Modo prueba: no escribe «visto»
  const file2 = copyFixture();
  const orig = fs.readFileSync(file2, 'utf8');
  const r4 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 35), fetch: fakeFetch(partial), file: file2, dryRun: true, ...quiet });
  assert.equal(r4.changed, false);
  assert.equal(fs.readFileSync(file2, 'utf8'), orig);
});

test('modo prueba y recálculo: no guardan nada', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'res-'));
  const file = path.join(dir, 'resultados.json');
  const orig = fs.readFileSync(FIXTURE, 'utf8');
  fs.writeFileSync(file, orig);
  const head = monthly('2023-12-01', '2026-11-01', 300, 0.3);
  const f = fakeFetch([[/fred/, head]]);
  const logs = [];
  const r = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: f, file, dryRun: true, log: (m) => logs.push(m), warn: () => {} });
  assert.equal(r.changed, false);
  assert.equal(fs.readFileSync(file, 'utf8'), orig);
  const r2 = await tool.run({ retryMs: 0, now: Date.UTC(2026, 11, 10, 13, 50), fetch: f, file, recompute: ['cpi:2026-11-10'], log: (m) => logs.push(m), warn: () => {} });
  assert.equal(r2.changed, false);
  assert.equal(fs.readFileSync(file, 'utf8'), orig);
  assert.ok(logs.some((l) => /guardado: .*"mom":0\.4/.test(l)));
  assert.ok(logs.some((l) => /calculado: .*"mom"/.test(l)) && !logs.some((l) => /calculado: .*"(late|at)"/.test(l))); // un evento viejo no es «tarde»
});
