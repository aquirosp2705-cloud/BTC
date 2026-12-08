// Pruebas de los cálculos: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const calc = require('../js/calc.js');
const fmt = require('../js/format.js');

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const fresh = () => ({ positions: {}, watch: [], history: [], cash: 1000, realized: 0 });

test('compra: monedas y precio promedio', () => {
  const s = fresh();
  calc.buy(s, { sym: 'BTC', usd: 500, qty: 0.01, fromCash: true });
  calc.buy(s, { sym: 'BTC', usd: 300, qty: 0.005 });
  near(s.positions.BTC.qty, 0.015);
  near(s.positions.BTC.invested, 800);
  near(s.cash, 500);
  const m = calc.positionMetrics(s.positions.BTC, 60000);
  near(m.value, 900);
  near(m.pnl, 100);
  near(m.pnlPct, 0.125);
  near(m.avg, 800 / 0.015);
});

test('venta parcial usa costo promedio y suma al disponible', () => {
  const s = fresh();
  calc.buy(s, { sym: 'ETH', usd: 1000, qty: 0.5 });
  const e = calc.sell(s, { sym: 'ETH', qty: 0.25, price: 3000, toCash: true });
  near(e.cost, 500);
  near(e.pnl, 250);
  near(s.positions.ETH.invested, 500);
  near(s.realized, 250);
  near(s.cash, 1750);
});

test('venta total cierra la posición y la deja en seguimiento', () => {
  const s = fresh();
  calc.buy(s, { sym: 'SOL', usd: 100, qty: 1 });
  const e = calc.sell(s, { sym: 'SOL', qty: 1, price: 80 });
  assert.equal(e.closed, true);
  assert.equal(s.positions.SOL, undefined);
  assert.ok(s.watch.includes('SOL'));
  near(s.realized, -20);
  assert.throws(() => calc.sell(s, { sym: 'SOL', qty: 1, price: 80 }));
});

test('no se puede vender más de lo que se tiene', () => {
  const s = fresh();
  calc.buy(s, { sym: 'BTC', usd: 100, qty: 0.001 });
  assert.throws(() => calc.sell(s, { sym: 'BTC', qty: 0.002, price: 1 }));
});

test('corregir monedas e invertido', () => {
  const s = fresh();
  calc.buy(s, { sym: 'ADA', usd: 100, qty: 200 });
  calc.edit(s, { sym: 'ADA', qty: 199.8, invested: 100 });
  near(s.positions.ADA.qty, 199.8);
  assert.equal(s.history[0].type, 'adjust');
});

test('totales con disponible', () => {
  const s = fresh();
  calc.buy(s, { sym: 'BTC', usd: 500, qty: 0.01 });
  calc.buy(s, { sym: 'ETH', usd: 500, qty: 0.2 });
  const q = { BTC: { price: 60000, dayOpen: 50000 }, ETH: { price: 2000, dayOpen: 2000 } };
  const T = calc.totals(s, (k) => q[k]);
  near(T.value, 1000);
  near(T.invested, 1000);
  near(T.pnl, 0);
  near(T.total, 2000);
  near(T.dayPnl, 100);
});

test('mínimo, máximo y variación de un periodo', () => {
  const D = calc.DAY;
  const t0 = calc.startOfDay(Date.now());
  // [t, o, h, l, c]
  const daily = [];
  for (let i = 10; i >= 0; i--) daily.push([t0 - i * D, 100 + i, 120 + i, 90 + i, 100 + i]);
  const st = calc.periodStats(daily, 105, t0, 7);
  near(st.open, 107);
  near(st.low, 90);
  near(st.high, 127);
  near(st.chg, 105 / 107 - 1);
  const today = calc.periodStats(daily, 105, t0, 0);
  near(today.open, 100);
  near(today.low, 90);
  near(today.high, 120);
});

test('formato y lectura de números', () => {
  fmt.setStyle('en');
  assert.equal(fmt.usd(1234.5), '$1,234.50');
  near(fmt.parse('1,234.56'), 1234.56);
  near(fmt.parse('$ 500'), 500);
  fmt.setStyle('es');
  near(fmt.parse('1.234,56'), 1234.56);
  near(fmt.parse('0,5'), 0.5);
});
