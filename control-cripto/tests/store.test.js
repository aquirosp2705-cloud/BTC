// Pruebas de store.normalize (datos guardados y sincronizados): node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// store.js es un módulo de navegador: se carga con calc.js y coins.js en un contexto con un localStorage de mentira.
function loadStore() {
  const ls = new Map();
  const win = {
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    addEventListener: () => {},
  };
  win.window = win;
  win.self = win;
  const ctx = vm.createContext(Object.assign(win, { console, Date, Math, JSON, Set, Map }));
  for (const f of ['calc.js', 'coins.js', 'store.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
  return ctx.CC.store;
}

const store = loadStore();
const clone = (x) => JSON.parse(JSON.stringify(x));
const frac = (t) => t - Math.floor(t);
// Datos guardados por la versión anterior (v1): casilla «Pagar con mi disponible» desmarcada en dos compras.
const v1 = {
  v: 1, cash: 2943.07, realized: 0, created: 1796754236492, watch: [], coins: {}, history: [], demo: false,
  positions: { BTC: { qty: 0.06501007, invested: 6280.47, created: 1, updated: 1, note: '' } },
  orders: [
    { id: 'a', sym: 'BTC', side: 'buy', price: 45000, qty: 800 / 45000, usd: 800, when: 'below', cash: false, created: 1, note: '' },
    { id: 'b', sym: 'BTC', side: 'buy', price: 42000, qty: 1000 / 42000, usd: 1000, when: 'below', cash: false, created: 1, note: '' },
    { id: 'c', sym: 'BTC', side: 'sell', price: 110000, qty: 0.0025, usd: 275, when: 'above', cash: false, created: 1, note: '' },
    { id: 'd', sym: 'BTC', side: 'buy', price: 50000, qty: 0.004, usd: 200, when: 'below', cash: true, created: 1, note: '' },
  ],
};
const cashOf = (s) => Object.fromEntries(s.orders.map((o) => [o.id, o.cash]));
// Lo que hace una versión vieja de la app abierta en otro dispositivo: reescribe v:1, conserva `created` y las casillas.
const viaOldApp = (s) => Object.assign(clone(s), { v: 1 });

test('datos v1: las compras pasan una vez a pagarse con el disponible (las ventas no cambian)', () => {
  const s = store.normalize(clone(v1));
  assert.deepEqual(cashOf(s), { a: true, b: true, c: false, d: true });
  assert.equal(s.v, 2);
  assert.equal(frac(s.created), 0.5);
  assert.equal(Math.floor(s.created), v1.created);
  assert.deepEqual(store.normalize(clone(s)), s, 'normalizar otra vez no cambia nada');
});

test('lo que la persona desmarca después se respeta aunque los datos pasen por una versión vieja', () => {
  const s = store.normalize(clone(v1));
  s.orders.find((o) => o.id === 'b').cash = false;
  const back = store.normalize(viaOldApp(s));
  assert.equal(back.orders.find((o) => o.id === 'b').cash, false);
  assert.equal(back.orders.find((o) => o.id === 'a').cash, true);
});

test('datos v2 sin marca (versión publicada antes de la marca) no se vuelven a pasar', () => {
  const s = clone(v1);
  s.v = 2;
  assert.deepEqual(cashOf(store.normalize(s)), { a: false, b: false, c: false, d: true });
});

test('sin disponible USD no se marca ninguna compra', () => {
  const s = clone(v1);
  s.cash = 0;
  const n = store.normalize(s);
  assert.deepEqual(cashOf(n), { a: false, b: false, c: false, d: true });
  assert.equal(frac(n.created), 0.5);
});
