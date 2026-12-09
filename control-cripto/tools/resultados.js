#!/usr/bin/env node
/* Carga sola en data/resultados.json los resultados de los eventos del calendario (js/events.js) que ya salieron.
   Lo corre GitHub Actions (.github/workflows/control-cripto-resultados.yml) cada 15 minutos en días hábiles, en el
   horario en que salen los datos de EE. UU. También se puede correr a mano (Node 18 o más nuevo):
     node control-cripto/tools/resultados.js                 → busca lo que falta y lo guarda
     node control-cripto/tools/resultados.js --probar        → solo muestra lo que guardaría
     node control-cripto/tools/resultados.js --probar --recalcular=cpi:2026-11-10,fomc:2026-12-09
                                                             → vuelve a calcular esos y los compara con lo guardado
     node control-cripto/tools/resultados.js --sondear       → muestra qué devuelve cada fuente (para revisar formatos)
   Fuentes oficiales y gratuitas, sin claves:
   - FRED (Reserva Federal de St. Louis): republica tal cual los índices de BLS (IPC, IPP, empleo, desempleo, vacantes)
     y de BEA (PCE, PIB).
   - Reserva Federal: el comunicado de cada decisión de tasas (rango y votación) y las actas.
   - Lo que esperaba el mercado: el calendario público de Forex Factory. Si no responde, se reintenta durante 2 horas;
     después el resultado se guarda comparado con el dato anterior (la app lo dice así).
   Nunca cambia un resultado que ya está (por ejemplo, los escritos a mano): solo agrega los que faltan. Si una fuente
   todavía no publicó o no responde, vuelve a intentar en la próxima pasada (no guarda resultados a medias). Las esperas
   se cuentan desde que salió el dato: la hora que da Forex Factory o, si no se sabe, desde que el buscador lo vio por
   primera vez (lo anota en «visto» de data/resultados.json mientras espera, y lo borra al guardarlo). Así un dato
   que sale días después de lo previsto (p. ej. por un cierre del gobierno) también espera a estar completo. */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./resultados-lib.js');
const events = require('../js/events.js');
const impact = require('../js/impact.js');

const FILE = path.join(__dirname, '..', 'data', 'resultados.json');
const UA = 'Mozilla/5.0 (compatible; resultados-bot/1.0)';
const LOOKBACK_DAYS = 21; // después de esto deja de buscar un resultado que nunca apareció
// Las esperas se cuentan desde que salió el dato (ver since() en run)
const PARTIAL_MS = 6 * 3600000; // pasadas 6 h acepta un resultado aunque falte alguna serie (o FRED no responda una)
const GDP_SURE_MS = 4 * 3600000; // 2.ª y 3.ª estimación del PIB sin cambio: se acepta pasadas 4 h si hay prueba de que BEA publicó
const FF_WAIT_MS = 2 * 3600000; // si Forex Factory no responde, hasta 2 h después del dato se espera antes de guardar sin lo esperado
const DELAY_MS = 36 * 3600000; // un dato que aparece más de 36 h después de su fecha, sin saber cuándo salió, no se mide contra BTC

const SERIES = {
  cpi: { head: 'CPIAUCSL', core: 'CPILFESL', headNsa: 'CPIAUCNS', coreNsa: 'CPILFENS' },
  ppi: { head: 'PPIFIS', core: 'PPIFES', headNsa: 'PPIFID', coreNsa: 'PPICOR' }, // = BLS WPSFD4, WPSFD49104, WPUFD4, WPUFD49104
  pce: { head: 'PCEPI', core: 'PCEPILFE' },
  nfp: { pay: 'PAYEMS', un: 'UNRATE' },
  jolts: { s: 'JTSJOL' },
  gdp: { s: 'A191RL1Q225SBEA' },
  fed: { lo: 'DFEDTARL', hi: 'DFEDTARU' },
};
const fredUrl = (id, from) => 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + encodeURIComponent(id) + (from ? '&cosd=' + from : '');
const ymd = (d) => d.replace(/-/g, '');
const URLS = {
  statement: (d) => 'https://www.federalreserve.gov/newsevents/pressreleases/monetary' + ymd(d) + 'a.htm',
  minutes: (d) => 'https://www.federalreserve.gov/monetarypolicy/fomcminutes' + ymd(d) + '.htm',
  ff: 'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
};
// El boletín oficial de cada dato (BLS guarda cada boletín con su fecha; BEA, la página del indicador).
const BLS = { cpi: 'cpi', ppi: 'ppi', nfp: 'empsit', jolts: 'jolts' };
function srcFor(e, day) {
  const d = day || events.dateIn(e.ts, events.TZ_NY);
  if (BLS[e.type]) return 'https://www.bls.gov/news.release/archives/' + BLS[e.type] + '_' + d.slice(5, 7) + d.slice(8, 10) + d.slice(0, 4) + '.htm';
  if (e.type === 'pce') return 'https://www.bea.gov/data/personal-consumption-expenditures-price-index';
  if (e.type === 'gdp') return 'https://www.bea.gov/data/gdp/gross-domestic-product';
  if (e.type === 'fomc') return URLS.statement(e.ref);
  if (e.type === 'minutes') return URLS.minutes(e.ref);
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* GET con 2 intentos (separados por retryMs) → { status, text, error } (nunca lanza). */
async function getText(fetchFn, url, retryMs) {
  let last = '';
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetchFn(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(25000) });
      if (r.status === 404) return { status: 404, text: '' };
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return { status: r.status, text: await r.text() };
    } catch (err) {
      last = String((err && err.message) || err);
      if (i === 0) await sleep(retryMs == null ? 2000 : retryMs);
    }
  }
  return { status: 0, text: '', error: last };
}

/* Busca lo que falta. o: { now, fetch, dryRun, recompute: [claves], file, log, warn, retryMs }
   → { added: [claves], seen: [claves vistas por primera vez que esperan algo], changed, text, report: [líneas] } */
async function run(opt) {
  const o = opt || {};
  const now = isFinite(o.now) ? o.now : Date.now();
  const fetchFn = o.fetch || globalThis.fetch;
  const log = o.log || ((m) => console.log(m));
  const warn = o.warn || ((m) => console.log('::warning::' + m));
  const file = o.file || FILE;
  const text = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(text);
  data.items = data.items || {};
  const evs = events.all(now);
  const byKey = new Map(evs.map((e) => [e.key, e]));
  const tsOf = (k) => (byKey.has(k) ? byKey.get(k).ts : null);
  const redo = (o.recompute || []).map((k) => byKey.get(k) || (warn('no está en el calendario: ' + k), null)).filter(Boolean);
  const todo = redo.length ? redo : lib.pending(evs, data.items, now, { days: LOOKBACK_DAYS });
  const report = [];
  const added = [];
  const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
  // Cuándo vio el buscador por primera vez cada dato que todavía espera algo para guardarse (clave → hora)
  const visto = data.visto && typeof data.visto === 'object' && !Array.isArray(data.visto) ? Object.assign({}, data.visto) : {};
  const seen = [];

  if (!todo.length) log('Nada pendiente: todos los eventos que ya salieron tienen su resultado.');
  else log('Por buscar: ' + todo.map((e) => e.key).join(', '));

  // Fuentes (cada una se pide una sola vez por pasada)
  const cache = new Map();
  const get = (url) => { if (!cache.has(url)) cache.set(url, getText(fetchFn, url, o.retryMs)); return cache.get(url); };
  const from = new Date(now - 3 * 366 * 86400000).toISOString().slice(0, 10);
  async function fred(id) {
    const r = await get(fredUrl(id, from));
    if (r.status !== 200) { warn('FRED ' + id + ': ' + (r.error || 'HTTP ' + r.status)); return null; }
    const s = lib.parseFredCsv(r.text);
    if (!s) warn('FRED ' + id + ': no es un CSV (' + r.text.slice(0, 80).replace(/\s+/g, ' ') + ')');
    return s;
  }
  let ffRows;
  async function ff() {
    if (ffRows !== undefined) return ffRows;
    const r = await get(URLS.ff);
    ffRows = r.status === 200 ? lib.parseFF(r.text, (ts) => events.dateIn(ts, events.TZ_NY)) : null;
    if (!ffRows) warn('Lo esperado (Forex Factory) no está disponible: ' + (r.error || 'HTTP ' + r.status) + '. Si el dato es reciente se reintenta; si no, se compara con el dato anterior.');
    return ffRows;
  }
  // El resultado anterior del mismo tipo (para el informe de empleo y la estimación anterior del PIB)
  const before = (e, ok) => evs.filter((x) => x.type === e.type && x.ts < e.ts && ok(x)).sort((a, b) => b.ts - a.ts)[0];

  async function build(e) {
    const day = events.dateIn(e.ts, events.TZ_NY);
    const first = redo.length ? NaN : Date.parse(visto[e.key]);
    const firstSeen = isFinite(first) ? first : now; // la primera vez que se vio el dato (si no, es ahora)
    // Desde cuándo se cuentan las esperas: desde que salió el dato. La decisión de la Fed sale a la hora prevista (su
    // comunicado lleva la fecha); los demás, a la hora que da Forex Factory (si lo movieron de día, la nueva) o, si no
    // lo lista o no responde, desde que el buscador lo vio. Así un dato que sale días después también espera.
    async function since() {
      if (redo.length || !lib.RELEASE[e.type]) return e.ts;
      const rel = lib.releaseInfo(e.type, await ff(), day, now);
      return rel ? (rel.on ? e.ts : rel.ts) : firstSeen;
    }
    const waited = async (ms) => redo.length > 0 || now - (await since()) >= ms;
    // Se espera a la próxima pasada con el dato ya a la vista: se anota cuándo se vio por primera vez
    const hold = (why) => {
      if (!redo.length && !isFinite(first)) { visto[e.key] = iso(now); seen.push(e.key); }
      return { why };
    };
    // Lo esperado (Forex Factory). Si no responde, se espera hasta 2 h: un resultado se guarda una sola vez, y sin lo
    // esperado la lectura para BTC compara con el dato anterior (puede salir al revés).
    const WAIT_FF = 'Forex Factory no respondió (lo esperado por el mercado); se reintenta';
    let item = null;
    let why = '';
    if (e.type === 'cpi' || e.type === 'ppi' || e.type === 'pce') {
      const s = {};
      const down = [];
      for (const [k, id] of Object.entries(SERIES[e.type])) { s[k] = await fred(id); if (!s[k]) down.push(id); }
      const full = s.head && !down.length ? lib.inflationItem(s, e.ref, false) : null;
      item = full || (s.head ? lib.inflationItem(s, e.ref, true) : null);
      why = s.head ? 'el dato de ' + e.ref + ' todavía no está en FRED' : 'FRED no respondió (' + down.join(', ') + ')';
      // Falta alguna serie (FRED no la actualizó o no la entregó): no se guarda a medias, salvo pasadas 6 h
      if (item && !full && !(await waited(PARTIAL_MS))) return hold(down.length ? 'FRED no respondió (' + down.join(', ') + ')' : 'FRED todavía no actualizó todas las series de ' + e.ref);
    } else if (e.type === 'nfp') {
      const pay = await fred(SERIES.nfp.pay);
      const un = await fred(SERIES.nfp.un);
      const pe = before(e, (x) => x.ref === lib.monthDate(e.ref, -1).slice(0, 7));
      const prev = pe ? data.items[pe.key] : null;
      const full = pay && un ? lib.nfpItem(pay, un, e.ref, prev, false) : null;
      item = full || (pay ? lib.nfpItem(pay, un, e.ref, prev, true) : null);
      why = pay ? 'el dato de ' + e.ref + ' todavía no está en FRED' : 'FRED no respondió (' + SERIES.nfp.pay + ')';
      // Falta el desempleo: se espera hasta 6 h
      if (item && !full && !(await waited(PARTIAL_MS))) return hold(un ? 'FRED todavía no tiene el desempleo de ' + e.ref : 'FRED no respondió (' + SERIES.nfp.un + ')');
    } else if (e.type === 'jolts') {
      const s = await fred(SERIES.jolts.s);
      item = s ? lib.joltsItem(s, e.ref) : null;
      why = s ? 'el dato de ' + e.ref + ' todavía no está en FRED' : 'FRED no respondió';
    } else if (e.type === 'gdp') {
      const s = await fred(SERIES.gdp.s);
      const pe = e.est > 1 ? before(e, (x) => x.ref === e.ref && x.est === e.est - 1) : null;
      const pi = pe ? data.items[pe.key] : null;
      const prevEst = pi && typeof pi.gdp === 'number' ? pi.gdp : null;
      item = s ? lib.gdpItem(s, e.ref, e.est, prevEst, false) : null;
      why = s ? 'FRED todavía no tiene esta estimación del PIB' : 'FRED no respondió';
      // 2.ª y 3.ª estimación con el mismo número que la anterior (o sin la anterior): puede ser la nueva o que FRED
      // todavía muestre la vieja. Solo se acepta con prueba de que BEA ya publicó, y pasadas 4 h desde que salió.
      if (!item && s && e.est > 1 && lib.gdpItem(s, e.ref, e.est, prevEst, true)) {
        const same = prevEst != null ? 'el PIB está igual que la estimación anterior' : 'no está la estimación anterior para comparar';
        if (!(await gdpOut(e, day))) return { why: same + ' y no hay prueba de que BEA ya publicó la nueva' };
        if (!(await waited(GDP_SURE_MS))) return hold(same + '; se espera unas horas por si FRED todavía no la actualizó');
        item = lib.gdpItem(s, e.ref, e.est, prevEst, true);
      }
    } else if (e.type === 'fomc') {
      const r = await get(URLS.statement(e.ref));
      const p = r.status === 200 ? lib.parseStatement(r.text) : null;
      if (r.status === 200 && !p) warn('No se entendió el comunicado de la Fed: ' + URLS.statement(e.ref));
      why = r.status === 404 ? 'la Fed todavía no publicó el comunicado' : 'no se pudo leer el comunicado' + (r.error ? ' (' + r.error + ')' : '');
      if (p) {
        // La tasa de antes (si el comunicado no dice cuánto cambió): la del resultado anterior o, si no cuadra, FRED
        let prev = null;
        const pe = before(e, () => true);
        const pi = pe ? data.items[pe.key] : null;
        if (lib.fitsPrev(p, pi)) prev = { lo: pi.lo, hi: pi.hi };
        else if (p.action !== 'hold' && !(p.amt > 0)) {
          // El techo y el piso del rango el día antes de la decisión (FRED)
          const lo = await fred(SERIES.fed.lo);
          const hi = await fred(SERIES.fed.hi);
          const at = (s) => { let v = null; if (s) for (const [d, x] of s) if (d < day && x != null) v = x; return v; };
          if (at(lo) != null && at(hi) != null) prev = { lo: at(lo), hi: at(hi) };
        }
        if (!(await ff()) && !(await waited(FF_WAIT_MS))) return hold(WAIT_FF);
        const fc = lib.forecastsFor('fomc', day, await ff());
        item = lib.fomcItem(p, prev, fc.fcHi != null ? fc.fcHi : null);
        if (!item) why = 'no se sabe la tasa de antes (el comunicado no dice cuánto cambió y FRED no respondió)';
      }
    } else if (e.type === 'minutes') {
      const r = await get(URLS.minutes(e.ref));
      item = r.status === 200 ? lib.minutesItem(r.text, e.ref) : null;
      why = r.status === 404 ? 'la Fed todavía no publicó las actas' : 'no se pudieron leer las actas' + (r.error ? ' (' + r.error + ')' : '');
    }
    if (!item) return { why };
    // ¿Salió el día previsto? Si un cierre del gobierno (u otra cosa) lo movió, el calendario de Forex Factory de esta
    // semana dice cuándo salió: la app mide la reacción de BTC desde esa hora (at). Si no se sabe y apareció mucho
    // después, no se mide (late). La decisión de la Fed no: su comunicado tiene la fecha en la dirección.
    let when = day;
    const say = (t) => { item.note = item.note ? item.note + ' ' + t : t; };
    if (lib.RELEASE[e.type] && !redo.length) { // al recalcular eventos viejos (para comparar) no aplica
      if (!(await ff()) && !(await waited(FF_WAIT_MS))) return hold(WAIT_FF);
      const rel = lib.releaseInfo(e.type, await ff(), day, now);
      if (rel && !rel.on) {
        when = rel.day;
        item.at = iso(rel.ts);
        say((rel.ts > e.ts ? 'Salió con retraso: el ' : 'Salió antes de lo previsto: el ') + lib.diaDe(rel.day) + '.');
      } else if (!rel && firstSeen - e.ts > DELAY_MS) {
        item.late = true;
        say('Apareció ' + Math.round((firstSeen - e.ts) / 86400000) + ' días después de la fecha prevista: puede que haya salido con retraso.');
      }
    }
    if (e.type !== 'fomc' && e.type !== 'minutes') {
      const fc = lib.forecastsFor(e.type, when, await ff());
      for (const [k, v] of Object.entries(fc)) {
        const base = k.slice(2, 3).toLowerCase() + k.slice(3);
        if (typeof item[base] === 'number') item[k] = v;
      }
    }
    const src = item.late && BLS[e.type] ? null : srcFor(e, when); // sin la fecha real, el boletín de BLS no se sabe
    if (src) item.src = src;
    item.auto = true;
    return { item: lib.ordered(item) };
  }

  /* ¿BEA ya publicó esta estimación del PIB? (para aceptar un número igual al de la estimación anterior)
     - Si Forex Factory dice que el PIB sale más adelante, no. Si dice que salió otro día (ya pasado), sí.
     - Si no, el PCE sale en el mismo boletín: su mes ya tiene que estar en FRED. Pero si Forex Factory lista ese día
       el PCE y no el PIB, al PIB lo movieron: no. */
  async function gdpOut(e, day) {
    const rows = await ff();
    const g = rows ? rows.filter((x) => lib.RELEASE.gdp.test(x.title)) : [];
    if (g.some((x) => x.ts > now)) return false;
    const rel = lib.releaseInfo('gdp', rows, day, now);
    if (rel && !rel.on) return true;
    if (rows && !g.length && rows.some((x) => lib.RELEASE.pce.test(x.title) && x.day === day)) return false;
    const same = evs.find((x) => x.type === 'pce' && events.dateIn(x.ts, events.TZ_NY) === day);
    const pce = same ? await fred(SERIES.pce.head) : null;
    return !!(pce && pce.get(lib.monthDate(same.ref, 0)) != null);
  }

  for (const e of todo) {
    let r;
    try { r = await build(e); } catch (err) { warn(e.key + ': ' + ((err && err.stack) || err)); continue; }
    if (!r.item) { log('· ' + e.key + ': todavía no — ' + r.why); continue; }
    const bad = lib.check(e.type, r.item, impact);
    if (bad) { warn(e.key + ': no se guarda (' + bad + '): ' + JSON.stringify(r.item)); continue; }
    const d = impact.describe(e.type, r.item, {});
    const line = e.key + ' → ' + d.lines.join(' ') + ' [' + (d.label || 'sin lectura') + ']';
    report.push(line);
    if (redo.length) {
      log('✓ ' + line);
      log('  calculado: ' + JSON.stringify(r.item));
      log('  guardado:  ' + JSON.stringify(data.items[e.key] || null));
      continue;
    }
    log('✓ ' + line);
    data.items[e.key] = r.item;
    added.push(e.key);
  }
  if (added.length) data.updated = iso(now);
  // «visto» guarda solo lo que todavía espera: lo ya guardado (o que dejó de buscarse) se borra
  if (!redo.length) {
    const open = new Set(todo.map((e) => e.key));
    for (const k of Object.keys(visto)) if (data.items[k] || !open.has(k)) delete visto[k];
    if (Object.keys(visto).length) data.visto = visto;
    else delete data.visto;
  }
  const out = lib.formatFile(data, tsOf);
  const changed = out !== text;
  if (changed && !o.dryRun && !redo.length) fs.writeFileSync(file, out);
  if (changed && (o.dryRun || redo.length)) log('(no se guardó: modo de prueba)');
  return { added, seen, changed: changed && !o.dryRun && !redo.length, text: out, report };
}

/* Muestra qué devuelve cada fuente, para revisar formatos desde GitHub (desde la nube de Claude no se puede). */
async function probe(fetchFn) {
  const f = fetchFn || globalThis.fetch;
  const pct = (a, b) => (a != null && b != null ? ((a / b - 1) * 100).toFixed(3) : '–');
  // Inflación al productor: qué serie de «subyacente» coincide con el boletín (m/m oct y sep 2026; 12 meses oct y sep)
  const ppi = ['PPIFIS', 'PPIFID', 'WPSFD49116', 'WPUFD49116', 'PPICOR', 'PPIFES', 'PPICORE', 'PPIFGS', 'WPSFD4131', 'WPUFD4131', 'PPIDES', 'PPIFDS'];
  for (const id of ppi) {
    const r = await getText(f, fredUrl(id, '2025-06-01'));
    const s = r.status === 200 ? lib.parseFredCsv(r.text) : null;
    if (!s) { console.log('FRED ' + id + ' → ' + (r.status || r.error)); continue; }
    const v = (d) => s.get(d);
    console.log('FRED ' + id + ': m/m oct ' + pct(v('2026-10-01'), v('2026-09-01')) + ' · sep ' + pct(v('2026-09-01'), v('2026-08-01')) + ' · 12m oct ' + pct(v('2026-10-01'), v('2025-10-01')) + ' · sep ' + pct(v('2026-09-01'), v('2025-09-01')));
  }
  // BLS API v1 (sin clave)
  try {
    const ids = ['WPSFD4', 'WPUFD4', 'WPSFD49104', 'WPUFD49104', 'WPSFD49116', 'WPUFD49116'];
    const r = await f('https://api.bls.gov/publicAPI/v1/timeseries/data/', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, body: JSON.stringify({ seriesid: ids, startyear: '2025', endyear: '2026' }), signal: AbortSignal.timeout(25000) });
    const t = await r.text();
    console.log('BLS API v1 → ' + r.status + ' ' + t.slice(0, 160).replace(/\s+/g, ' '));
    let j = null;
    try { j = JSON.parse(t); } catch (e) { /* no es JSON */ }
    for (const se of (j && j.Results && j.Results.series) || []) {
      const m = new Map(se.data.map((x) => [x.year + '-' + x.period.slice(1) + '-01', +x.value]));
      const v = (d) => (m.has(d) ? m.get(d) : null);
      console.log('BLS ' + se.seriesID + ': ' + se.data.slice(0, 3).map((x) => x.year + x.period + '=' + x.value).join(' ') + ' | m/m oct ' + pct(v('2026-10-01'), v('2026-09-01')) + ' · sep ' + pct(v('2026-09-01'), v('2026-08-01')) + ' · 12m oct ' + pct(v('2026-10-01'), v('2025-10-01')) + ' · sep ' + pct(v('2026-09-01'), v('2025-09-01')));
    }
  } catch (e) { console.log('BLS API v1 → ' + e.message); }
  // Comunicados de 2026: cómo viene la votación
  for (const d of ['2026-12-09', '2026-10-28']) {
    const r = await getText(f, URLS.statement(d));
    console.log('\n=== statement ' + d + ' → ' + (r.status || r.error));
    if (r.status !== 200) continue;
    lib.paragraphs(r.text).forEach((p, i) => { if (/vot|Powell|Chair/i.test(p)) console.log('  ¶' + i + ' [' + p.length + '] ' + p.slice(0, 900)); });
    const k = r.text.indexOf('Powell');
    if (k >= 0) console.log('  HTML: ' + r.text.slice(Math.max(0, k - 700), k + 900).replace(/\s+/g, ' '));
    console.log('  → ' + JSON.stringify(lib.parseStatement(r.text)));
  }
  // Actas: el título de la página
  const mn = await getText(f, URLS.minutes('2026-10-28'));
  console.log('\n=== minutes 2026-10-28 → ' + (mn.status || mn.error));
  if (mn.status === 200) lib.paragraphs(mn.text).forEach((p, i) => { if (/Minutes of the Federal Open Market Committee/i.test(p)) console.log('  ¶' + i + ' ' + p.slice(0, 400)); });
  const nf = await getText(f, URLS.minutes('2026-12-09'));
  console.log('=== minutes 2026-12-09 (todavía no publicadas) → ' + (nf.status || nf.error) + ' ' + String(nf.text).slice(0, 120).replace(/\s+/g, ' '));
}

function args(argv) {
  const a = { dryRun: false, probe: false, recompute: [] };
  for (const x of argv) {
    if (x === '--probar' || x === '--dry-run') a.dryRun = true;
    else if (x === '--sondear' || x === '--probe') a.probe = true;
    else if (x.startsWith('--recalcular=')) a.recompute = x.slice(13).split(',').map((k) => k.trim()).filter((k) => /^[a-z]+:\d{4}-\d{2}-\d{2}$/.test(k));
    else if (x.startsWith('--modo=')) { const m = x.slice(7); if (m === 'probar') a.dryRun = true; if (m === 'sondear') a.probe = true; }
    else if (x.startsWith('--ahora=')) a.now = Date.parse(x.slice(8));
  }
  return a;
}

async function main() {
  const a = args(process.argv.slice(2));
  if (a.probe) { await probe(); return; }
  const r = await run({ now: a.now, dryRun: a.dryRun, recompute: a.recompute });
  const gh = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, k + '=' + v + '\n'); };
  gh('cambio', r.changed ? 'si' : 'no');
  gh('mensaje', r.added.length ? 'Control Cripto: resultado automático de ' + r.added.join(', ')
    : r.seen.length ? 'Control Cripto: ya salió ' + r.seen.join(', ') + '; se guarda cuando estén todas las fuentes'
      : 'Control Cripto: ordenar data/resultados.json');
  if (process.env.GITHUB_STEP_SUMMARY && r.report.length) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, r.report.map((l) => '- ' + l).join('\n') + '\n');
}

if (require.main === module) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
module.exports = { run, probe, srcFor, SERIES, URLS };
