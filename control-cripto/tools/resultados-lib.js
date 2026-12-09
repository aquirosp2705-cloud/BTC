/* Lógica del buscador automático de resultados (tools/resultados.js), sin red ni archivos, para poder probarla.
   Arma cada resultado (los números que lee js/impact.js) a partir de lo que publican las fuentes oficiales:
   - Series de FRED (Reserva Federal de St. Louis), que republica tal cual los índices de BLS y BEA.
   - El comunicado de la Fed de cada decisión (rango de la tasa y votación) y sus actas.
   - Lo que esperaba el mercado, del calendario público de Forex Factory (si no está, se compara con el dato anterior). */
'use strict';

const DAY = 86400000;
const MIN = 60000;
const isNum = (x) => typeof x === 'number' && isFinite(x);
// Redondeo como en los boletines oficiales: la mitad se aleja del cero (0,25 → 0,3; −0,25 → −0,3).
const rnd = (x, d) => { const k = Math.pow(10, d); return Math.round(x * k + (x >= 0 ? 1e-7 : -1e-7)) / k || 0; };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/* ---------- FRED: CSV sin clave (fredgraph.csv) ---------- */
// "observation_date,CPIAUCSL\n2026-10-01,330.1\n…" → Map('2026-10-01' → 330.1, o null si falta el dato). null si no es un CSV de FRED.
function parseFredCsv(text) {
  const lines = String(text == null ? '' : text).replace(/^﻿/, '').trim().split(/\r?\n/);
  const cell = (x) => x.trim().replace(/^"|"$/g, '');
  const head = (lines[0] || '').split(',').map(cell);
  if (head.length < 2 || !/date/i.test(head[0])) return null;
  const out = new Map();
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(',').map(cell);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c[0])) continue;
    const v = c[1] == null || c[1] === '' || c[1] === '.' ? null : Number(c[1]);
    out.set(c[0], isNum(v) ? v : null);
  }
  return out;
}

// '2026-11' corrido d meses → '2026-12-01' (fecha de la observación mensual en FRED)
function monthDate(ym, d) {
  const [y, m] = String(ym).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + (d || 0), 1)).toISOString().slice(0, 10);
}
// trimestre '2026-3' corrido d trimestres → '2026-07-01'
function quarterDate(q, d) {
  const [y, n] = String(q).split('-').map(Number);
  return monthDate(y + '-' + ((n - 1) * 3 + 1), (d || 0) * 3);
}
const val = (s, d) => (s && isNum(s.get(d)) ? s.get(d) : null);
const chg = (s, a, b) => { const x = val(s, a); const y = val(s, b); return x != null && y != null && y > 0 ? rnd((x / y - 1) * 100, 1) : null; };
const mesDe = (date) => MESES[+date.slice(5, 7) - 1] + ' de ' + date.slice(0, 4);

/* Inflación (IPC, IPP, PCE). s = { head, core, headNsa, coreNsa }: series de FRED. La variación del mes sale de los índices
   ajustados por estacionalidad; la de 12 meses, de los índices sin ajustar (headNsa, coreNsa), como la publica BLS; si
   no se piden (el PCE no las tiene: BEA usa los ajustados), de los ajustados. Una serie pedida que no llegó (null, p. ej.
   porque FRED no respondió) cuenta como no actualizada: nunca se reemplaza por otra. ref: mes del dato ('2026-11').
   → campos del resultado, o null si ese mes todavía no está publicado. partialOk: aceptar aunque falte alguna serie. */
function inflationItem(s, ref, partialOk) {
  const t = monthDate(ref, 0);
  const m1 = monthDate(ref, -1);
  const m2 = monthDate(ref, -2);
  const y0 = monthDate(ref, -12);
  const y1 = monthDate(ref, -13);
  const has = (k) => Object.prototype.hasOwnProperty.call(s, k);
  const used = ['head', 'core', 'headNsa', 'coreNsa'].filter(has).map((k) => s[k]);
  if (val(s.head, t) == null) return null;
  if (!partialOk && !used.every((x) => val(x, t) != null)) return null; // una serie todavía no se actualizó (o no llegó)
  const it = {};
  const pair = (k, a, pk, b) => { if (isNum(a)) { it[k] = a; if (isNum(b)) it[pk] = b; } };
  pair('mom', chg(s.head, t, m1), 'prevMom', chg(s.head, m1, m2));
  pair('coreMom', chg(s.core, t, m1), 'prevCoreMom', chg(s.core, m1, m2));
  const hy = has('headNsa') ? s.headNsa : s.head;
  const cy = has('coreNsa') ? s.coreNsa : s.core;
  pair('yoy', chg(hy, t, y0), 'prevYoy', chg(hy, m1, y1));
  pair('coreYoy', chg(cy, t, y0), 'prevCoreYoy', chg(cy, m1, y1));
  if (!isNum(it.mom) && !isNum(it.coreMom)) return null;
  if (!isNum(it.yoy) && !isNum(it.coreYoy) && val(hy, t) != null && val(hy, y0) == null) {
    it.note = 'Esta vez no hay cifra de 12 meses: no hay dato de ' + mesDe(y0) + '.';
  }
  return it;
}

/* Empleo (NFP). pay: nóminas en miles (PAYEMS); un: desempleo en % (UNRATE). prev: el resultado del informe anterior
   (el del mes ref−1), para contar cuánto se corrigieron los dos meses anteriores. */
function nfpItem(pay, un, ref, prev, partialOk) {
  const t = monthDate(ref, 0);
  const m1 = monthDate(ref, -1);
  const m2 = monthDate(ref, -2);
  const m3 = monthDate(ref, -3);
  const L = (d) => val(pay, d);
  if (L(t) == null || L(m1) == null) return null;
  if (val(un, t) == null && !partialOk) return null;
  const it = { jobs: Math.round(L(t) - L(m1)) };
  if (L(m2) != null) it.prevJobs = Math.round(L(m1) - L(m2));
  if (val(un, t) != null) {
    it.unemp = rnd(val(un, t), 1);
    if (val(un, m1) != null) it.prevUnemp = rnd(val(un, m1), 1);
  }
  // Corrección de los dos meses anteriores (no en enero: ese mes BLS revisa toda la serie y la cuenta no es comparable)
  if (prev && isNum(prev.jobs) && isNum(prev.prevJobs) && isNum(it.prevJobs) && L(m3) != null && !/-01$/.test(ref)) {
    const rev = Math.round((it.prevJobs - prev.jobs) + ((L(m2) - L(m3)) - prev.prevJobs));
    if (Math.abs(rev) >= 1) {
      const meses = MESES[+m2.slice(5, 7) - 1] + ' y ' + MESES[+m1.slice(5, 7) - 1];
      it.note = rev > 0
        ? 'Además, ' + meses + ' se corrigieron al alza: {' + rev + '} mil empleos más entre los dos.'
        : 'Además, ' + meses + ' se corrigieron a la baja: {' + -rev + '} mil empleos menos entre los dos.';
    }
  }
  return it;
}

/* Vacantes (JOLTS). s: en miles (JTSJOL) → millones. */
function joltsItem(s, ref) {
  const t = monthDate(ref, 0);
  const m1 = monthDate(ref, -1);
  if (val(s, t) == null) return null;
  const it = { openings: rnd(val(s, t) / 1000, 2) };
  if (val(s, m1) != null) it.prevOpenings = rnd(val(s, m1) / 1000, 2);
  return it;
}

/* PIB: % anualizado del trimestre (A191RL1Q225SBEA). est: 1, 2 o 3 (estimación). prevEst: lo que dio la estimación
   anterior del mismo trimestre (del resultado ya guardado). FRED no dice de qué estimación es el número, así que en la
   2.ª y la 3.ª se acepta cuando cambió o, si quedó igual, solo con `sure`: hay prueba de que BEA ya la publicó (el PCE
   del mismo boletín ya está en FRED y pasaron unas horas). Si se postergó, el número viejo no se guarda como nuevo. */
const ORD = ['', 'primera', 'segunda', 'tercera'];
const QN = ['', '1.er', '2.º', '3.er', '4.º'];
function gdpItem(s, q, est, prevEst, sure) {
  const v = val(s, quarterDate(q, 0));
  if (v == null) return null;
  const it = { gdp: rnd(v, 1) };
  if (est > 1) {
    if (isNum(prevEst)) {
      if (rnd(prevEst, 1) === it.gdp && !sure) return null;
      it.prevEstGdp = rnd(prevEst, 1);
      it.note = 'Es la ' + ORD[est] + ' estimación del ' + QN[+String(q).split('-')[1]] + ' trimestre: la ' + ORD[est - 1] + ' había dado {' + it.prevEstGdp.toFixed(1) + '} %.';
      return it;
    }
    if (!sure) return null;
  }
  const p = val(s, quarterDate(q, -1));
  if (p != null) it.prevGdp = rnd(p, 1);
  return it;
}

/* ---------- Comunicado de la Fed ---------- */
const FR = { '1/8': 0.125, '1/4': 0.25, '3/8': 0.375, '1/2': 0.5, '5/8': 0.625, '3/4': 0.75, '7/8': 0.875 };
const RATE = '(\\d+-\\d\\/\\d|\\d\\/\\d|\\d+(?:\\.\\d+)?)';
// "4-1/4" → 4.25 · "1/4" → 0.25 · "4" → 4
function rate(s) {
  const x = String(s || '').trim();
  let m = /^(\d+)-(\d\/\d)$/.exec(x);
  if (m) return FR[m[2]] != null ? +m[1] + FR[m[2]] : null;
  m = /^(\d\/\d)$/.exec(x);
  if (m) return FR[m[1]] != null ? FR[m[1]] : null;
  m = /^(\d+(?:\.\d+)?)$/.exec(x);
  return m ? +m[1] : null;
}
function decode(s) {
  return s
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&[lr]squo;/gi, "'").replace(/&[lr]dquo;/gi, '"')
    .replace(/&ndash;|&mdash;|&minus;/gi, '-').replace(/&[a-z]+;/gi, ' ');
}
const VULGAR = { '¼': '1/4', '½': '1/2', '¾': '3/4' };
// Texto plano de un trozo de HTML (sin etiquetas, con guiones y fracciones normales: "4-1/4").
function plain(html) {
  return decode(String(html == null ? '' : html).replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/[    ]/g, ' ')
    .replace(/[‐-―−]/g, '-')
    .replace(/(\d)\s*([¼½¾])/g, (m, d, f) => d + '-' + VULGAR[f])
    .replace(/[¼½¾]/g, (f) => VULGAR[f])
    .replace(/(\d)\s*-\s*(\d\/\d)/g, '$1-$2')
    .replace(/\s+/g, ' ')
    .trim();
}
const paragraphs = (html) => String(html == null ? '' : html).split(/<\/p\s*>|<\/div\s*>|<\/li\s*>|<br\s*\/?>\s*<br\s*\/?>/i).map(plain).filter(Boolean);

// "Jerome H. Powell, Chair; John C. Williams, Vice Chair; …; and Christopher J. Waller" → ['Jerome H. Powell', …]
function names(list) {
  const s = String(list || '').replace(/\.\s*$/, '').trim();
  if (!s) return [];
  const parts = s.includes(';') ? s.split(/\s*;\s*/) : s.split(/\s*,\s*/);
  return parts
    .flatMap((x) => x.split(/\s+and\s+/))
    .map((x) => x.replace(/^and\s+/i, '').replace(/,\s*(?:Vice\s+)?Chair(?:man|woman)?$/i, '').trim())
    .filter((x) => x && !/^(?:Vice\s+)?Chair(?:man|woman)?$/i.test(x));
}
// "to lower the target range … by 1/2 percentage point at this meeting" → { dir: 'lower', amt: 0.5 }
function preference(s) {
  const t = String(s || '').trim().toLowerCase();
  let dir = null;
  if (/^(?:no change|to maintain|to keep|to leave|to hold|that the target range be maintained)/.test(t) || /\bno change\b/.test(t)) dir = 'hold';
  else if (/^to (?:raise|increase|lift)\b/.test(t)) dir = 'raise';
  else if (/^to (?:lower|reduce|cut|decrease)\b/.test(t)) dir = 'lower';
  const m = new RegExp('\\bby\\s+' + RATE + '\\s+(percentage points?|basis points)', 'i').exec(s || '');
  let amt = m ? rate(m[1]) : null;
  if (amt != null && /basis/i.test(m[2])) amt /= 100;
  return { dir, amt };
}
// "Stephen I. Miran, who preferred to lower …, and Jeffrey R. Schmid, who preferred no change …" → grupos { names, dir, amt }
function dissents(s) {
  const txt = String(s || '').replace(/\.\s*$/, '').trim();
  if (!txt) return [];
  const parts = txt.split(/,\s*who preferred\s+/i);
  if (parts.length === 1) return [{ names: names(txt), dir: null, amt: null }];
  const out = [];
  let who = parts[0];
  for (let i = 1; i < parts.length; i++) {
    let pref = parts[i];
    let next = '';
    if (i < parts.length - 1) {
      const re = /[,;]\s*and\s+|;\s*/g;
      let k = -1;
      let len = 0;
      for (let m = re.exec(pref); m; m = re.exec(pref)) { k = m.index; len = m[0].length; }
      if (k >= 0) { next = pref.slice(k + len); pref = pref.slice(0, k); }
    }
    out.push(Object.assign({ names: names(who) }, preference(pref)));
    who = next;
  }
  return out.filter((g) => g.names.length);
}
const ACT = '(?:the |this )?(?:FOMC )?(?:monetary policy )?action (?:was|were)\\s+';
// Hasta el final de la oración (no corta en las iniciales de los nombres: «Lisa D. Cook»)
const sentence = (s) => String(s || '').split(/(?<!\b[A-Z])\.\s+(?=[A-Z])/)[0];
/* Votación. Desde 2026 el comunicado dice «approved … by a 10-2 vote» y aparte quién votó en contra; antes listaba
   también a los que votaron a favor («Voting for the monetary policy action were …»). ps: párrafos del comunicado. */
function votes(ps) {
  const all = ps.join(' ');
  const tally = /approved the following statement for release by an? (\d+)\s*-\s*(\d+) vote/i.exec(all);
  const agRe = new RegExp('Voting against ' + ACT + '(.*)$', 'i');
  const agP = ps.find((p) => agRe.test(p));
  const against = agP ? dissents(sentence(agRe.exec(agP)[1])) : [];
  const nNo = against.reduce((a, g) => a + g.names.length, 0);
  if (tally) {
    const y = +tally[1];
    const n = +tally[2];
    if (y < 1 || y + n > 12) return null;
    return { forN: y, against, vote: y + ' a ' + n };
  }
  const forRe = new RegExp('Voting for ' + ACT + '(.*?)(?:\\.\\s*Voting against|$)', 'i');
  const forP = ps.find((p) => forRe.test(p));
  if (!forP) return null;
  const yes = names(forRe.exec(forP)[1]);
  if (!yes.length || yes.length + nNo > 12) return null;
  return { forN: yes.length, against, vote: yes.length + ' a ' + nNo };
}

/* Comunicado (HTML) → { action: 'raise'|'lower'|'hold', lo, hi, amt, forN, against, vote } o null si no se entiende. */
function parseStatement(html) {
  const ps = paragraphs(html);
  const all = ps.join(' ');
  const re = new RegExp('decided to (raise|increase|lower|reduce|cut|maintain|keep|leave)\\s+the target range for the federal funds rate(?:\\s+unchanged)?(?:\\s+by\\s+' + RATE + '\\s+(percentage points?|basis points))?\\s+(?:to|at)\\s+' + RATE + '\\s+(?:to|-)\\s+' + RATE + '\\s+percent', 'i');
  const m = re.exec(all);
  if (!m) return null;
  const verb = m[1].toLowerCase();
  const action = /raise|increase/.test(verb) ? 'raise' : /lower|reduce|cut/.test(verb) ? 'lower' : 'hold';
  const lo = rate(m[4]);
  const hi = rate(m[5]);
  if (lo == null || hi == null || !(hi > lo) || hi - lo > 0.5 || lo < 0 || hi > 25) return null;
  let amt = m[2] ? rate(m[2]) : null;
  if (amt != null && /basis/i.test(m[3] || '')) amt /= 100;
  const out = { action, lo, hi, amt: action === 'hold' ? 0 : amt, forN: null, against: [], vote: null };
  const v = votes(ps);
  if (v) Object.assign(out, v);
  return out;
}

const nombre = (n) => n.replace(/\s+[A-Z]\.(?=\s)/g, '').replace(/\s+/g, ' ').trim(); // "Lisa D. Cook" → "Lisa Cook"
const lista = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);
const pts = (a) => (isNum(a) && a > 0 ? ' {' + a.toFixed(2) + '} puntos' : '');
const quiso = (g) => (g.dir === 'raise' ? 'subirla' + pts(g.amt) : g.dir === 'lower' ? 'bajarla' + pts(g.amt) : g.dir === 'hold' ? 'mantenerla' : null);

/* ¿La tasa anterior cuadra con lo que hizo la Fed? (si subió, antes era más baja; si bajó, más alta) */
const fitsPrev = (p, prev) => !!(prev && isNum(prev.lo) && isNum(prev.hi) && prev.hi > prev.lo && (p.action === 'raise' ? prev.hi < p.hi : p.action === 'lower' ? prev.hi > p.hi : true));
/* Resultado de la decisión. p: parseStatement(); prev: { lo, hi } de antes (si el comunicado no dice cuánto cambió);
   fcHi: el techo del rango que esperaba el mercado (o null). null si subió o bajó y no se sabe desde dónde: sin la tasa
   anterior la app lo mostraría como «sin cambio», así que se espera a la próxima pasada. */
function fomcItem(p, prev, fcHi) {
  const it = { lo: p.lo, hi: p.hi };
  if (p.action === 'hold') { it.prevLo = p.lo; it.prevHi = p.hi; }
  else if (isNum(p.amt) && p.amt > 0) {
    const k = p.action === 'raise' ? -1 : 1;
    it.prevLo = rnd(p.lo + k * p.amt, 3);
    it.prevHi = rnd(p.hi + k * p.amt, 3);
  } else if (fitsPrev(p, prev)) {
    it.prevLo = prev.lo;
    it.prevHi = prev.hi;
  } else return null;
  if (isNum(fcHi)) it.fcHi = fcHi;
  if (p.vote) it.vote = p.vote;
  const s = [];
  if (isNum(fcHi)) s.push(Math.abs(fcHi - p.hi) < 0.01 ? 'Era lo esperado.' : 'No era lo esperado: el mercado esperaba que el techo del rango quedara en {' + fcHi.toFixed(2) + '} %.');
  const g = (p.against || []).map((x) => { const q = quiso(x); return lista(x.names.map(nombre)) + (q ? ', que ' + (x.names.length > 1 ? 'querían ' : 'quería ') + q : ''); });
  const nNo = (p.against || []).reduce((a, x) => a + x.names.length, 0);
  if (g.length) s.push((nNo > 1 ? 'Votaron en contra ' : 'Votó en contra ') + (g.length > 1 ? g.slice(0, -1).join(', ') + ', y ' + g[g.length - 1] : g[0]) + '.');
  if (s.length) it.note = s.join(' ');
  // Lectura para BTC cuando no alcanza con «subió / bajó / mantuvo»: sorpresa frente a lo esperado, o pausa con votos en contra.
  if (isNum(fcHi) && Math.abs(fcHi - p.hi) >= 0.01) {
    it.bias = p.hi > fcHi ? 'neg' : 'pos';
    it.why = p.hi > fcHi
      ? 'La Fed fue más dura de lo que esperaba el mercado (dejó la tasa más alta), y eso suele pesarle a BTC.'
      : 'La Fed fue más suave de lo que esperaba el mercado (dejó la tasa más baja), y eso suele favorecer a BTC.';
  } else if (p.action === 'hold') {
    let up = 0;
    let down = 0;
    for (const x of p.against || []) { if (x.dir === 'raise') up += x.names.length; if (x.dir === 'lower') down += x.names.length; }
    if (up > down) { it.bias = 'neg'; it.why = 'Pausa con ganas de subir: hubo votos para subir la tasa. Eso anticipa posibles subidas, y suele pesarle a BTC.'; }
    else if (down > up) { it.bias = 'pos'; it.why = 'Pausa con ganas de bajar: hubo votos para bajar la tasa. Eso anticipa posibles bajas, y suele favorecer a BTC.'; }
  }
  return it;
}

/* Actas: la página existe y es la de esa reunión («Minutes of the Federal Open Market Committee October 27-28, 2026»).
   meeting: fecha de la decisión ('2026-10-28'). */
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function minutesItem(html, meeting) {
  const [y, m, d] = String(meeting).split('-').map(Number);
  const t = paragraphs(html).join(' ');
  const k = t.search(/Minutes of the Federal Open Market Committee\s+[A-Z][a-z]+\s+\d/);
  if (k < 0) return null;
  const title = t.slice(k + 45, k + 45 + 60);
  if (!new RegExp('\\b' + MONTHS_EN[m - 1] + '\\b').test(title) || !new RegExp('\\b' + d + '\\b').test(title) || !title.includes(String(y))) return null;
  return { note: 'Ya están publicadas las actas de la reunión del ' + d + ' de ' + MESES[m - 1] + '.' };
}

/* ---------- Lo que esperaba el mercado (calendario de Forex Factory) ---------- */
const FF = {
  cpi: [[/^cpi m\/m$/i, 'fcMom'], [/^core cpi m\/m$/i, 'fcCoreMom'], [/^cpi y\/y$/i, 'fcYoy'], [/^core cpi y\/y$/i, 'fcCoreYoy']],
  ppi: [[/^ppi m\/m$/i, 'fcMom'], [/^core ppi m\/m$/i, 'fcCoreMom'], [/^ppi y\/y$/i, 'fcYoy'], [/^core ppi y\/y$/i, 'fcCoreYoy']],
  pce: [[/^pce price index m\/m$/i, 'fcMom'], [/^core pce price index m\/m$/i, 'fcCoreMom'], [/^pce price index y\/y$/i, 'fcYoy'], [/^core pce price index y\/y$/i, 'fcCoreYoy']],
  nfp: [[/^non-?farm (?:employment change|payrolls)$/i, 'fcJobs'], [/^unemployment rate$/i, 'fcUnemp']],
  jolts: [[/^jolts job openings$/i, 'fcOpenings']],
  gdp: [[/^(?:advance|prelim|preliminary|second|final|third) gdp q\/q$/i, 'fcGdp']],
  fomc: [[/^federal funds rate$/i, 'fcHi']],
};
// "0.3%" → 0.3 · "55K" → 55 · "7.40M" → 7.4 · "" → null
function ffNum(s) {
  const m = /^\s*[<>]?\s*(-?\d+(?:\.\d+)?)\s*[%KMB]?\s*$/i.exec(String(s == null ? '' : s));
  return m ? +m[1] : null;
}
/* JSON del calendario → [{ title, day (fecha de Nueva York), ts, forecast }] de EE. UU., o null si no se entiende. */
function parseFF(json, dayOf) {
  let a = json;
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch (e) { return null; } }
  if (!Array.isArray(a)) return null;
  const out = [];
  for (const x of a) {
    if (!x || x.country !== 'USD' || !x.title || !x.date) continue;
    const ts = Date.parse(x.date);
    if (!isFinite(ts)) continue;
    out.push({ title: String(x.title).trim(), day: dayOf(ts), ts, forecast: ffNum(x.forecast) });
  }
  return out;
}
/* Lo esperado para un evento: { fcMom: 0.3, … } (solo lo que trae el calendario para ese día). */
function forecastsFor(type, day, rows) {
  const out = {};
  for (const [re, k] of FF[type] || []) {
    const r = (rows || []).find((x) => x.day === day && re.test(x.title) && isNum(x.forecast));
    if (r) out[k] = r.forecast;
  }
  return out;
}

/* ¿Salió el día previsto? El calendario de Forex Factory de esta semana dice cuándo salió de verdad un dato (por
   ejemplo, si un cierre del gobierno lo atrasó). day: día previsto (Nueva York). → { on: true } si lo lista ese día;
   { ts, day } si lo lista otro día (ya pasado); null si no lo lista (no se sabe). */
const RELEASE = {
  cpi: /^cpi m\/m$/i, ppi: /^ppi m\/m$/i, pce: /^core pce price index m\/m$/i, nfp: /^non-?farm (?:employment change|payrolls)$/i,
  jolts: /^jolts job openings$/i, gdp: /^(?:advance|prelim|preliminary|second|final|third) gdp q\/q$/i, minutes: /^fomc meeting minutes$/i,
};
function releaseInfo(type, rows, day, now) {
  const re = RELEASE[type];
  const xs = re && rows ? rows.filter((x) => re.test(x.title) && isNum(x.ts)) : [];
  if (xs.some((x) => x.day === day)) return { on: true };
  const r = xs.filter((x) => x.ts <= now).sort((a, b) => b.ts - a.ts)[0];
  return r ? { ts: r.ts, day: r.day } : null;
}
const diaDe = (day) => +day.slice(8, 10) + ' de ' + MESES[+day.slice(5, 7) - 1]; // '2026-12-18' → '18 de diciembre'

/* ---------- Qué falta buscar ---------- */
const SUPPORTED = { fomc: 1, minutes: 1, cpi: 1, ppi: 1, nfp: 1, jolts: 1, pce: 1, gdp: 1 };
const WAIT = { fomc: 1 * MIN, minutes: 1 * MIN }; // los demás: 5 min (lo que tarda FRED en empezar a actualizar)
/* Eventos que ya salieron (hace menos de `days` días) y todavía no tienen resultado. Nunca toca los que ya están. */
function pending(evs, items, now, opt) {
  const back = ((opt && opt.days) || 21) * DAY;
  return evs.filter((e) => SUPPORTED[e.type] && !(items && items[e.key]) && e.ts + (WAIT[e.type] || 5 * MIN) <= now && now - e.ts <= back);
}

/* ---------- Control antes de guardar ---------- */
const LIMITS = { mom: [-5, 5], coreMom: [-5, 5], yoy: [-30, 40], coreYoy: [-30, 40], jobs: [-30000, 30000], unemp: [0, 40], openings: [0, 40], gdp: [-60, 60], lo: [0, 25], hi: [0, 25] };
const baseKey = (k) => { const m = /^(?:prevEst|prev|fc)([A-Z]\w*)$/.exec(k); return m ? m[1].charAt(0).toLowerCase() + m[1].slice(1) : k; };
/* null si el resultado está bien; si no, el motivo. impact: js/impact.js. */
function check(type, item, impact) {
  if (!item || typeof item !== 'object') return 'sin resultado';
  for (const [k, v] of Object.entries(item)) {
    const lim = LIMITS[baseKey(k)];
    if (lim && !(isNum(v) && v >= lim[0] && v <= lim[1])) return 'número fuera de rango: ' + k + ' = ' + v;
  }
  const d = impact.describe(type, item, { nf: (x, n) => x.toFixed(n) });
  if (!d || !d.lines.length) return 'no se puede leer';
  const txt = d.lines.join(' ') + ' ' + (d.why || '');
  if (/NaN|undefined|null|Infinity|[{}]/.test(txt)) return 'texto con errores: ' + txt;
  return null;
}

/* ---------- Archivo ---------- */
const KEY_ORDER = ['lo', 'hi', 'prevLo', 'prevHi', 'fcHi', 'vote', 'gdp', 'fcGdp', 'prevGdp', 'prevEstGdp', 'mom', 'fcMom', 'prevMom', 'coreMom', 'fcCoreMom', 'prevCoreMom', 'yoy', 'fcYoy', 'prevYoy', 'coreYoy', 'fcCoreYoy', 'prevCoreYoy', 'jobs', 'fcJobs', 'prevJobs', 'unemp', 'fcUnemp', 'prevUnemp', 'openings', 'fcOpenings', 'prevOpenings', 'note', 'bias', 'why', 'at', 'late', 'src', 'auto'];
function ordered(it) {
  const out = {};
  for (const k of KEY_ORDER) if (Object.prototype.hasOwnProperty.call(it, k)) out[k] = it[k];
  for (const k of Object.keys(it)) if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = it[k];
  return out;
}
/* El archivo con un resultado por línea, en el orden en que salieron (tsOf(clave) → hora del evento). */
function formatFile(data, tsOf) {
  const items = data.items || {};
  const at = (k) => { const t = tsOf ? tsOf(k) : null; return isNum(t) ? t : Date.parse(String(k).split(':')[1] + 'T23:59:00Z') || 0; };
  const keys = Object.keys(items).sort((a, b) => at(a) - at(b));
  const lines = ['{'];
  for (const k of Object.keys(data)) if (k !== 'items') lines.push('  ' + JSON.stringify(k) + ': ' + JSON.stringify(data[k]) + ',');
  lines.push('  "items": {');
  keys.forEach((k, i) => {
    const it = ordered(items[k]);
    const body = Object.keys(it).map((f) => JSON.stringify(f) + ': ' + JSON.stringify(it[f])).join(', ');
    lines.push('    ' + JSON.stringify(k) + ': {' + body + '}' + (i < keys.length - 1 ? ',' : ''));
  });
  lines.push('  }', '}');
  return lines.join('\n') + '\n';
}

module.exports = {
  MESES, rnd, parseFredCsv, monthDate, quarterDate, inflationItem, nfpItem, joltsItem, gdpItem,
  rate, plain, paragraphs, names, preference, dissents, votes, parseStatement, fitsPrev, fomcItem, minutesItem,
  ffNum, parseFF, forecastsFor, RELEASE, releaseInfo, diaDe, SUPPORTED, pending, check, ordered, formatFile,
};
