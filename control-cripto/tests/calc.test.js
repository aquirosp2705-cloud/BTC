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

test('posiciones iniciales: varias a la vez y disponible', () => {
  const s = fresh();
  calc.initPositions(s, [{ sym: 'BTC', qty: 0.05, usd: 3000 }, { sym: 'ETH', qty: 1.2, usd: 2400 }], { cash: 750 });
  near(s.positions.BTC.qty, 0.05);
  near(s.positions.ETH.invested, 2400);
  near(s.cash, 750);
  assert.ok(s.history.some((h) => h.init && h.sym === 'BTC'));
  assert.throws(() => calc.initPositions(s, [{ sym: 'SOL', qty: 1, usd: 1 }, { sym: 'SOL', qty: 2, usd: 2 }]), /dos veces/);
  assert.throws(() => calc.initPositions(s, [{ sym: 'ADA', qty: 0, usd: 1 }]));
});

test('orden de compra límite: se activa al bajar y suma monedas al confirmar', () => {
  const s = fresh();
  const o = calc.addOrder(s, { sym: 'BTC', side: 'buy', price: 50000, qty: 0.004, usd: 200, cash: true, cur: 52000 });
  assert.equal(o.when, 'below');
  assert.equal(calc.orderHit(o, 50500, 50500), false);
  assert.equal(calc.orderHit(o, 49990, 49990), true);
  near(calc.orderDistance(o, 52000), 50000 / 52000 - 1);
  const e = calc.fillOrder(s, o.id, {});
  assert.equal(e.type, 'buy');
  near(s.positions.BTC.qty, 0.004);
  near(s.positions.BTC.invested, 200);
  near(s.cash, 800);
  assert.equal(s.orders.length, 0);
});

test('orden de venta (toma de ganancia) y stop-loss', () => {
  const s = fresh();
  calc.buy(s, { sym: 'ETH', usd: 2000, qty: 1 });
  const tp = calc.addOrder(s, { sym: 'ETH', side: 'sell', price: 2600, qty: 0.5, cash: true, cur: 2400 });
  const sl = calc.addOrder(s, { sym: 'ETH', side: 'sell', price: 1800, qty: 0.5, cur: 2400 });
  assert.equal(tp.when, 'above');
  assert.equal(sl.when, 'below');
  const e = calc.fillOrder(s, tp.id, {});
  near(e.pnl, 300);
  near(s.cash, 2300);
  near(s.positions.ETH.qty, 0.5);
  assert.throws(() => calc.addOrder(s, { sym: 'ETH', side: 'sell', price: 3000, qty: 5 }));
  assert.throws(() => calc.addOrder(s, { sym: 'DOGE', side: 'sell', price: 1, qty: 5 }));
});

test('orden: sin disponible suficiente no se confirma; editar reinicia la alerta', () => {
  const s = fresh();
  s.cash = 100;
  const o = calc.addOrder(s, { sym: 'SOL', side: 'buy', price: 50, qty: 4, usd: 200, cash: true, cur: 60 });
  assert.throws(() => calc.fillOrder(s, o.id, {}), /no alcanza/);
  s.orders[0].hitAt = Date.now();
  calc.updateOrder(s, o.id, { sym: 'SOL', side: 'buy', price: 45, qty: 2, usd: 90, cash: true, note: '', cur: 60 });
  assert.equal(s.orders[0].hitAt, undefined);
  near(s.orders[0].usd, 90);
  calc.fillOrder(s, o.id, {});
  near(s.cash, 10);
  calc.addOrder(s, { sym: 'SOL', side: 'buy', price: 40, qty: 1, cur: 50 });
  assert.equal(calc.cancelOrder(s, s.orders[0].id).sym, 'SOL');
  assert.equal(s.orders.length, 0);
});

test('orden: editar cantidad/USD de una orden que ya llegó conserva su dirección y el «¡Llegó!»', () => {
  const s = fresh();
  const o = calc.addOrder(s, { sym: 'BTC', side: 'buy', price: 48097, qty: 0.001, usd: 48.1, cash: true, cur: 50000 });
  assert.equal(o.when, 'below');
  const created = o.created;
  s.orders[0].hitAt = 123;
  s.orders[0].hitPrice = 48097;
  // El precio actual (47,670) ya pasó el objetivo: antes esto invertía la orden a «compra stop».
  calc.updateOrder(s, o.id, { sym: 'BTC', side: 'buy', price: 48097, qty: 0.000999, usd: 48.1, cash: false, note: '', cur: 47670 });
  assert.equal(s.orders[0].when, 'below');
  assert.equal(s.orders[0].hitAt, 123);
  assert.equal(s.orders[0].created, created);
  // Stop-loss editado sin precio actual: no se vuelve «al subir».
  s.positions.ETH = { qty: 1, invested: 3000 };
  calc.addOrder(s, { sym: 'ETH', side: 'sell', price: 2500, qty: 0.5, when: 'below' });
  const sl = s.orders[1];
  calc.updateOrder(s, sl.id, { sym: 'ETH', side: 'sell', price: 2400, qty: 0.5, cur: NaN });
  assert.equal(s.orders[1].when, 'below');
  // Cambiar el precio objetivo sí recalcula la dirección y reinicia la alerta.
  calc.updateOrder(s, o.id, { sym: 'BTC', side: 'buy', price: 52000, qty: 0.001, cur: 50000 });
  assert.equal(s.orders[0].when, 'above');
  assert.equal(s.orders[0].hitAt, undefined);
});

test('promedio proyectado: compras pendientes en orden, sin tocar los datos', () => {
  // Datos como los del portafolio real: 0.06501007 BTC por US$6,280.47 (promedio ≈ 96,608).
  const s = fresh();
  s.positions.BTC = { qty: 0.06501007, invested: 6280.47 };
  calc.addOrder(s, { sym: 'BTC', side: 'buy', price: 40000, qty: 0.0125, usd: 500, cur: 90000 });
  calc.addOrder(s, { sym: 'BTC', side: 'buy', price: 45000, qty: 0.0066666667, usd: 300, cur: 90000 });
  calc.addOrder(s, { sym: 'BTC', side: 'buy', price: 42000, qty: 0.0357142857, usd: 1500, cur: 90000 });
  calc.addOrder(s, { sym: 'BTC', side: 'sell', price: 110000, qty: 0.0025, cur: 90000 });
  calc.addOrder(s, { sym: 'ETH', side: 'buy', price: 2000, qty: 0.1, usd: 200, cur: 3000 });
  const before = JSON.stringify(s);
  const p = calc.projectBuys(s.positions.BTC, s.orders, 'BTC', 90000);
  assert.equal(JSON.stringify(s), before); // solo simula
  assert.deepEqual(p.steps.map((x) => x.order.price), [45000, 42000, 40000]); // la venta y el ETH no entran
  near(p.start.avg, 6280.47 / 0.06501007);
  near(p.steps[0].avg, 6580.47 / (0.06501007 + 0.0066666667));
  near(p.steps[1].avg, 8080.47 / (0.06501007 + 0.0066666667 + 0.0357142857));
  near(p.end.avg, 8580.47 / (0.06501007 + 0.0066666667 + 0.0357142857 + 0.0125));
  near(p.end.qty, 0.06501007 + 0.0066666667 + 0.0357142857 + 0.0125);
  near(p.usd, 2300);
  near(p.chg, p.end.avg / p.start.avg - 1);
  assert.equal(Math.round(p.end.avg), 71569); // ≈ US$71,569
  // Sin precio actual: igual de mayor a menor (las que esperan una baja).
  assert.deepEqual(calc.projectBuys(s.positions.BTC, s.orders, 'BTC', NaN).steps.map((x) => x.order.price), [45000, 42000, 40000]);
  // Una que ya llegó a su precio va primero.
  s.orders.find((o) => o.price === 40000).hitAt = 5;
  assert.equal(calc.projectBuys(s.positions.BTC, s.orders, 'BTC', 90000).steps[0].order.price, 40000);
  // El promedio final no depende del orden.
  near(calc.projectBuys(s.positions.BTC, s.orders, 'BTC', 90000).end.avg, p.end.avg);
  // Sin posición: el promedio es el de las compras.
  const e = calc.projectBuys(null, s.orders, 'ETH', 3000);
  near(e.end.avg, 2000);
  assert.ok(Number.isNaN(e.start.avg));
  // Sin compras pendientes: nada que mostrar.
  assert.equal(calc.projectBuys(s.positions.BTC, s.orders, 'SOL', 100), null);
});

test('promediar: cuánto comprar al precio de hoy para acercar el promedio', () => {
  const pos = { qty: 0.1, invested: 9000 }; // promedio 90,000; hoy 45,000; las monedas valen 4,500
  // Lo que deja una compra
  near(calc.avgAfterBuy(pos, 45000, 0), 90000);
  near(calc.avgAfterBuy(pos, 45000, 4500), 67500); // comprar lo que valen hoy → mitad del camino
  near(calc.avgAfterBuy(null, 45000, 1000), 45000); // sin posición: el promedio es el precio de compra
  assert.ok(Number.isNaN(calc.avgAfterBuy(pos, 0, 100)));
  assert.ok(Number.isNaN(calc.avgAfterBuy(pos, 45000, -1)));
  // Cuánto comprar para un promedio objetivo
  const r = calc.buyForAvg(pos, 45000, 60000);
  near(r.usd, 9000);
  near(r.qty, 0.2);
  near(calc.avgAfterBuy(pos, 45000, r.usd), 60000, 1e-6);
  assert.equal(calc.buyForAvg(pos, 45000, 90000).why, 'same');
  assert.equal(calc.buyForAvg(pos, 45000, 90000).usd, 0);
  assert.equal(calc.buyForAvg(pos, 45000, 95000).why, 'away'); // comprar a 45,000 nunca sube el promedio
  assert.equal(calc.buyForAvg(pos, 45000, 45000).why, 'never'); // igualar el precio de hoy: ningún monto alcanza
  assert.equal(calc.buyForAvg(pos, 45000, 40000).why, 'never');
  assert.equal(calc.buyForAvg(null, 45000, 60000).why, 'none');
  assert.equal(calc.buyForAvg(pos, NaN, 60000).why, 'none');
  // Ganancia (promedio bajo el precio): comprar lo sube hacia el precio de hoy
  const g = { qty: 0.1, invested: 3000 }; // promedio 30,000
  near(calc.buyForAvg(g, 45000, 40000).usd, 9000);
  assert.equal(calc.buyForAvg(g, 45000, 20000).why, 'away');
  assert.equal(calc.buyForAvg(g, 45000, 45000).why, 'never');
  // Tabla de pasos: f ÷ (1 − f) veces lo que valen hoy tus monedas
  const L = calc.avgLadder(pos, 45000);
  near(L.value, 4500);
  near(L.gap, 1); // hoy el precio debe subir 100 % para llegar al promedio
  assert.deepEqual(L.steps.map((s) => s.f), [0.25, 0.5, 0.75, 0.9, 0.99]);
  [1500, 4500, 13500, 40500, 445500].forEach((u, i) => near(L.steps[i].usd, u, 1e-6));
  [78750, 67500, 56250, 49500, 45450].forEach((a, i) => near(L.steps[i].avg, a, 1e-6));
  [0.75, 0.5, 0.25, 0.1, 0.01].forEach((x, i) => near(L.steps[i].gap, x, 1e-12));
  L.steps.forEach((s) => near(calc.avgAfterBuy(pos, 45000, s.usd), s.avg, 1e-6));
  assert.equal(calc.avgLadder(null, 45000), null);
  assert.equal(calc.avgLadder(pos, 0), null);
});
