/* Matemática del portafolio: métricas por posición, totales, rangos por periodo
   y operaciones (compra, venta, corrección). Funciones puras, testeables en Node. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.CC = root.CC || {}).calc = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY = 86400000;
  const EPS = 1e-12;
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------------- Periodos ----------------
     PERIODS: Hoy = desde las 00:00 de hoy (hora local); 7D/30D/1A = desde las 00:00 de hace N días.
     Se calculan con velas diarias en la zona horaria del usuario. */
  const PERIODS = [
    { id: 'd0', days: 0, label: 'Hoy', long: 'Hoy' },
    { id: 'd7', days: 7, label: '7D', long: '7 días' },
    { id: 'd30', days: 30, label: '30D', long: '30 días' },
    { id: 'd365', days: 365, label: '1A', long: '1 año' },
  ];

  function startOfDay(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /* Zona horaria para el parámetro timeZone de Binance: "-5:00", "+5:30", "0" */
  function tzParam(date) {
    const off = -(date || new Date()).getTimezoneOffset();
    if (off === 0) return '0';
    const a = Math.abs(off);
    return (off < 0 ? '-' : '+') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0');
  }

  function statsFrom(open, lo, hi, last, since, partial) {
    return {
      open, low: lo, high: hi, last, since, partial: !!partial,
      chg: open > 0 ? last / open - 1 : NaN,
      fromLow: lo > 0 ? last / lo - 1 : NaN,
      fromHigh: hi > 0 ? last / hi - 1 : NaN,
      pos: hi > lo ? Math.min(1, Math.max(0, (last - lo) / (hi - lo))) : 0.5,
    };
  }

  /* daily: [[t, o, h, l, c], ...] ascendente (t = apertura de la vela).
     slack: tolerancia (ms) para velas alineadas a otra zona horaria (datos aproximados). */
  function periodStats(daily, price, todayStart, days, slack) {
    if (!daily || !daily.length) return null;
    const last = isNum(price) ? price : daily[daily.length - 1][4];
    if (!isNum(last)) return null;
    const from = todayStart - days * DAY - (slack || 0);
    let i = daily.length;
    while (i > 0 && daily[i - 1][0] >= from) i--;
    if (i === daily.length) {
      if (days !== 0) return null;
      // Aún no llega la vela de hoy (cambio de día): el día abre en el último cierre.
      const open = daily[daily.length - 1][4];
      return statsFrom(open, Math.min(open, last), Math.max(open, last), last, todayStart, false);
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = i; k < daily.length; k++) {
      if (daily[k][3] < lo) lo = daily[k][3];
      if (daily[k][2] > hi) hi = daily[k][2];
    }
    lo = Math.min(lo, last);
    hi = Math.max(hi, last);
    const partial = i === 0 && daily[0][0] > from + DAY;
    return statsFrom(daily[i][1], lo, hi, last, daily[i][0], partial);
  }

  /* Rango sobre una serie simple de precios (p. ej. sparkline horario de CoinGecko). */
  function seriesStats(prices, price, since, chgOverride) {
    const pts = (prices || []).filter(isNum);
    if (!pts.length && !isNum(price)) return null;
    const last = isNum(price) ? price : pts[pts.length - 1];
    let lo = last;
    let hi = last;
    for (const p of pts) { if (p < lo) lo = p; if (p > hi) hi = p; }
    let open = pts.length ? pts[0] : last;
    if (isNum(chgOverride) && chgOverride > -1) open = last / (1 + chgOverride);
    return statsFrom(open, Math.min(lo, open), Math.max(hi, open), last, since, false);
  }

  /* Velas aproximadas a partir de puntos [t, precio] (CoinGecko market_chart). */
  function candlesFromPoints(points) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [t, a] = points[i];
      const b = points[i + 1][1];
      if (!isNum(a) || !isNum(b)) continue;
      // Si el siguiente punto es del mismo día (el "ahora"), cierra la vela de hoy.
      out.push([t, a, Math.max(a, b), Math.min(a, b), b]);
    }
    return out;
  }

  /* ---------------- Posiciones ---------------- */
  function positionMetrics(pos, price) {
    const qty = pos && isNum(pos.qty) ? pos.qty : 0;
    const invested = pos && isNum(pos.invested) ? pos.invested : 0;
    const avg = qty > EPS ? invested / qty : NaN;
    const value = isNum(price) ? qty * price : NaN;
    const pnl = isNum(value) ? value - invested : NaN;
    const pnlPct = invested > EPS && isNum(pnl) ? pnl / invested : NaN;
    // Cuánto debe moverse el precio para llegar a tu precio promedio (punto de equilibrio)
    const toBreakEven = isNum(avg) && isNum(price) && price > 0 ? avg / price - 1 : NaN;
    return { qty, invested, avg, value, pnl, pnlPct, toBreakEven };
  }

  /* quote(sym) → { price, dayOpen } */
  function totals(state, quote) {
    const out = {
      invested: 0, value: 0, pnl: 0, pnlBase: 0, pnlPct: NaN, cash: isNum(state.cash) ? state.cash : 0,
      dayPnl: 0, dayBase: 0, dayPct: NaN, total: 0, missing: [], count: 0, realized: isNum(state.realized) ? state.realized : 0,
    };
    for (const sym of Object.keys(state.positions || {})) {
      const p = state.positions[sym];
      const q = quote(sym) || {};
      const m = positionMetrics(p, q.price);
      out.count++;
      out.invested += m.invested;
      if (isNum(m.value)) {
        out.value += m.value;
        out.pnl += m.pnl;
        out.pnlBase += m.invested;
        if (isNum(q.dayOpen) && q.dayOpen > 0) {
          out.dayPnl += m.qty * (q.price - q.dayOpen);
          out.dayBase += m.qty * q.dayOpen;
        }
      } else if (m.qty > EPS) {
        out.missing.push(sym);
      }
    }
    out.pnlPct = out.pnlBase > EPS ? out.pnl / out.pnlBase : NaN;
    out.dayPct = out.dayBase > EPS ? out.dayPnl / out.dayBase : NaN;
    out.total = out.value + out.cash;
    out.totalPnl = out.pnl + out.realized;
    return out;
  }

  /* ---------------- Operaciones ----------------
     Mutan el estado recibido (el store guarda una copia para Deshacer) y devuelven el movimiento. */
  function ensureLists(s) {
    s.positions = s.positions || {};
    s.watch = s.watch || [];
    s.history = s.history || [];
    if (!isNum(s.cash)) s.cash = 0;
    if (!isNum(s.realized)) s.realized = 0;
    if (!Array.isArray(s.orders)) s.orders = [];
  }

  function log(s, entry) {
    const e = Object.assign({ id: uid(), ts: Date.now() }, entry);
    s.history.unshift(e);
    if (s.history.length > 2000) s.history.length = 2000;
    return e;
  }

  function buy(s, a) {
    ensureLists(s);
    if (!a || !a.sym) throw new Error('Elige una moneda.');
    if (!(a.usd >= 0) || !(a.qty > 0)) throw new Error('Monto o cantidad no válidos.');
    let p = s.positions[a.sym];
    if (!p) {
      p = s.positions[a.sym] = { qty: 0, invested: 0, created: a.ts || Date.now() };
      s.watch = s.watch.filter((x) => x !== a.sym);
    }
    p.qty += a.qty;
    p.invested += a.usd;
    p.updated = Date.now();
    if (a.fromCash) s.cash -= a.usd;
    return log(s, {
      ts: a.ts || Date.now(), type: 'buy', sym: a.sym, qty: a.qty, usd: a.usd,
      price: a.usd / a.qty, cash: a.fromCash ? -a.usd : 0, note: a.note || '', init: !!a.init, order: a.order || undefined,
    });
  }

  function sell(s, a) {
    ensureLists(s);
    const p = s.positions[a.sym];
    if (!p) throw new Error('No tienes ' + a.sym + ' en tu portafolio.');
    if (!(a.qty > 0)) throw new Error('Cantidad no válida.');
    if (!(a.price >= 0)) throw new Error('Precio no válido.');
    const tol = Math.max(EPS, p.qty * 1e-9);
    if (a.qty > p.qty + tol) throw new Error('No puedes vender más de lo que tienes.');
    const qty = Math.min(a.qty, p.qty);
    const avg = p.qty > EPS ? p.invested / p.qty : 0;
    const cost = avg * qty;
    const proceeds = qty * a.price;
    const pnl = proceeds - cost;
    p.qty -= qty;
    p.invested -= cost;
    p.updated = Date.now();
    let closed = false;
    if (p.qty <= tol) {
      delete s.positions[a.sym];
      if (!s.watch.includes(a.sym)) s.watch.push(a.sym);
      closed = true;
    } else if (p.invested < 0) {
      p.invested = 0;
    }
    s.realized += pnl;
    if (a.toCash) s.cash += proceeds;
    return log(s, {
      ts: a.ts || Date.now(), type: 'sell', sym: a.sym, qty, usd: proceeds, price: a.price,
      cost, pnl, cash: a.toCash ? proceeds : 0, closed, note: a.note || '', order: a.order || undefined,
    });
  }

  function edit(s, a) {
    ensureLists(s);
    const p = s.positions[a.sym];
    if (!p) throw new Error('No tienes ' + a.sym + ' en tu portafolio.');
    if (!(a.qty >= 0) || !(a.invested >= 0)) throw new Error('Cantidad o monto no válidos.');
    const prev = { qty: p.qty, invested: p.invested };
    p.qty = a.qty;
    p.invested = a.invested;
    p.updated = Date.now();
    if (p.qty <= EPS && p.invested <= EPS) {
      delete s.positions[a.sym];
      if (!s.watch.includes(a.sym)) s.watch.push(a.sym);
    }
    return log(s, {
      type: 'adjust', sym: a.sym, qty: a.qty - prev.qty, usd: a.invested - prev.invested,
      from: prev, to: { qty: a.qty, invested: a.invested }, note: a.note || '',
    });
  }

  function remove(s, sym) {
    ensureLists(s);
    const p = s.positions[sym];
    if (!p) return null;
    delete s.positions[sym];
    return log(s, { type: 'remove', sym, qty: -p.qty, usd: -p.invested, from: { qty: p.qty, invested: p.invested } });
  }

  function setCash(s, value, note) {
    ensureLists(s);
    if (!isNum(value)) throw new Error('Monto no válido.');
    const prev = s.cash;
    s.cash = value;
    return log(s, { type: 'cash', usd: value - prev, from: prev, to: value, note: note || '' });
  }

  /* Posiciones que ya tenías: varias compras de una vez (y opcionalmente el disponible USD). */
  function initPositions(s, rows, opt) {
    ensureLists(s);
    const o = opt || {};
    const seen = new Set();
    rows.forEach((r, i) => {
      const n = 'Fila ' + (i + 1) + ': ';
      if (!r.sym) throw new Error(n + 'elige la moneda.');
      if (seen.has(r.sym)) throw new Error(r.sym + ' aparece dos veces. Pon el total en una sola fila.');
      seen.add(r.sym);
      if (!(r.qty > 0)) throw new Error(n + 'escribe cuántas monedas de ' + r.sym + ' tienes.');
      if (!(r.usd >= 0)) throw new Error(n + 'escribe lo invertido (o el precio promedio) de ' + r.sym + '.');
    });
    const out = rows.map((r) => buy(s, { sym: r.sym, usd: r.usd, qty: r.qty, ts: o.ts, note: 'Posición inicial', init: true }));
    if (isNum(o.cash) && o.cash >= 0 && Math.abs(o.cash - s.cash) > 0.004) setCash(s, o.cash, 'Disponible inicial');
    return out;
  }

  /* ---------------- Órdenes de trading (pendientes) ----------------
     Una orden se activa cuando el precio cruza el objetivo en la dirección guardada en `when`:
     'below' → precio ≤ objetivo (compra límite, stop-loss); 'above' → precio ≥ objetivo (venta límite, compra stop). */
  function orderWhen(side, target, price) {
    if (isNum(price) && price > 0 && isNum(target)) return target <= price ? 'below' : 'above';
    return side === 'buy' ? 'below' : 'above';
  }
  function orderHit(o, low, high) {
    return o.when === 'below' ? isNum(low) && low <= o.price : isNum(high) && high >= o.price;
  }
  /* % que debe moverse el precio actual para llegar al objetivo (negativo = debe bajar). */
  function orderDistance(o, price) { return isNum(price) && price > 0 ? o.price / price - 1 : NaN; }

  function checkOrder(s, a) {
    if (!a || !a.sym) throw new Error('Elige una moneda.');
    if (a.side !== 'buy' && a.side !== 'sell') throw new Error('Elige si es compra o venta.');
    if (!(a.price > 0)) throw new Error('Escribe el precio objetivo.');
    if (!(a.qty > 0)) throw new Error(a.side === 'buy' ? 'Escribe los dólares a invertir o las monedas.' : 'Escribe cuántas monedas vas a vender.');
    if (a.side === 'sell') {
      const p = s.positions[a.sym];
      if (!p) throw new Error('No tienes ' + a.sym + ' para vender. Registra primero la posición.');
      if (a.qty > p.qty + Math.max(EPS, p.qty * 1e-9)) throw new Error('Solo tienes ' + p.qty + ' ' + a.sym + '.');
    }
  }

  function addOrder(s, a) {
    ensureLists(s);
    checkOrder(s, a);
    const o = {
      id: uid(), sym: a.sym, side: a.side, price: a.price, qty: a.qty,
      usd: isNum(a.usd) && a.usd >= 0 ? a.usd : a.qty * a.price,
      when: a.when === 'below' || a.when === 'above' ? a.when : orderWhen(a.side, a.price, a.cur),
      cash: !!a.cash, created: a.created || Date.now(), note: a.note || '',
    };
    s.orders.push(o);
    return o;
  }

  function updateOrder(s, id, a) {
    ensureLists(s);
    const o = s.orders.find((x) => x.id === id);
    if (!o) throw new Error('La orden ya no existe.');
    const n = Object.assign({}, o, a);
    checkOrder(s, n);
    // Solo el precio objetivo, el tipo o la moneda definen la dirección: editar cantidad, USD o nota la conserva
    // (y conserva el «¡Llegó!» si ya se activó).
    const moved = !(Math.abs(n.price - o.price) <= Math.max(1e-12, o.price * 1e-9)) || n.side !== o.side || n.sym !== o.sym;
    if (!moved) n.price = o.price;
    if (!(isNum(a.usd) && a.usd >= 0)) n.usd = n.qty * n.price;
    if (a.when === 'below' || a.when === 'above') n.when = a.when;
    else if (!moved) n.when = o.when;
    else if (isNum(a.cur) && a.cur > 0) n.when = orderWhen(n.side, n.price, a.cur);
    else n.when = n.side === o.side ? o.when : orderWhen(n.side, n.price, NaN);
    if (moved || n.when !== o.when) { delete n.hitAt; delete n.hitPrice; n.created = Date.now(); }
    delete n.cur;
    Object.keys(o).forEach((k) => delete o[k]);
    Object.assign(o, n);
    return o;
  }

  function cancelOrder(s, id) {
    ensureLists(s);
    const o = s.orders.find((x) => x.id === id);
    if (!o) return null;
    s.orders = s.orders.filter((x) => x.id !== id);
    return o;
  }

  /* Confirma una orden: se registra como compra o venta al precio objetivo (o el que indiques). */
  function fillOrder(s, id, a) {
    ensureLists(s);
    const o = s.orders.find((x) => x.id === id);
    if (!o) throw new Error('La orden ya no existe.');
    const x = a || {};
    const qty = x.qty > 0 ? x.qty : o.qty;
    const price = x.price > 0 ? x.price : o.price;
    const cash = typeof x.cash === 'boolean' ? x.cash : o.cash;
    const ts = x.ts || Date.now();
    const note = 'Orden ejecutada' + (o.note ? ' · ' + o.note : '');
    let e;
    if (o.side === 'buy') {
      const usd = x.usd >= 0 ? x.usd : (qty === o.qty && price === o.price ? o.usd : qty * price);
      if (cash && usd > s.cash + 0.005) throw new Error('Tu disponible (' + s.cash.toFixed(2) + ' USD) no alcanza para ' + usd.toFixed(2) + ' USD. Edita la orden o desmarca «pagar con disponible».');
      e = buy(s, { sym: o.sym, usd, qty, fromCash: cash, ts, note, order: o.id });
    } else {
      const p = s.positions[o.sym];
      if (!p) throw new Error('Ya no tienes ' + o.sym + ' para vender.');
      const q = qty > p.qty && qty <= p.qty * (1 + 1e-6) + EPS ? p.qty : qty;
      if (q > p.qty + Math.max(EPS, p.qty * 1e-9)) throw new Error('Solo tienes ' + p.qty + ' ' + o.sym + '. Edita la orden.');
      e = sell(s, { sym: o.sym, qty: q, price, toCash: cash, ts, note, order: o.id });
    }
    s.orders = s.orders.filter((y) => y.id !== id);
    return e;
  }

  /* Promedio proyectado: cómo iría quedando el precio promedio de `sym` si se ejecutan sus compras pendientes,
     una tras otra. Solo simula (no toca el estado). Cada compra suma sus monedas y sus USD, igual que al confirmarla.
     Las ventas no cambian el precio promedio (costo promedio), por eso no entran.
     Orden: primero las que ya llegaron a su precio; luego la más cercana al precio actual. Sin precio: las que esperan
     una baja de mayor a menor objetivo y después las que esperan una subida de menor a mayor. */
  function projectBuys(pos, orders, sym, price) {
    const buys = (orders || []).filter((o) => o && o.sym === sym && o.side === 'buy' && o.qty > 0 && isNum(o.usd) && o.usd >= 0);
    if (!buys.length) return null;
    const hasPx = isNum(price) && price > 0;
    const rank = (o) => (o.hitAt ? 0 : 1);
    const dist = (o) => (hasPx ? Math.abs(o.price / price - 1) : o.when === 'above' ? 1e6 + o.price : 1e6 - o.price);
    buys.sort((a, b) => rank(a) - rank(b) || (a.hitAt && b.hitAt ? a.hitAt - b.hitAt : dist(a) - dist(b)));
    let qty = pos && isNum(pos.qty) && pos.qty > 0 ? pos.qty : 0;
    let invested = pos && isNum(pos.invested) && pos.invested > 0 ? pos.invested : 0;
    const start = { qty, invested, avg: qty > EPS ? invested / qty : NaN };
    let usd = 0;
    const steps = buys.map((o) => {
      qty += o.qty;
      invested += o.usd;
      usd += o.usd;
      const avg = qty > EPS ? invested / qty : NaN;
      return { order: o, qty, invested, avg, chg: start.avg > 0 ? avg / start.avg - 1 : NaN };
    });
    const end = steps[steps.length - 1];
    return { sym, start, steps, end, usd, chg: end.chg };
  }

  /* Escenario: valor y G/P de una posición si el precio fuera `target`. */
  function scenario(pos, target) {
    const m = positionMetrics(pos, target);
    return { price: target, value: m.value, pnl: m.pnl, pnlPct: m.pnlPct };
  }

  /* ---------------- Promediar: cuánto comprar al precio de hoy ----------------
     Comprar `usd` al precio `price` deja el promedio en (invertido + usd) ÷ (monedas + usd ÷ price).
     Cada compra acerca el promedio al precio de hoy, pero nunca lo iguala: lo ya comprado sigue pesando.
     Acercarlo una fracción f del camino (de tu promedio al precio de hoy) cuesta valor × f ÷ (1 − f):
     la mitad del camino = lo que hoy valen tus monedas; el 90 % = nueve veces eso; el 100 % = infinito. */
  function holding(pos) {
    const qty = pos && isNum(pos.qty) && pos.qty > 0 ? pos.qty : 0;
    const invested = pos && isNum(pos.invested) && pos.invested > 0 ? pos.invested : 0;
    return { qty, invested, avg: qty > EPS ? invested / qty : NaN };
  }

  function avgAfterBuy(pos, price, usd) {
    const h = holding(pos);
    if (!(price > 0) || !(usd >= 0) || !isNum(usd)) return NaN;
    const q = h.qty + usd / price;
    return q > EPS ? (h.invested + usd) / q : NaN;
  }

  /* US$ a comprar al precio de hoy para que el promedio quede en `target`.
     → { usd, qty } si se puede; si no, { usd: NaN, why }:
       'none'  sin posición, sin precio o sin objetivo;
       'same'  el objetivo ya es tu promedio (no hace falta comprar);
       'away'  el objetivo está al otro lado de tu promedio: comprar al precio de hoy lo mueve hacia el precio, no hacia allá;
       'never' el objetivo es el precio de hoy o va más allá: ningún monto alcanza. */
  function buyForAvg(pos, price, target) {
    const h = holding(pos);
    if (!(h.qty > EPS) || !(price > 0) || !(target > 0)) return { usd: NaN, qty: NaN, why: 'none' };
    const A = h.avg;
    const tol = Math.max(1e-9, A * 1e-9);
    if (Math.abs(target - A) <= tol) return { usd: 0, qty: 0, why: 'same' };
    if ((target - A) * (price - A) < 0) return { usd: NaN, qty: NaN, why: 'away' };
    if ((target - price) * (A - price) <= 0 || Math.abs(target - price) <= Math.max(1e-9, price * 1e-9)) return { usd: NaN, qty: NaN, why: 'never' };
    const usd = (price * (h.invested - h.qty * target)) / (target - price);
    return { usd, qty: usd / price, why: '' };
  }

  /* Tabla de pasos: cuánto comprar para recorrer cada fracción del camino hacia el precio de hoy.
     gap = cuánto debe moverse el precio de hoy para llegar al promedio nuevo (positivo = debe subir). */
  function avgLadder(pos, price, fracs) {
    const h = holding(pos);
    if (!(h.qty > EPS) || !(price > 0)) return null;
    const value = h.qty * price;
    const steps = (fracs || [0.25, 0.5, 0.75, 0.9, 0.99]).filter((f) => f > 0 && f < 1).map((f) => {
      const usd = (value * f) / (1 - f);
      const avg = h.avg - f * (h.avg - price);
      return { f, usd, qty: usd / price, avg, gap: avg / price - 1 };
    });
    return { qty: h.qty, invested: h.invested, avg: h.avg, price, value, gap: h.avg / price - 1, steps };
  }

  return {
    DAY, EPS, PERIODS, isNum, uid, startOfDay, tzParam, periodStats, seriesStats, candlesFromPoints,
    positionMetrics, totals, buy, sell, edit, remove, setCash, scenario, initPositions,
    orderWhen, orderHit, orderDistance, addOrder, updateOrder, cancelOrder, fillOrder, projectBuys,
    avgAfterBuy, buyForAvg, avgLadder,
  };
});
