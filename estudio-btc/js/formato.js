/* Formato de montos, precios, porcentajes, fechas y duraciones en español. Sin dependencias.
   Funciona en el navegador (window.EB.fmt) y en Node (module.exports) para las pruebas.
   Las fechas de las velas son días en hora UTC (como las publican los exchanges): se muestran en UTC. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.EB = root.EB || {}).fmt = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MINUS = '−';
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  let style = 'en'; // 'en' → 1,234.56 · 'es' → 1.234,56
  let locale = 'en-US';
  const cache = new Map();

  function setStyle(s) {
    style = s === 'es' ? 'es' : 'en';
    locale = style === 'es' ? 'de-DE' : 'en-US';
    cache.clear();
  }
  const getStyle = () => style;

  function nf(min, max) {
    const k = min + '|' + max;
    let f = cache.get(k);
    if (!f) { f = new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max }); cache.set(k, f); }
    return f;
  }
  const sign = (x, plus) => (x < 0 ? MINUS : plus && x > 0 ? '+' : '');

  /* Número con d decimales (sin «−0»). */
  function num(x, d, plus) {
    if (!isNum(x)) return '—';
    const k = Math.pow(10, d || 0);
    const r = Math.round(x * k) / k || 0;
    return sign(r, plus) + nf(d || 0, d || 0).format(Math.abs(r));
  }

  /* Decimales de un precio según su tamaño: $126,200 · $31.91 · $0.0495 */
  function priceDecimals(p) {
    const a = Math.abs(p);
    if (!isNum(a) || a === 0) return 2;
    if (a >= 1000) return 0;
    if (a >= 1) return 2;
    return Math.min(8, Math.max(3, Math.ceil(-Math.log10(a)) + 2));
  }
  function price(p) {
    if (!isNum(p)) return '—';
    const d = priceDecimals(p);
    return sign(p) + '$' + nf(d, d).format(Math.abs(p));
  }

  /* Monto en dólares: $1,234.56 (sin centavos desde $100,000). opts.sign: + en positivos. */
  function usd(x, opts) {
    if (!isNum(x)) return '—';
    const o = opts || {};
    const a = Math.abs(x);
    const d = o.dec != null ? o.dec : a >= 100000 ? 0 : 2;
    const k = Math.pow(10, d);
    const r = Math.round(x * k) / k || 0;
    return sign(r, o.sign) + '$' + nf(d, d).format(Math.abs(r));
  }

  /* Montos grandes en palabras: $1.25 millones · $3,400 millones · $2.1 billones (español: billón = millón de millones). */
  function usdLargo(x) {
    if (!isNum(x)) return '—';
    const a = Math.abs(x);
    if (a >= 1e12) return sign(x) + '$' + nf(0, 1).format(a / 1e12) + (a >= 1.95e12 ? ' billones' : ' billón');
    if (a >= 1e9) return sign(x) + '$' + nf(0, 1).format(a / 1e9) + ' mil millones';
    if (a >= 1e6) return sign(x) + '$' + nf(0, 1).format(a / 1e6) + (a >= 1.95e6 ? ' millones' : ' millón');
    return usd(x);
  }

  /* Para ejes: $0.05 · $1 · $10K · $1.2M */
  function usdEje(x) {
    if (!isNum(x)) return '';
    const a = Math.abs(x);
    if (a >= 1e9) return sign(x) + '$' + nf(0, 1).format(a / 1e9) + 'B';
    if (a >= 1e6) return sign(x) + '$' + nf(0, 1).format(a / 1e6) + 'M';
    if (a >= 1e4) return sign(x) + '$' + nf(0, 1).format(a / 1e3) + 'K';
    if (a >= 1) return sign(x) + '$' + nf(0, a >= 100 ? 0 : 2).format(a);
    return price(x);
  }

  /* Porcentaje a partir de una fracción (0.125 → 12.5%). d: decimales (por defecto, según tamaño). */
  function pct(f, d, plus) {
    if (!isNum(f)) return '—';
    const x = f * 100;
    const a = Math.abs(x);
    const dd = d != null ? d : a >= 1000 ? 0 : a >= 10 ? 1 : a >= 1 ? 1 : 2;
    return num(x, dd, plus) + (style === 'es' ? ' %' : '%');
  }
  const pctS = (f, d) => pct(f, d, true); // con signo: +12.5%

  /* Veces: 3.4 veces · 120 veces */
  function veces(m) {
    if (!isNum(m)) return '—';
    return num(m, m >= 100 ? 0 : m >= 10 ? 1 : 2) + (Math.abs(m - 1) < 1e-9 ? ' vez' : ' veces');
  }
  /* Números dentro de un texto fijo, escritos {12.5}, {1500} o {4.25%}: salen con el estilo elegido (12.5 / 12,5). */
  function enTexto(s) {
    return String(s == null ? '' : s).replace(/\{(-?\d+(?:\.(\d+))?)(%?)\}/g, (m, n, dec, p) => {
      const d = dec ? dec.length : 0;
      return p ? pct(+n / 100, d) : num(+n, d);
    });
  }
  /* Multiplicador corto para cifras enormes: ×12.5 · ×1,234 · ×963 mil · ×2.5 millones */
  function vecesCorto(m) {
    if (!isNum(m)) return '—';
    if (m >= 999500) {
      const v = Math.round(m / (m >= 1e7 ? 1e6 : 1e5)) / (m >= 1e7 ? 1 : 10);
      return '×' + num(v, m >= 1e7 || v % 1 === 0 ? 0 : 1) + (v === 1 ? ' millón' : ' millones');
    }
    if (m >= 1e4) return '×' + num(m / 1e3, 0) + ' mil';
    return '×' + num(m, m >= 100 ? 0 : 1);
  }

  /* Cantidad de BTC: hasta 8 decimales, sin ceros sobrantes. */
  function btc(x) {
    if (!isNum(x)) return '—';
    const d = x >= 100 ? 2 : x >= 1 ? 4 : 8;
    return nf(0, d).format(x) + ' BTC';
  }

  /* ---------- Fechas (días UTC) ---------- */
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const partes = (t) => { const d = new Date(t); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const dia = (s) => Date.parse(String(s).slice(0, 10) + 'T00:00:00Z');

  /* modo: 'corta' 17 jul 2010 · 'larga' 17 de julio de 2010 · 'mes' jul 2010 · 'mesLarga' julio de 2010 · 'anio' 2010
     · 'diaMes' 17 jul · 'hora' 17 jul 2010, 14:00 UTC · 'semana' semana del 12 jul 2010 · 'trimestre' 3.er trim. 2010 */
  function fecha(t, modo) {
    if (!isNum(t)) return '—';
    const p = partes(t);
    switch (modo) {
      case 'larga': return p.d + ' de ' + MESES[p.m] + ' de ' + p.y;
      case 'mes': return MES3[p.m] + ' ' + p.y;
      case 'mesLarga': return MESES[p.m] + ' de ' + p.y;
      case 'anio': return String(p.y);
      case 'diaMes': return p.d + ' ' + MES3[p.m];
      case 'hora': return p.d + ' ' + MES3[p.m] + ' ' + p.y + ', ' + String(p.h).padStart(2, '0') + ':' + String(p.mi).padStart(2, '0') + ' UTC';
      case 'semana': return 'semana del ' + p.d + ' ' + MES3[p.m] + ' ' + p.y;
      case 'trimestre': return ['1.er', '2.º', '3.er', '4.º'][Math.floor(p.m / 3)] + ' trim. ' + p.y;
      case 'diaSemana': return DIAS[p.w] + ' ' + p.d + ' de ' + MESES[p.m] + ' de ' + p.y;
      default: return p.d + ' ' + MES3[p.m] + ' ' + p.y;
    }
  }

  /* Duración en días → «1 día», «23 días», «3 meses», «1 año y 4 meses», «16 años» */
  function duracion(dias) {
    if (!isNum(dias)) return '—';
    const n = Math.round(dias);
    if (n < 1) return 'menos de un día';
    if (n === 1) return '1 día';
    if (n < 60) return n + ' días';
    const meses = Math.round(n / 30.4375);
    if (meses < 24 && n < 700) return meses + ' meses';
    const y = Math.floor(n / 365.25);
    const m = Math.round((n - y * 365.25) / 30.4375);
    if (m === 0 || m === 12) return (m === 12 ? y + 1 : y) + ' años';
    return y + (y === 1 ? ' año' : ' años') + ' y ' + m + (m === 1 ? ' mes' : ' meses');
  }

  /* ---------- Lectura de montos escritos por la persona ---------- */
  // Acepta 1000 · 1,000.50 · 1.000,50 · $2,500 · 1k · 2.5k · 1m y operaciones simples: 300+200 · 1500/3 · 2x400 · 1000-10%
  function leerNumeroSimple(s) {
    let t = String(s).trim().toLowerCase().replace(/[\s$]/g, '');
    let mult = 1;
    if (/k$/.test(t)) { mult = 1e3; t = t.slice(0, -1); } else if (/m$/.test(t)) { mult = 1e6; t = t.slice(0, -1); }
    if (!/^\d[\d.,]*$|^[.,]\d+$/.test(t)) return NaN;
    const i = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
    let norm = t;
    if (i !== -1) {
      const antes = t.slice(0, i);
      const despues = t.slice(i + 1);
      const otro = t[i] === ',' ? '.' : ',';
      const esMiles = despues.length === 3 && !antes.includes(otro) && antes !== '' && antes[0] !== '0';
      norm = esMiles ? t.replace(/[.,]/g, '') : antes.replace(/[.,]/g, '') + '.' + despues;
    }
    const v = Number(norm);
    return isNum(v) ? v * mult : NaN;
  }
  function leerMonto(s) {
    const txt = String(s == null ? '' : s).replace(/[×xX*]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').trim();
    if (!txt) return NaN;
    // Tokens: número (con % opcional) y operadores
    const toks = txt.match(/[\d.,]+\s*[kKmM]?\s*%?|[+\-*/]/g);
    if (!toks || toks.join('').replace(/\s/g, '') !== txt.replace(/[\s$]/g, '')) return leerNumeroSimple(txt);
    // Evalúa con precedencia: primero * y /, luego + y −; «a − 10%» = a − 10 % de a
    const vals = [];
    const ops = [];
    let esperaNum = true;
    for (const tk of toks) {
      if (esperaNum) {
        const porc = /%$/.test(tk);
        const v = leerNumeroSimple(tk.replace('%', ''));
        if (!isNum(v)) return NaN;
        vals.push({ v, porc });
        esperaNum = false;
      } else {
        if (!/^[+\-*/]$/.test(tk)) return NaN;
        ops.push(tk);
        esperaNum = true;
      }
    }
    if (esperaNum) return NaN;
    // Pasada de * y /
    const v2 = [vals[0].porc ? vals[0].v / 100 : vals[0].v];
    const o2 = [];
    for (let i = 0; i < ops.length; i++) {
      const b = vals[i + 1];
      if (ops[i] === '*' || ops[i] === '/') {
        const bv = b.porc ? b.v / 100 : b.v;
        const a = v2.pop();
        v2.push(ops[i] === '*' ? a * bv : a / bv);
      } else { o2.push(ops[i]); v2.push(b.porc ? { porc: b.v / 100 } : b.v); }
    }
    let acc = v2[0];
    for (let i = 0; i < o2.length; i++) {
      const b = v2[i + 1];
      const bv = typeof b === 'object' ? acc * b.porc : b;
      acc = o2[i] === '+' ? acc + bv : acc - bv;
    }
    return isNum(acc) ? acc : NaN;
  }

  return { MINUS, MESES, MES3, setStyle, getStyle, num, price, priceDecimals, usd, usdLargo, usdEje, pct, pctS, veces, vecesCorto, enTexto, btc, fecha, duracion, iso, dia, leerMonto };
});
