/* Resultados de los eventos que ya salieron y cómo reaccionó BTC. Lógica pura, sin dependencias.
   Funciona en el navegador (window.CC.impact) y en Node (module.exports) para las pruebas.
   - reaction(): cuánto se movió BTC desde que salió el dato (a los 15 min, 1 h y 24 h), con velas de 5 min de Binance.
   - describe(): qué salió, en palabras sencillas, y qué suele significar para BTC, a partir de los números del dato
     (los de data/resultados.json).
   - verdict(): una frase que junta las dos cosas: qué hizo BTC y si fue lo que suele pasar. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.CC = root.CC || {}).impact = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MIN = 60000;
  const STEP = 5 * MIN; // velas de 5 minutos
  const HORIZONS = [
    { id: '15m', ms: 15 * MIN, label: '15 min' },
    { id: '1h', ms: 60 * MIN, label: '1 h' },
    { id: '24h', ms: 24 * 60 * MIN, label: '24 h' },
  ];
  const FULL = HORIZONS[HORIZONS.length - 1].ms;
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const round = (x, d) => { const k = Math.pow(10, d); return Math.round(x * k) / k; };
  const pctOf = (p, base) => (p / base - 1) * 100;

  /* ---------- Reacción de BTC ---------- */
  function candles(raw) {
    const out = [];
    for (const k of raw || []) {
      if (!Array.isArray(k)) continue;
      const c = { t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] };
      if (isNum(c.t) && c.o > 0 && c.h > 0 && c.l > 0 && c.c > 0) out.push(c);
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /* raw: velas de Binance [[apertura, o, h, l, c, …], …]; ts: cuándo salió el dato; now: ahora.
     → { ts, base, at: [{ id, label, ms, price, pct }], live: { ms, price, pct } | null, hi, lo, done } o null sin datos.
     base = precio al salir el dato (apertura de la vela de 5 min de esa hora). at = cambio en % a los 15 min, 1 h y 24 h
     (solo los que ya pasaron). live = cambio hasta ahora mientras no pasan 24 h. hi/lo = lo más arriba y lo más abajo
     que llegó en la primera hora. done = ya están los tres plazos (no hace falta volver a pedirlo). */
  function reaction(raw, ts, now) {
    const cs = candles(raw);
    const i0 = cs.findIndex((c) => c.t <= ts && ts < c.t + STEP);
    if (i0 < 0) return null;
    const base = cs[i0].o;
    const at = [];
    for (const H of HORIZONS) {
      const end = ts + H.ms;
      if (now < end) break;
      // La vela que cierra a esa hora (si faltara, la última que cerró hasta 10 min antes)
      let c = null;
      for (let i = i0; i < cs.length && cs[i].t + STEP <= end; i++) c = cs[i];
      if (!c || c.t + STEP < end - 2 * STEP) at.push({ id: H.id, label: H.label, ms: H.ms, price: null, pct: null });
      else at.push({ id: H.id, label: H.label, ms: H.ms, price: c.c, pct: pctOf(c.c, base) });
    }
    const last = cs[cs.length - 1];
    const live = now < ts + FULL ? { ms: Math.max(0, now - ts), price: last.c, pct: pctOf(last.c, base) } : null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = i0; i < cs.length && cs[i].t < ts + 60 * MIN; i++) {
      if (cs[i].h > hi) hi = cs[i].h;
      if (cs[i].l < lo) lo = cs[i].l;
    }
    const done = at.length === HORIZONS.length && at.every((a) => a.pct != null);
    return { ts, base, at, live, hi: isFinite(hi) ? pctOf(hi, base) : null, lo: isFinite(lo) ? pctOf(lo, base) : null, done };
  }

  /* ---------- Qué salió y qué suele significar para BTC ---------- */
  const BIAS = {
    pos: 'Suele favorecer a BTC',
    neg: 'Suele pesarle a BTC',
    mixed: 'Efecto mixto en BTC',
    neutral: 'Efecto pequeño en BTC',
  };

  // Números en español: 0,4 · 4.000 (o el formato que pase la app en opt.nf(x, decimales)).
  function fmtr(opt) {
    const nf = opt && typeof opt.nf === 'function' ? opt.nf : null;
    const NF = {};
    const num = (x, d) => {
      const v = round(x, d) || 0; // sin «−0»
      if (nf) return nf(v, d);
      const f = NF[d] || (NF[d] = new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
      return f.format(v);
    };
    const abs = (x, d) => num(Math.abs(x), d);
    const pc = (x, d) => (round(x, d) < 0 ? '−' : '') + abs(x, d) + ' %'; // nivel: 2,9 % · −0,1 %
    const sg = (x, d) => { const r = round(x, d); return (r > 0 ? '+' : r < 0 ? '−' : '') + abs(x, d); }; // cambio: +0,25 · −6
    return { num, abs, pc, sg };
  }

  // Compara un dato con lo esperado (si se sabe) o con el dato anterior.
  function vs(a, fc, prev) {
    if (!isNum(a)) return null;
    if (isNum(fc)) return { d: round(a - fc, 3), fc: true };
    if (isNum(prev)) return { d: round(a - prev, 3), fc: false };
    return null;
  }
  const refTxt = (c, prevWord) => (c && c.fc ? 'de lo esperado' : 'que ' + (prevWord || 'el dato anterior'));
  function refs(F, fc, prev, show, prevLabel) {
    const x = [];
    if (isNum(fc)) x.push('esperado ' + show(fc));
    if (isNum(prev)) x.push((prevLabel || 'antes') + ' ' + show(prev));
    return x.length ? ' (' + x.join('; ') + ')' : '';
  }

  function fomc(r, F) {
    if (!isNum(r.lo) || !isNum(r.hi)) return null;
    const rng = (lo, hi) => F.num(lo, 2) + ' %–' + F.num(hi, 2) + ' %';
    const lines = [];
    let bias;
    let why;
    const d = isNum(r.prevHi) ? round(r.hi - r.prevHi, 2) : null;
    if (d > 0) {
      lines.push('La Fed subió la tasa ' + F.num(d, 2) + ' puntos: quedó en ' + rng(r.lo, r.hi) + (isNum(r.prevLo) ? ' (antes ' + rng(r.prevLo, r.prevHi) + ')' : '') + '.');
      bias = 'neg';
      why = 'Tasas más altas encarecen el dinero y suelen pesarle a BTC.';
    } else if (d < 0) {
      lines.push('La Fed bajó la tasa ' + F.abs(d, 2) + ' puntos: quedó en ' + rng(r.lo, r.hi) + (isNum(r.prevLo) ? ' (antes ' + rng(r.prevLo, r.prevHi) + ')' : '') + '.');
      bias = 'pos';
      why = 'Tasas más bajas abaratan el dinero y suelen favorecer a BTC.';
    } else {
      lines.push((d === 0 ? 'La Fed mantuvo la tasa en ' : 'La tasa de la Fed quedó en ') + rng(r.lo, r.hi) + '.');
      bias = 'neutral';
      why = 'Sin cambio de tasa: lo que mueve a BTC es lo que la Fed deja ver de las próximas reuniones.';
    }
    if (r.vote) lines.push('Votación: ' + r.vote + '.');
    return { lines, bias, why };
  }

  function inflation(r, F, what) {
    const lines = [];
    const show = (x) => F.pc(x, 1);
    const m = [];
    if (isNum(r.mom)) m.push('general ' + show(r.mom) + refs(F, r.fcMom, r.prevMom, show));
    if (isNum(r.coreMom)) m.push('subyacente ' + show(r.coreMom) + refs(F, r.fcCoreMom, r.prevCoreMom, show));
    if (m.length) lines.push('En el mes: ' + m.join(' · ') + '.');
    const y = [];
    if (isNum(r.yoy)) y.push('general ' + show(r.yoy) + refs(F, r.fcYoy, r.prevYoy, show));
    if (isNum(r.coreYoy)) y.push('subyacente ' + show(r.coreYoy) + refs(F, r.fcCoreYoy, r.prevCoreYoy, show));
    if (y.length) lines.push('En 12 meses: ' + y.join(' · ') + '.');
    if (!lines.length) return null;
    if (isNum(r.coreMom) || isNum(r.coreYoy)) lines.push('(La subyacente deja fuera alimentos y energía, que suben y bajan mucho.)');
    // Lo que más pesa es la subyacente del mes; se compara con lo esperado si se sabe, si no con el dato anterior.
    const parts = [[vs(r.coreMom, r.fcCoreMom, r.prevCoreMom), 2], [vs(r.mom, r.fcMom, r.prevMom), 1], [vs(r.coreYoy, r.fcCoreYoy, r.prevCoreYoy), 1], [vs(r.yoy, r.fcYoy, r.prevYoy), 1]].filter((p) => p[0]);
    const anyFc = parts.some((p) => p[0].fc);
    const used = anyFc ? parts.filter((p) => p[0].fc) : parts;
    if (!used.length) return { lines, bias: null, why: 'Si la inflación sale más alta de lo esperado suele pesarle a BTC; si sale más baja, suele favorecerle.' };
    let score = 0;
    for (const [c, w] of used) score += Math.sign(c.d) * w;
    const ref = anyFc ? 'de lo esperado' : 'que el dato anterior';
    if (score > 0) return { lines, bias: 'neg', why: what + ' más alta ' + ref + ': le da a la Fed motivos para mantener las tasas altas (o subirlas), y eso suele pesarle a BTC.' };
    if (score < 0) return { lines, bias: 'pos', why: what + ' más baja ' + ref + ': le da a la Fed espacio para bajar las tasas (o dejar de subirlas), y eso suele favorecer a BTC.' };
    return { lines, bias: 'neutral', why: what + (anyFc ? ' en línea con lo esperado' : ' igual que el dato anterior') + ': sin sorpresa, el efecto en BTC suele ser pequeño.' };
  }

  function jobs(r, F) {
    const lines = [];
    const k = (x) => F.sg(x, 0) + ' mil';
    if (isNum(r.jobs)) {
      lines.push((round(r.jobs, 0) >= 0 ? 'Se crearon ' + F.num(r.jobs, 0) + ' mil empleos' : 'Se perdieron ' + F.abs(r.jobs, 0) + ' mil empleos') +
        refs(F, r.fcJobs, r.prevJobs, k, 'mes anterior') + '.');
    }
    if (isNum(r.unemp)) lines.push('Desempleo: ' + F.pc(r.unemp, 1) + refs(F, r.fcUnemp, r.prevUnemp, (x) => F.pc(x, 1)) + '.');
    if (!lines.length) return null;
    const j = vs(r.jobs, r.fcJobs, r.prevJobs);
    const u = vs(r.unemp, r.fcUnemp, r.prevUnemp);
    const sj = j ? (j.d > 25 ? 1 : j.d < -25 ? -1 : 0) : 0; // +1 = empleo más fuerte
    const su = u ? (u.d < -0.05 ? 1 : u.d > 0.05 ? -1 : 0) : 0; // menos desempleo = más fuerte
    if (sj && su && sj !== su) {
      return {
        lines, bias: 'mixed',
        why: 'Señales mezcladas: se crearon ' + (sj < 0 ? 'menos' : 'más') + ' empleos ' + refTxt(j, 'el mes anterior') + ', pero el desempleo quedó ' + (su > 0 ? 'más bajo ' : 'más alto ') + refTxt(u, 'el mes anterior') + '. El efecto en BTC no es claro.',
      };
    }
    const s = sj + su;
    const ref = refTxt(sj ? j : u, 'el mes anterior');
    if (s > 0) return { lines, bias: 'neg', why: 'Empleo más fuerte ' + ref + ': le da a la Fed motivos para mantener las tasas altas (o subirlas), y eso suele pesarle a BTC.' };
    if (s < 0) return { lines, bias: 'pos', why: 'Empleo más débil ' + ref + ': le da a la Fed motivos para bajar las tasas (o dejar de subirlas), y eso suele favorecer a BTC (aunque si asusta con una recesión, BTC también puede caer).' };
    return { lines, bias: j || u ? 'neutral' : null, why: j || u ? 'Empleo sin sorpresas: el efecto en BTC suele ser pequeño.' : 'Mucho empleo suele pesarle a BTC (la Fed no tiene apuro en bajar tasas); poco empleo suele favorecerle.' };
  }

  function openings(r, F) {
    if (!isNum(r.openings)) return null;
    const show = (x) => F.num(x, 2) + ' millones';
    const lines = ['Vacantes de empleo: ' + show(r.openings) + refs(F, r.fcOpenings, r.prevOpenings, show) + '.'];
    const c = vs(r.openings, r.fcOpenings, r.prevOpenings);
    const s = c ? (c.d > 0.1 ? 1 : c.d < -0.1 ? -1 : 0) : 0;
    if (s > 0) return { lines, bias: 'neg', why: 'Más vacantes ' + refTxt(c) + ': el empleo sigue firme y la Fed tiene motivos para mantener las tasas altas; suele pesarle un poco a BTC.' };
    if (s < 0) return { lines, bias: 'pos', why: 'Menos vacantes ' + refTxt(c) + ': el empleo se enfría y la Fed tiene motivos para bajar las tasas; suele favorecer un poco a BTC.' };
    return { lines, bias: c ? 'neutral' : null, why: 'Sin gran sorpresa: el efecto en BTC suele ser pequeño.' };
  }

  function growth(r, F) {
    if (!isNum(r.gdp)) return null;
    const show = (x) => F.pc(x, 1);
    // En la 2.ª y 3.ª estimación se compara con la estimación anterior del mismo trimestre (prevEstGdp)
    const est = isNum(r.prevEstGdp);
    const prev = est ? r.prevEstGdp : r.prevGdp;
    const lines = [(round(r.gdp, 1) >= 0 ? 'La economía creció ' + show(r.gdp) : 'La economía se achicó ' + F.abs(r.gdp, 1) + ' %') + ' anualizado en el trimestre' + refs(F, r.fcGdp, prev, show, est ? 'estimación anterior' : 'trimestre anterior') + '.'];
    const c = vs(r.gdp, r.fcGdp, prev);
    const s = c ? (c.d > 0.3 ? 1 : c.d < -0.3 ? -1 : 0) : 0;
    const ref = refTxt(c, est ? 'la estimación anterior' : 'el trimestre anterior');
    if (s > 0) return { lines, bias: 'mixed', why: 'Creció más ' + ref + ': buena señal para la economía, pero le da a la Fed motivos para mantener las tasas altas. El efecto en BTC suele ser mixto.' };
    if (s < 0) return { lines, bias: 'mixed', why: 'Creció menos ' + ref + ': le da a la Fed motivos para bajar las tasas, pero preocupa por la economía. El efecto en BTC suele ser mixto.' };
    return { lines, bias: c ? 'neutral' : null, why: 'Sin gran sorpresa: el efecto en BTC suele ser pequeño.' };
  }

  const NO_DATA = { minutes: 1, opex: 1 }; // tipos que no traen cifras

  /* type: tipo del evento (fomc, cpi, nfp…); r: sus números (de data/resultados.json) o null; opt.nf(x, decimales) para
     formatear como la app. → { lines: [texto], bias: 'pos'|'neg'|'mixed'|'neutral'|null, label, why, src } o null
     si todavía no hay resultado. r puede traer note (una línea más), bias y why (para corregir la lectura automática);
     en note y why, {4.6} se muestra como número con el formato de la app. */
  function describe(type, r, opt) {
    const F = fmtr(opt);
    let out = null;
    if (type === 'opex') out = { lines: ['Vencieron las opciones de BTC de este vencimiento en Deribit.'], bias: 'neutral', why: 'Cerca del vencimiento el precio puede quedar «pegado» a ciertos niveles; después suele moverse con más libertad.' };
    else if (r && typeof r === 'object') {
      if (type === 'fomc') out = fomc(r, F);
      else if (type === 'cpi') out = inflation(r, F, 'Inflación');
      else if (type === 'ppi') out = inflation(r, F, 'Inflación al productor');
      else if (type === 'pce') out = inflation(r, F, 'Inflación PCE');
      else if (type === 'nfp') out = jobs(r, F);
      else if (type === 'jolts') out = openings(r, F);
      else if (type === 'gdp') out = growth(r, F);
      // Sin lectura escrita (bias), las actas no llevan etiqueta: el tono no se lee solo y no hay por qué suponer «pequeño».
      if (!out && NO_DATA[type] && r.note) out = { lines: [], bias: null, why: 'Las actas no traen datos nuevos: mueven a BTC solo si sorprenden con más ganas de subir o de bajar tasas.' };
    }
    if (!out) return null;
    if (r && typeof r === 'object') {
      // En los textos, {4.6} es un número: se muestra con el formato de la app (4,6 o 4.6)
      const nums = (t) => t.replace(/\{(-?\d+(?:\.(\d+))?)\}/g, (m, n, dec) => (+n < 0 ? '−' : '') + F.abs(+n, dec ? dec.length : 0));
      if (typeof r.note === 'string' && r.note) out.lines.push(nums(r.note));
      if (BIAS[r.bias]) out.bias = r.bias;
      if (typeof r.why === 'string' && r.why) out.why = nums(r.why);
      if (typeof r.src === 'string' && /^https:\/\//.test(r.src)) out.src = r.src;
    }
    out.label = out.bias ? BIAS[out.bias] : '';
    return out;
  }

  /* Frase que junta qué hizo BTC y si fue lo que suele pasar. bias: el de describe() (o null). */
  function verdict(bias, rx, opt) {
    if (!rx) return '';
    const F = fmtr(opt);
    const h1 = (rx.at || []).find((a) => a.id === '1h' && a.pct != null);
    const p = h1 ? h1.pct : rx.live ? rx.live.pct : null;
    if (!isNum(p)) return '';
    const when = h1 ? 'en la primera hora' : 'hasta ahora';
    const a = Math.abs(p);
    if (a < 0.3) return 'BTC casi no se movió ' + when + ' (' + (round(p, 1) > 0 ? '+' : round(p, 1) < 0 ? '−' : '') + F.abs(p, 1) + ' %).';
    let s = 'BTC ' + (p > 0 ? 'subió ' : 'cayó ') + F.abs(p, 1) + ' % ' + when;
    if (bias === 'neg' || bias === 'pos') {
      const usual = (bias === 'neg') === (p < 0);
      s += usual ? ', como suele pasar con un resultado así' : ', al revés de lo que suele pasar: el mercado ya lo esperaba o pesó otra cosa';
    }
    return s + '.';
  }

  return { HORIZONS, BIAS, candles, reaction, describe, verdict };
});
