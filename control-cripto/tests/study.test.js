// Pruebas del estudio de velas: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const study = require('../js/study.js');

const HOUR = 3600000;
const T0 = Date.UTC(2026, 0, 5); // lunes 5-ene-2026, 00:00 UTC

/* Velas sintéticas: cada una abre en el cierre anterior; mechas de `w` (fracción del precio). */
function mk(closes, ms, w) {
  const step = ms || HOUR;
  const wick = w == null ? 0.002 : w;
  return closes.map((c, i) => {
    const o = i ? closes[i - 1] : c;
    return { t: T0 + i * step, o, h: Math.max(o, c) * (1 + wick), l: Math.min(o, c) * (1 - wick), c, v: 1000, end: T0 + (i + 1) * step - 1 };
  });
}
const after = (cs) => cs[cs.length - 1].end + 1; // "ahora" justo después de la última vela: todas cerradas
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 - 0.5; };

test('medias, RSI y ATR', () => {
  const m = study.sma([1, 2, 3, 4, 5], 3);
  assert.ok(Number.isNaN(m[1]));
  assert.equal(m[2], 2);
  assert.equal(m[4], 4);
  const up = study.rsi(Array.from({ length: 30 }, (_, i) => 100 + i), 14);
  assert.equal(up[29], 100);
  const cs = mk(Array.from({ length: 30 }, () => 100), HOUR, 0.01);
  const a = study.atr(cs, 14);
  assert.ok(Math.abs(a[29] - 2.0001) < 0.01, 'ATR ≈ 2 (rango de 2 %)');
});

test('subida sostenida → tendencia alcista', () => {
  seed = 7;
  const closes = Array.from({ length: 160 }, (_, i) => 100 * (1 + 0.004 * i) + rnd() * 0.6);
  const cs = mk(closes);
  const r = study.analyze(cs, { tf: '1h', now: after(cs) });
  assert.equal(r.ok, true);
  assert.equal(r.n, 72);
  assert.equal(r.trend.dir, 1);
  assert.match(r.trend.label, /alcista/);
  assert.ok(r.chg > 0);
  assert.ok(!/NaN|undefined/.test(r.lead), r.lead);
});

test('caída sostenida → tendencia bajista', () => {
  seed = 11;
  const closes = Array.from({ length: 160 }, (_, i) => 200 * (1 - 0.003 * i) + rnd() * 0.6);
  const cs = mk(closes);
  const r = study.analyze(cs, { tf: '1h', now: after(cs) });
  assert.equal(r.trend.dir, -1);
  assert.match(r.lead, /bajó/);
});

test('rango entre 100 y 110 → soporte y resistencia probados varias veces', () => {
  const closes = [];
  for (let i = 0; i < 90; i++) { const k = i % 10; closes.push(k < 5 ? 100 + k * 2.5 : 110 - (k - 5) * 2.5); }
  closes.push(104);
  const cs = mk(closes, HOUR, 0.001);
  const r = study.analyze(cs, { tf: '1h', now: after(cs) });
  const res = r.levels.res.find((L) => Math.abs(L.price - 110) < 1);
  const sup = r.levels.sup.find((L) => Math.abs(L.price - 100) < 1);
  assert.ok(res && res.touches >= 3, 'resistencia cerca de 110');
  assert.ok(sup && sup.touches >= 3, 'soporte cerca de 100');
  assert.equal(r.trend.dir, 0, 'sin dirección clara');
});

test('martillo tras una caída', () => {
  const closes = Array.from({ length: 40 }, (_, i) => 100 * Math.pow(0.99, i));
  const cs = mk(closes);
  const pc = cs[cs.length - 1].c;
  const o = pc * 0.995;
  const c = o * 1.002;
  cs.push({ t: T0 + 40 * HOUR, o, h: c * 1.001, l: o * 0.95, c, v: 1000, end: T0 + 41 * HOUR - 1 });
  const r = study.analyze(cs, { tf: '1h', now: after(cs) });
  const last = r.patterns.find((p) => p.i === r.n - 1);
  assert.ok(last, 'hay patrón en la última vela');
  assert.equal(last.key, 'hammer');
  assert.equal(last.bias, 1);
});

test('envolvente alcista tras una caída', () => {
  const closes = Array.from({ length: 40 }, (_, i) => 100 * Math.pow(0.99, i));
  const cs = mk(closes);
  const X = cs[cs.length - 1].c;
  cs.push({ t: T0 + 40 * HOUR, o: X, h: X * 1.001, l: X * 0.989, c: X * 0.99, v: 1000, end: T0 + 41 * HOUR - 1 });
  cs.push({ t: T0 + 41 * HOUR, o: X * 0.985, h: X * 1.011, l: X * 0.984, c: X * 1.01, v: 1000, end: T0 + 42 * HOUR - 1 });
  const r = study.analyze(cs, { tf: '1h', now: after(cs) });
  const last = r.patterns.find((p) => p.i === r.n - 1);
  assert.ok(last && last.key === 'bullEng', 'envolvente alcista');
});

test('la vela en curso no se usa para patrones', () => {
  const closes = Array.from({ length: 40 }, (_, i) => 100 * Math.pow(0.99, i));
  const cs = mk(closes);
  const pc = cs[cs.length - 1].c;
  const o = pc * 0.995;
  const c = o * 1.002;
  cs.push({ t: T0 + 40 * HOUR, o, h: c * 1.001, l: o * 0.95, c, v: 1000, end: T0 + 41 * HOUR - 1 });
  const r = study.analyze(cs, { tf: '1h', now: T0 + 40 * HOUR + 60000 }); // la última vela sigue abierta
  assert.equal(r.live, true);
  assert.ok(!r.patterns.some((p) => p.i === r.n - 1));
});

test('velas a partir de precios sueltos (respaldo)', () => {
  const pts = Array.from({ length: 48 }, (_, i) => [T0 + i * HOUR, 100 + i]);
  const c4 = study.fromPoints(pts, 4 * HOUR, 0);
  assert.equal(c4.length, 12);
  assert.equal(c4[0].o, 100);
  assert.equal(c4[0].c, 103);
  assert.equal(c4[1].o, 103); // abre en el cierre anterior
  assert.equal(c4[1].h, 107);
  const wed = T0 + 2 * 24 * HOUR; // miércoles
  const days = Array.from({ length: 21 }, (_, i) => [wed + i * 24 * HOUR, 50 + i]);
  const w = study.fromPoints(days, 7 * 24 * HOUR, 0);
  assert.equal(w[0].t, T0); // la semana empieza el lunes
  assert.equal(new Date(w[1].t).getUTCDay(), 1);
});

test('tu precio promedio se describe sin recomendar', () => {
  const closes = Array.from({ length: 80 }, (_, i) => 100 + i * 0.1);
  const cs = mk(closes);
  const r = study.analyze(cs, { tf: '1h', now: after(cs), avg: 120 });
  assert.match(r.avg.text, /por encima del precio actual/);
  assert.ok(!/\b(compra|compre|vende|venda)\b/i.test(r.lead + r.avg.text));
});
