// Pruebas de «Ya salieron»: reacción de BTC y lectura de cada resultado. Correr: node tests/impact.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const im = require('../js/impact.js');

const M = 60000;
const TS = Date.UTC(2026, 11, 9, 19, 0); // la Fed, 14:00 de Nueva York
// Velas de 5 min desde 5 min antes del dato: el precio sale de 100 y sigue f(minutos desde el dato)
function kl(n, f) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = TS - 5 * M + i * 5 * M;
    const o = f((t - TS) / M);
    const c = f((t + 5 * M - TS) / M);
    out.push([t, String(o), String(Math.max(o, c) + 0.5), String(Math.min(o, c) - 0.5), String(c), '1']);
  }
  return out;
}
const lin = (m) => (m <= 0 ? 100 : 100 - m * 0.02); // baja 0,02 por minuto después del dato

test('reacción: precio al salir el dato y cambio a los 15 min, 1 h y 24 h', () => {
  const k = kl(300, lin);
  const rx = im.reaction(k, TS, TS + 25 * 60 * M);
  assert.equal(rx.base, 100);
  assert.deepEqual(rx.at.map((a) => a.id), ['15m', '1h', '24h']);
  assert.ok(Math.abs(rx.at[0].pct - (100 - 15 * 0.02 - 100)) < 1e-9); // −0,3 %
  assert.ok(Math.abs(rx.at[1].pct - -1.2) < 1e-9);
  assert.ok(Math.abs(rx.at[2].pct - -28.8) < 1e-9);
  assert.equal(rx.live, null);
  assert.equal(rx.done, true);
  assert.ok(rx.lo < rx.at[1].pct && rx.hi >= 0); // lo más abajo de la primera hora, con la mecha
});

test('reacción: mientras no pasan 24 h hay «ahora» y no está completa', () => {
  const now = TS + 40 * M;
  const k = kl(300, lin).filter((c) => c[0] <= now); // Binance solo tiene hasta la vela en curso
  const rx = im.reaction(k, TS, now);
  assert.deepEqual(rx.at.map((a) => a.id), ['15m']);
  assert.equal(rx.done, false);
  assert.equal(rx.live.ms, 40 * M);
  assert.ok(Math.abs(rx.live.pct - -0.9) < 1e-9); // la última vela (40 → 45 min) cierra en 100 − 45 × 0,02
});

test('reacción: sin la vela del momento no inventa; si falta un pedazo, ese plazo queda vacío', () => {
  assert.equal(im.reaction([], TS, TS + M), null);
  assert.equal(im.reaction(kl(300, lin).slice(2), TS, TS + 25 * 60 * M), null); // empieza después del dato
  const gap = kl(300, lin).filter((c) => !(c[0] >= TS + 30 * M && c[0] < TS + 60 * M)); // falta la media hora antes de 1 h
  const rx = im.reaction(gap, TS, TS + 25 * 60 * M);
  assert.equal(rx.at[1].pct, null);
  assert.equal(rx.done, false);
  assert.equal(im.reaction([['x'], null, [TS, '0', '0', '0', '0']], TS, TS), null); // basura
});

test('Fed: sube, baja o mantiene la tasa', () => {
  const up = im.describe('fomc', { lo: 4, hi: 4.25, prevLo: 3.75, prevHi: 4, vote: '12 a 0' });
  assert.equal(up.lines[0], 'La Fed subió la tasa 0,25 puntos: quedó en 4,00 %–4,25 % (antes 3,75 %–4,00 %).');
  assert.equal(up.lines[1], 'Votación: 12 a 0.');
  assert.equal(up.bias, 'neg');
  assert.equal(up.label, 'Suele pesarle a BTC');
  const down = im.describe('fomc', { lo: 3.5, hi: 3.75, prevLo: 4, prevHi: 4.25 });
  assert.match(down.lines[0], /^La Fed bajó la tasa 0,50 puntos/);
  assert.equal(down.bias, 'pos');
  const hold = im.describe('fomc', { lo: 3.75, hi: 4, prevLo: 3.75, prevHi: 4 });
  assert.equal(hold.lines[0], 'La Fed mantuvo la tasa en 3,75 %–4,00 %.');
  assert.equal(hold.bias, 'neutral');
  assert.equal(im.describe('fomc', { lo: 4 }), null); // incompleto: todavía no hay resultado
  assert.equal(im.describe('fomc', null), null);
});

test('inflación: se compara con lo esperado; si no se sabe, con el dato anterior', () => {
  const hot = im.describe('cpi', { mom: 0.4, fcMom: 0.3, coreMom: 0.3, fcCoreMom: 0.3, yoy: 3.1, prevYoy: 3.0 });
  assert.equal(hot.lines[0], 'En el mes: general 0,4 % (esperado 0,3 %) · subyacente 0,3 % (esperado 0,3 %).');
  assert.equal(hot.lines[1], 'En 12 meses: general 3,1 % (antes 3,0 %).');
  assert.equal(hot.bias, 'neg');
  assert.match(hot.why, /^Inflación más alta de lo esperado/);
  const cool = im.describe('pce', { coreMom: 0.1, prevCoreMom: 0.3 });
  assert.equal(cool.bias, 'pos');
  assert.match(cool.why, /^Inflación PCE más baja que el dato anterior/);
  const same = im.describe('ppi', { mom: 0.2, fcMom: 0.2 });
  assert.equal(same.bias, 'neutral');
  const bare = im.describe('cpi', { mom: 0.4, coreMom: 0.3 }); // sin referencias: no adivina
  assert.equal(bare.bias, null);
  assert.equal(bare.label, '');
  assert.equal(im.describe('cpi', { mom: -0.1 }).lines[0], 'En el mes: general −0,1 %.');
});

test('empleo: fuerte pesa, débil favorece y mezclado no es claro', () => {
  const mixed = im.describe('nfp', { jobs: -6, fcJobs: 80, unemp: 4.0, fcUnemp: 4.2, prevUnemp: 4.1 });
  assert.equal(mixed.lines[0], 'Se perdieron 6 mil empleos (esperado +80 mil).');
  assert.equal(mixed.lines[1], 'Desempleo: 4,0 % (esperado 4,2 %; antes 4,1 %).');
  assert.equal(mixed.bias, 'mixed');
  const strong = im.describe('nfp', { jobs: 250, fcJobs: 150, prevJobs: -20, unemp: 4.1, fcUnemp: 4.1 });
  assert.equal(strong.lines[0], 'Se crearon 250 mil empleos (esperado +150 mil; mes anterior −20 mil).');
  assert.equal(strong.bias, 'neg');
  const weak = im.describe('nfp', { jobs: 20, prevJobs: 120, unemp: 4.4, prevUnemp: 4.2 });
  assert.equal(weak.bias, 'pos');
  assert.match(weak.why, /que el mes anterior/);
});

test('vacantes, PIB, actas y opciones', () => {
  const j = im.describe('jolts', { openings: 7.1, fcOpenings: 7.4, prevOpenings: 7.6 });
  assert.equal(j.lines[0], 'Vacantes de empleo: 7,10 millones (esperado 7,40 millones; antes 7,60 millones).');
  assert.equal(j.bias, 'pos');
  const g = im.describe('gdp', { gdp: 4.3, fcGdp: 3.3, prevGdp: 3.8 });
  assert.equal(g.lines[0], 'La economía creció 4,3 % anualizado en el trimestre (esperado 3,3 %; trimestre anterior 3,8 %).');
  assert.equal(g.bias, 'mixed');
  assert.match(im.describe('gdp', { gdp: -0.5 }).lines[0], /^La economía se achicó 0,5 %/);
  assert.equal(im.describe('minutes', null), null);
  const mi = im.describe('minutes', { note: 'Varios querían subir más las tasas.', bias: 'neg' });
  assert.deepEqual(mi.lines, ['Varios querían subir más las tasas.']);
  assert.equal(mi.bias, 'neg');
  // Las actas cargadas solas (solo «ya están publicadas»): sin etiqueta, porque nadie leyó el tono
  const ma = im.describe('minutes', { note: 'Ya están publicadas las actas de la reunión del 9 de diciembre.', auto: true });
  assert.equal(ma.bias, null);
  assert.equal(ma.label, '');
  assert.ok(ma.why);
  assert.equal(im.verdict(ma.bias, { at: [{ id: '1h', pct: -1.2 }] }), 'BTC cayó 1,2 % en la primera hora.');
  assert.match(im.describe('opex', null).lines[0], /^Vencieron las opciones/);
});

test('el archivo de resultados puede corregir la lectura y trae la fuente', () => {
  const d = im.describe('fomc', { lo: 3.75, hi: 4, prevLo: 3.75, prevHi: 4, note: 'Dos querían subir.', bias: 'neg', why: 'Pausa con ganas de subir.', src: 'https://www.federalreserve.gov/x.htm' });
  assert.equal(d.lines[1], 'Dos querían subir.');
  assert.equal(d.bias, 'neg');
  assert.equal(d.why, 'Pausa con ganas de subir.');
  assert.equal(d.src, 'https://www.federalreserve.gov/x.htm');
  assert.equal(im.describe('fomc', { lo: 4, hi: 4.25, src: 'javascript:alert(1)' }).src, undefined);
  assert.equal(im.describe('fomc', { lo: 4, hi: 4.25, bias: 'raro' }).bias, 'neutral');
});

test('números con el formato de la app', () => {
  const nf = (x, d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
  const d = im.describe('fomc', { lo: 4, hi: 4.25, prevLo: 3.75, prevHi: 4 }, { nf });
  assert.equal(d.lines[0], 'La Fed subió la tasa 0.25 puntos: quedó en 4.00 %–4.25 % (antes 3.75 %–4.00 %).');
});

test('frase final: qué hizo BTC y si fue lo de siempre', () => {
  const rx = (p1h, live) => ({ at: p1h == null ? [{ id: '15m', pct: 0 }] : [{ id: '15m', pct: 0 }, { id: '1h', pct: p1h }], live: live == null ? null : { pct: live } });
  assert.equal(im.verdict('neg', rx(-2.7)), 'BTC cayó 2,7 % en la primera hora, como suele pasar con un resultado así.');
  assert.equal(im.verdict('neg', rx(1.5)), 'BTC subió 1,5 % en la primera hora, al revés de lo que suele pasar: el mercado ya lo esperaba o pesó otra cosa.');
  assert.equal(im.verdict('pos', rx(null, -3.5)), 'BTC cayó 3,5 % hasta ahora, al revés de lo que suele pasar: el mercado ya lo esperaba o pesó otra cosa.');
  assert.equal(im.verdict('mixed', rx(-0.5)), 'BTC cayó 0,5 % en la primera hora.');
  assert.equal(im.verdict('neg', rx(0.04)), 'BTC casi no se movió en la primera hora (0,0 %).');
  assert.equal(im.verdict('neg', rx(-0.2)), 'BTC casi no se movió en la primera hora (−0,2 %).');
  assert.equal(im.verdict('neg', null), '');
  assert.equal(im.verdict('neg', rx(null, null)), '');
});

test('números entre llaves en las notas: con el formato de la app', () => {
  const r = { lo: 4, hi: 4.25, prevLo: 3.75, prevHi: 4, note: 'Ve la tasa en {4.6} % (antes {4.1} %); {-0.25} puntos; {12} votos.' };
  assert.equal(im.describe('fomc', r).lines[1], 'Ve la tasa en 4,6 % (antes 4,1 %); −0,25 puntos; 12 votos.');
  const nf = (x, d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
  assert.equal(im.describe('fomc', r, { nf }).lines[1], 'Ve la tasa en 4.6 % (antes 4.1 %); −0.25 puntos; 12 votos.');
});

test('PIB: la 2.ª estimación se compara con la anterior del mismo trimestre', () => {
  const g = im.describe('gdp', { gdp: 4.3, fcGdp: 3.5, prevEstGdp: 3.4 });
  assert.equal(g.lines[0], 'La economía creció 4,3 % anualizado en el trimestre (esperado 3,5 %; estimación anterior 3,4 %).');
  const g2 = im.describe('gdp', { gdp: 4.0, prevEstGdp: 3.4 });
  assert.match(g2.why, /que la estimación anterior/);
});

test('data/resultados.json: cada resultado es de un evento del calendario y se puede leer', () => {
  const ev = require('../js/events.js');
  const R = require('../data/resultados.json');
  assert.ok(R.items && typeof R.items === 'object');
  const all = ev.all(Date.UTC(2026, 11, 9, 20));
  const byKey = new Map(all.map((e) => [e.key, e]));
  for (const [k, r] of Object.entries(R.items)) {
    const e = byKey.get(k);
    assert.ok(e, 'sin evento en el calendario: ' + k);
    const d = im.describe(e.type, r);
    assert.ok(d && d.lines.length && d.why, 'sin texto: ' + k);
    assert.ok(!/\{|\}|undefined|NaN/.test(d.lines.join(' ') + d.why), 'texto raro en ' + k + ': ' + d.lines.join(' '));
    if (r.src) assert.match(r.src, /^https:\/\/www\.(federalreserve|bls|bea)\.gov\//, 'fuente oficial en ' + k);
  }
});

