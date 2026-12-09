// Pruebas del mapa de liquidaciones estimado: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const liq = require('../js/liq.js');

const HOUR = 3600000;
const T0 = Date.UTC(2026, 10, 1); // 1-nov-2026, 00:00 UTC
const sum = (a) => a.reduce((s, x) => s + x, 0);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* Velas horarias planas en `p` (rango ±w), con compra agresiva `buy` (fracción del volumen). */
function flat(n, p, o) {
  const op = o || {};
  const w = op.w == null ? 0.001 : op.w;
  return Array.from({ length: n }, (_, i) => ({ t: T0 + i * HOUR, o: p, h: p * (1 + w), l: p * (1 - w), c: p, v: 1000, tb: 1000 * (op.buy == null ? 0.5 : op.buy) }));
}
/* Interés abierto por hora: oi[i] = valor al inicio de la vela i (más uno al final). */
const series = (vals) => new Map(vals.map((v, i) => [T0 + i * HOUR, v]));
/* Monto por liquidar alrededor de un precio (± tol relativa) */
function around(m, arr, p, tol) {
  let s = 0;
  for (let j = 0; j < m.nB; j++) { const x = m.pMin + (j + 0.5) * m.step; if (Math.abs(x - p) <= p * tol) s += arr[j]; }
  return s;
}

test('precio de liquidación por apalancamiento', () => {
  assert.ok(near(liq.liqDist(10), 0.095, 1e-12));
  assert.ok(near(liq.liqPrice(100, 10, 'long'), 90.5, 1e-9));
  assert.ok(near(liq.liqPrice(100, 10, 'short'), 109.5, 1e-9));
  assert.ok(near(liq.liqPrice(100, 100, 'long'), 99.5, 1e-9));
  assert.ok(near(sum(liq.LEVERAGE.map((x) => x.w)), 1, 1e-9));
});

test('paso de la grilla y reparto longs/shorts', () => {
  assert.equal(liq.niceStep(47), 50);
  assert.equal(liq.niceStep(120), 200);
  assert.equal(liq.niceStep(10), 10);
  assert.equal(liq.longShare({ v: 100, tb: 50 }), 0.5);
  assert.ok(liq.longShare({ v: 100, tb: 60 }) > 0.7); // compras agresivas → más longs
  assert.equal(liq.longShare({ v: 100, tb: 100 }), 0.8); // con tope
  assert.equal(liq.longShare({ v: 0, tb: 0 }), 0.5);
});

test('cambio del interés abierto con varios exchanges y el dato en vivo', () => {
  const cs = flat(4, 100);
  const a = series([10, 12, 11]); // falta la foto del final de la vela 2 y de la 3
  const b = series([5, 5, 6, 6, 7]);
  const r = liq.deltas(cs, { a, b }, { a: 15 });
  assert.deepEqual(Array.from(r.d), [2 + 0, -1 + 1, 4 + 0, 0 + 1]); // vela 2: en vivo 15 − 11
  assert.deepEqual(r.used.sort(), ['a', 'b']);
  assert.equal(r.start, 15);
});

test('posiciones nuevas: longs abajo y shorts arriba, en sus niveles', () => {
  const cs = flat(3, 100000);
  const oi = { x: series([100, 110, 110, 110]) }; // +10 BTC en la primera hora
  const m = liq.build({ candles: cs, oi }, { halfLife: 1e12, binSize: 50 });
  const usd = 10 * 100000;
  assert.ok(near(sum(m.L) + sum(m.S), usd, usd * 1e-6), 'todo lo nuevo queda por liquidar');
  assert.ok(near(sum(m.L), usd / 2, usd * 1e-6), 'mitad longs con compra/venta pareja');
  for (let j = 0; j < m.nB; j++) {
    const x = m.pMin + (j + 0.5) * m.step;
    if (m.L[j] > 0) assert.ok(x < 100000, 'longs solo por debajo del precio');
    if (m.S[j] > 0) assert.ok(x > 100000, 'shorts solo por encima del precio');
  }
  // 10x: long cerca de 90.500 y short cerca de 109.500, con su peso
  const w10 = liq.LEVERAGE.find((q) => q.x === 10).w;
  assert.ok(near(around(m, m.L, 90500, 0.002), (usd / 2) * w10, usd * 0.01));
  assert.ok(near(around(m, m.S, 109500, 0.002), (usd / 2) * w10, usd * 0.01));
  assert.equal(m.used[0], 'x');
  assert.equal(m.keep, 3);
});

test('si el precio pasa por un nivel, esas posiciones se liquidan', () => {
  const cs = flat(4, 100000);
  // La hora 2 cae hasta 95.000 (−5 %): se van los longs de 25x, 50x y 100x; los de 10x (−9,5 %) quedan.
  cs[2] = { ...cs[2], l: 95000, c: 99000 };
  const oi = { x: series([100, 110, 110, 110, 110]) };
  const m = liq.build({ candles: cs, oi }, { halfLife: 1e12, binSize: 50 });
  assert.equal(around(m, m.L, 99500, 0.002), 0, '100x liquidados');
  assert.equal(around(m, m.L, 96500, 0.003), 0, '25x liquidados');
  assert.ok(around(m, m.L, 90500, 0.002) > 0, '10x siguen vivos');
  assert.ok(around(m, m.S, 100500, 0.002) > 0, 'los shorts no se tocan');
  assert.ok(m.liquidated > 0);
  // La columna de la hora 1 todavía los tenía; la de la hora 3 ya no.
  const col = (k, arr, p) => { const j = Math.floor((p - m.pMin) / m.step); return arr[k * m.nB + j]; };
  assert.ok(col(1, m.colL, 99500) > 0);
  assert.equal(col(3, m.colL, 99500), 0);
});

test('si baja el interés abierto se cierran posiciones (más shorts si dominan las compras)', () => {
  const cs = flat(3, 100000);
  cs[1] = { ...cs[1], tb: 700 }; // en la hora 1 compran más: cierran shorts
  const oi = { x: series([100, 200, 150, 150]) };
  const m = liq.build({ candles: cs, oi }, { halfLife: 1e12, binSize: 50 });
  const before = 100 * 100000; // lo abierto en la hora 0
  assert.ok(sum(m.L) + sum(m.S) < before, 'se cerró algo');
  assert.ok(sum(m.S) < sum(m.L), 'cerraron más shorts que longs');
});

test('lo que ya estaba abierto al empezar se ubica con las horas previas', () => {
  const pre = flat(24, 80000).map((c, i) => ({ ...c, t: T0 - (24 - i) * HOUR }));
  const cs = flat(3, 80000);
  const oi = { x: series([50, 50, 50, 50]) };
  const m = liq.build({ candles: cs, pre, oi }, { halfLife: 1e12, binSize: 50 });
  assert.ok(near(sum(m.L) + sum(m.S), 50 * 80000, 50 * 80000 * 1e-6), 'escalado al interés abierto inicial');
  assert.ok(around(m, m.L, 80000 * (1 - liq.liqDist(10)), 0.003) > 0);
});

test('zonas fuertes y montos acumulados', () => {
  const cs = flat(3, 100000);
  const oi = { x: series([100, 110, 110, 110]) };
  const m = liq.build({ candles: cs, oi }, { halfLife: 1e12, binSize: 50 });
  const z = liq.zones(m, { range: 0.12, max: 3 });
  assert.ok(z.above.length > 0 && z.below.length > 0);
  for (const q of z.above) { assert.equal(q.side, 'short'); assert.ok(q.dist > 0 && q.lo < q.hi && q.usd > 0); }
  for (const q of z.below) { assert.equal(q.side, 'long'); assert.ok(q.dist < 0); }
  // Ordenadas por cercanía al precio
  for (let i = 1; i < z.above.length; i++) assert.ok(Math.abs(z.above[i].dist) >= Math.abs(z.above[i - 1].dist));
  // Acumulado: hasta +12 % incluye 100x, 50x, 25x, 20x y 10x de los shorts, pero no 5x
  const up12 = liq.cumulative(m, 112000);
  const w5 = liq.LEVERAGE.find((q) => q.x === 5).w;
  assert.ok(near(up12, sum(m.S) * (1 - w5), sum(m.S) * 0.01));
  assert.ok(z.up10 <= up12 && z.up5 <= z.up10);
  assert.equal(liq.cumulative(m, m.price), 0);
});

test('datos vacíos no rompen nada', () => {
  assert.equal(liq.build({ candles: [] }), null);
  const m = liq.build({ candles: flat(5, 50000), oi: {} });
  assert.equal(sum(m.L) + sum(m.S), 0);
  const z = liq.zones(m);
  assert.deepEqual([z.above.length, z.below.length, z.up5, z.dn5], [0, 0, 0, 0]);
});
