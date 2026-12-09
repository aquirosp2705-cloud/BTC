// Pruebas del calendario de eventos (hora de Ecuador): node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const ev = require('../js/events.js');

const iso = (ts) => new Date(ts).toISOString().slice(0, 16);
const find = (list, type, day) => list.find((e) => e.type === type && ev.dayKey(e.ts) === day);

test('hora de Nueva York → UTC, con y sin horario de verano', () => {
  assert.equal(iso(ev.zonedToUtc('2026-12-10', '08:30', ev.TZ_NY)), '2026-12-10T13:30'); // invierno: UTC−5
  assert.equal(iso(ev.zonedToUtc('2027-04-13', '08:30', ev.TZ_NY)), '2027-04-13T12:30'); // verano: UTC−4
  assert.equal(iso(ev.zonedToUtc('2027-03-12', '08:30', ev.TZ_NY)), '2027-03-12T13:30'); // viernes antes del cambio (14-mar)
  assert.equal(iso(ev.zonedToUtc('2027-03-15', '08:30', ev.TZ_NY)), '2027-03-15T12:30'); // lunes después
  assert.equal(iso(ev.zonedToUtc('2027-11-10', '08:30', ev.TZ_NY)), '2027-11-10T13:30'); // ya volvió (7-nov)
  assert.equal(iso(ev.zonedToUtc('2026-12-09', '14:00', ev.TZ_EC)), '2026-12-09T19:00'); // Ecuador: UTC−5 siempre
});

test('las fechas oficiales salen en hora de Ecuador', () => {
  const now = Date.UTC(2026, 11, 9, 4, 0); // 8-dic-2026, 23:00 en Ecuador
  const all = ev.all(now);
  const fomc = find(all, 'fomc', '2026-12-09');
  assert.ok(fomc, 'FOMC del 9-dic');
  assert.equal(ev.time(fomc.ts), '14:00');
  assert.equal(ev.time(fomc.extra.ts), '14:30');
  assert.equal(ev.time(find(all, 'cpi', '2026-12-10').ts), '08:30');
  assert.equal(ev.time(find(all, 'cpi', '2027-04-13').ts), '07:30'); // EE. UU. en verano: una hora antes en Ecuador
  assert.equal(ev.time(find(all, 'fomc', '2027-03-17').ts), '13:00');
  assert.equal(ev.time(find(all, 'jolts', '2027-01-05').ts), '10:00');
  assert.equal(ev.time(find(all, 'nfp', '2027-01-08').ts), '08:30');
  assert.equal(find(all, 'cpi', '2026-12-10').sub, 'Dato de noviembre 2026');
  assert.equal(find(all, 'gdp', '2027-01-28').imp, 2); // primera estimación
  assert.equal(find(all, 'gdp', '2027-02-25').imp, 1);
});

test('actas de la Fed 3 semanas después de cada decisión', () => {
  const all = ev.all(Date.UTC(2026, 11, 9));
  const fomc = all.filter((e) => e.type === 'fomc');
  const mins = all.filter((e) => e.type === 'minutes');
  assert.equal(fomc.length, 9); // la del 28-oct-2026 (ya salió) y las 8 que vienen
  assert.equal(mins.length, fomc.length);
  assert.ok(find(all, 'minutes', '2026-12-30'));
  assert.ok(find(all, 'minutes', '2027-02-17'));
  assert.ok(find(all, 'minutes', '2027-12-08'));
});

test('vencimiento de opciones: último viernes del mes a las 03:00 de Ecuador', () => {
  assert.equal(new Date(ev.lastFriday(2026, 11)).toISOString().slice(0, 10), '2026-12-25');
  assert.equal(new Date(ev.lastFriday(2027, 0)).toISOString().slice(0, 10), '2027-01-29');
  assert.equal(new Date(ev.lastFriday(2027, 3)).toISOString().slice(0, 10), '2027-04-30');
  const all = ev.all(Date.UTC(2026, 11, 9));
  const dec = find(all, 'opex', '2026-12-25');
  assert.ok(dec);
  assert.equal(ev.time(dec.ts), '03:00');
  assert.equal(dec.imp, 2); // trimestral
  assert.equal(find(all, 'opex', '2027-01-29').imp, 1);
});

test('próximos eventos: en orden, sin los viejos y con filtro de importancia', () => {
  const now = Date.UTC(2026, 11, 9, 4, 0);
  const up = ev.upcoming(now, { days: 30 });
  assert.ok(up.length > 5);
  for (let i = 1; i < up.length; i++) assert.ok(up[i].ts >= up[i - 1].ts);
  assert.ok(up.every((e) => e.ts >= now - 2 * 3600000 && e.ts <= now + 30 * 86400000));
  assert.equal(up[0].type, 'fomc');
  assert.ok(!up.some((e) => e.type === 'nfp' && ev.dayKey(e.ts) === '2026-12-04'), 'el empleo del 4-dic ya pasó');
  const imp = ev.upcoming(now, { days: 31, minImp: 3 });
  assert.ok(imp.every((e) => e.imp === 3));
  assert.deepEqual(imp.map((e) => e.type), ['fomc', 'cpi', 'nfp']);
});

test('textos de día y cuenta regresiva', () => {
  const now = Date.UTC(2026, 11, 9, 4, 0); // 8-dic 23:00 Ecuador
  assert.equal(ev.dayLabel(Date.UTC(2026, 11, 9, 3, 0), now).rel, 'Hoy'); // 8-dic 22:00 Ecuador
  assert.equal(ev.dayLabel(Date.UTC(2026, 11, 9, 19, 0), now).rel, 'Mañana');
  assert.equal(ev.dayLabel(Date.UTC(2026, 11, 10, 13, 30), now).rel, '');
  assert.equal(ev.until(now + 35 * 60000, now), 'en 35 min');
  assert.equal(ev.until(now + (3 * 60 + 20) * 60000, now), 'en 3 h 20 min');
  assert.equal(ev.until(now + 15 * 3600000, now), 'en 15 h');
  assert.equal(ev.until(now + 5 * 86400000, now), 'en 5 días');
  assert.equal(ev.until(now - 10 * 60000, now), 'hace 10 min');
  assert.equal(ev.nyAhead(Date.UTC(2027, 5, 1)), 1);
  assert.equal(ev.nyAhead(Date.UTC(2027, 0, 1)), 0);
});

test('cada evento tiene una clave estable: tipo y fecha de Nueva York', () => {
  const all = ev.all(Date.UTC(2026, 11, 9));
  assert.equal(find(all, 'cpi', '2026-12-10').key, 'cpi:2026-12-10');
  assert.equal(find(all, 'fomc', '2026-12-09').key, 'fomc:2026-12-09');
  assert.equal(find(all, 'opex', '2026-12-25').key, 'opex:2026-12-25');
  const keys = all.map((e) => e.key);
  assert.equal(new Set(keys).size, keys.length, 'sin claves repetidas');
});

test('ya salieron: lo más reciente primero, solo lo pasado y con filtro de importancia', () => {
  const now = Date.UTC(2026, 11, 9, 19, 40); // 40 min después de la Fed
  const done = ev.recent(now, { days: 45 });
  assert.equal(done[0].key, 'fomc:2026-12-09');
  assert.ok(done.some((e) => e.key === 'nfp:2026-12-04'));
  assert.ok(done.some((e) => e.key === 'opex:2026-11-27'), 'el vencimiento del mes pasado');
  assert.ok(done.every((e) => e.ts <= now && e.ts >= now - 45 * 86400000));
  for (let i = 1; i < done.length; i++) assert.ok(done[i].ts <= done[i - 1].ts);
  assert.ok(ev.recent(now, { days: 45, minImp: 2 }).every((e) => e.imp >= 2));
  assert.ok(!ev.recent(Date.UTC(2026, 11, 9, 18, 59), { days: 1 }).some((e) => e.type === 'fomc'), 'antes de las 14:00 la Fed todavía no sale');
  assert.equal(ev.dayLabel(Date.UTC(2026, 11, 8, 19, 0), now).rel, 'Ayer');
});

test('octubre y noviembre de 2026 (ya salieron) con su hora de Ecuador', () => {
  const all = ev.all(Date.UTC(2026, 11, 9, 20));
  const at = (key) => { const e = all.find((x) => x.key === key); assert.ok(e, key); return ev.time(e.ts); };
  assert.equal(at('fomc:2026-10-28'), '13:00'); // EE. UU. todavía en horario de verano
  assert.equal(at('pce:2026-10-29'), '07:30');
  assert.equal(at('gdp:2026-10-29'), '07:30');
  assert.equal(at('jolts:2026-11-03'), '10:00'); // ya en invierno: misma hora que Nueva York
  assert.equal(at('nfp:2026-11-06'), '08:30');
  assert.equal(at('cpi:2026-11-10'), '08:30');
  assert.equal(at('ppi:2026-11-13'), '08:30');
  assert.equal(at('minutes:2026-11-18'), '14:00');
  assert.equal(at('pce:2026-11-25'), '08:30');
  assert.equal(at('jolts:2026-12-01'), '10:00');
  assert.equal(all.find((x) => x.key === 'gdp:2026-10-29').imp, 2); // primera estimación
  assert.equal(all.find((x) => x.key === 'gdp:2026-11-25').imp, 1);
});

