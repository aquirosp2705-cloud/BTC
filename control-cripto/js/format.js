/* Formato y lectura de números, montos, porcentajes y fechas. Sin dependencias.
   Funciona en el navegador (window.CC.fmt) y en Node (module.exports) para los tests. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.CC = root.CC || {}).fmt = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let style = 'en'; // 'en' → 1,234.56   'es' → 1.234,56
  let locale = 'en-US';
  const cache = new Map();
  const MINUS = '−';

  const isNum = (x) => typeof x === 'number' && isFinite(x);

  function setStyle(s) {
    style = s === 'es' ? 'es' : 'en';
    locale = style === 'es' ? 'de-DE' : 'en-US';
    cache.clear();
  }

  function nf(min, max) {
    const key = min + '|' + max;
    let f = cache.get(key);
    if (!f) {
      f = new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max });
      cache.set(key, f);
    }
    return f;
  }

  /* Decimales adaptados al tamaño del precio: BTC 46,282.16 · AVAX 5.640 · XRP 0.7864 · PEPE 0.000003700 */
  function priceDecimals(p) {
    const a = Math.abs(p);
    if (!isNum(a) || a === 0 || a >= 10) return 2;
    if (a >= 1) return 3;
    return Math.min(12, Math.max(4, Math.ceil(-Math.log10(a)) + 3));
  }

  function signOf(x, forcePlus) {
    if (x < 0) return MINUS;
    return forcePlus && x > 0 ? '+' : '';
  }

  /* Monto en USD con 2 decimales. opts.sign → muestra + en positivos. */
  function usd(x, opts) {
    if (!isNum(x)) return '—';
    const o = opts || {};
    const v = Math.abs(x) < 0.005 ? 0 : x;
    return signOf(v, o.sign) + '$' + nf(2, 2).format(Math.abs(v));
  }

  /* Montos grandes compactos para ejes: $12.5K, $1.2M */
  function usdCompact(x) {
    if (!isNum(x)) return '—';
    const a = Math.abs(x);
    if (a >= 1e9) return signOf(x) + '$' + nf(0, 2).format(a / 1e9) + 'B';
    if (a >= 1e6) return signOf(x) + '$' + nf(0, 2).format(a / 1e6) + 'M';
    if (a >= 1e4) return signOf(x) + '$' + nf(0, 1).format(a / 1e3) + 'K';
    return price(x);
  }

  function price(p) {
    if (!isNum(p)) return '—';
    const d = priceDecimals(p);
    return signOf(p) + '$' + nf(d, d).format(Math.abs(p));
  }

  /* Precio para ejes: menos decimales cuando el rango lo permite */
  function priceAxis(p, step) {
    if (!isNum(p)) return '';
    let d;
    if (isNum(step) && step > 0) d = Math.max(0, Math.min(12, Math.ceil(-Math.log10(step))));
    else d = priceDecimals(p);
    if (Math.abs(p) >= 10000 && d === 0) return usdCompact(p);
    return signOf(p) + '$' + nf(d, d).format(Math.abs(p));
  }

  /* Cantidad de monedas: hasta 8 decimales, sin ceros sobrantes */
  function qty(q) {
    if (!isNum(q)) return '—';
    const a = Math.abs(q);
    const max = a >= 1e5 ? 0 : a >= 1000 ? 2 : a >= 1 ? 6 : 8;
    return signOf(q) + nf(0, max).format(a);
  }

  /* x es una fracción: 0.0123 → +1.23 % */
  function pct(x, opts) {
    if (!isNum(x)) return '—';
    const o = opts || {};
    const v = x * 100;
    const a = Math.abs(v);
    const d = a >= 1000 ? 0 : a >= 100 ? 1 : 2;
    const shown = Number(a.toFixed(d));
    if (shown === 0) return nf(d, d).format(0) + '%';
    return signOf(v, o.sign !== false) + nf(d, d).format(a) + '%';
  }

  /* Dirección para colorear: 'up' | 'down' | 'flat' */
  function dir(x, eps) {
    if (!isNum(x)) return 'flat';
    const e = eps == null ? 1e-9 : eps;
    return x > e ? 'up' : x < -e ? 'down' : 'flat';
  }

  /* Lee números escritos a mano: "1,500" "1.500,25" "0,005" "$ 2 000.5" "1e-6".
     Si el texto es ambiguo usa el estilo elegido por el usuario. */
  function parseNum(input) {
    if (typeof input === 'number') return isFinite(input) ? input : NaN;
    let s = String(input == null ? '' : input).trim();
    if (!s) return NaN;
    s = s.replace(/−/g, '-').replace(/[\s  $'’_]|usd|usdt/gi, '');
    if (!s) return NaN;
    const comma = s.lastIndexOf(',');
    const dot = s.lastIndexOf('.');
    if (comma > -1 && dot > -1) {
      if (comma > dot) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (comma > -1 || dot > -1) {
      const sep = comma > -1 ? ',' : '.';
      const parts = s.split(sep);
      if (parts.length > 2) {
        s = parts.join('');
      } else {
        const intPart = parts[0].replace('-', '');
        const frac = parts[1];
        const localeDecimal = style === 'es' ? ',' : '.';
        const looksThousands = sep !== localeDecimal && frac.length === 3 && /^[1-9]\d{0,2}$/.test(intPart);
        s = looksThousands ? parts.join('') : parts[0] + '.' + frac;
      }
    }
    if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(s)) return NaN;
    const n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  }

  /* Lee un número o una operación: 300+200, 1500/3, (250+250)*2, 1000-10% (resta el 10 %), 2.5x400.
     Cada número respeta el formato elegido (1,234.56 o 1.234,56). Devuelve NaN si no es válido. */
  const OPS_RE = /[+*/()%×÷xX]|.-/;
  function isExpr(input) {
    const s = String(input == null ? '' : input).trim().replace(/−/g, '-').replace(/[\s  $'’_]|usd|usdt/gi, '');
    return OPS_RE.test(s);
  }
  function parse(input) {
    if (typeof input === 'number') return isFinite(input) ? input : NaN;
    let s = String(input == null ? '' : input).trim();
    if (!s) return NaN;
    s = s.replace(/−|–/g, '-').replace(/[×xX]/g, '*').replace(/÷/g, '/').replace(/[\s  $'’_]|usd|usdt/gi, '');
    if (!s) return NaN;
    if (!/[+*/()%]|.-/.test(s)) return parseNum(s);
    if (!/^[\d.,+\-*/()%]+$/.test(s)) return NaN;
    const tk = s.match(/[\d.,]+|[+\-*/()%]/g) || [];
    let i = 0;
    const peek = () => tk[i];
    function primary() {
      const t = tk[i++];
      if (t === '(') { const v = expr(); if (tk[i++] !== ')') throw 0; return v; }
      if (t === '-') return -primary();
      if (t === '+') return primary();
      if (t == null || !/^[\d.,]+$/.test(t)) throw 0;
      const v = parseNum(t);
      if (!isFinite(v)) throw 0;
      return v;
    }
    function factor() {
      const v = primary();
      if (peek() === '%') { i++; return { v: v / 100, pct: true }; }
      return { v, pct: false };
    }
    function term() {
      let f = factor();
      let v = f.v;
      let pct = f.pct;
      while (peek() === '*' || peek() === '/') {
        const op = tk[i++];
        const g = factor();
        v = op === '*' ? v * g.v : v / g.v;
        pct = false;
      }
      return { v, pct };
    }
    function expr() {
      let v = term().v;
      while (peek() === '+' || peek() === '-') {
        const op = tk[i++];
        const t = term();
        const d = t.pct ? v * t.v : t.v; // 1000-10% → 1000 − 100
        v = op === '+' ? v + d : v - d;
      }
      return v;
    }
    try {
      const v = expr();
      if (i !== tk.length) return NaN;
      return isFinite(v) ? v : NaN;
    } catch (e) {
      return NaN;
    }
  }

  /* Número plano para inputs (sin separador de miles), respeta el estilo elegido */
  function plain(x, maxDecimals) {
    if (!isNum(x)) return '';
    const d = maxDecimals == null ? 8 : maxDecimals;
    let s = x.toFixed(d);
    if (s.indexOf('.') > -1) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return style === 'es' ? s.replace('.', ',') : s;
  }

  const DT = {};
  function dtf(key, opts) {
    if (!DT[key]) DT[key] = new Intl.DateTimeFormat('es', opts);
    return DT[key];
  }
  function dateTime(ts) { return isNum(ts) ? dtf('dt', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ts) : '—'; }
  function date(ts) { return isNum(ts) ? dtf('d', { day: 'numeric', month: 'short', year: 'numeric' }).format(ts) : '—'; }
  function dayMonth(ts) { return isNum(ts) ? dtf('dm', { day: 'numeric', month: 'short' }).format(ts) : ''; }
  function monthYear(ts) { return isNum(ts) ? dtf('my', { month: 'short', year: '2-digit' }).format(ts) : ''; }
  function weekday(ts) { return isNum(ts) ? dtf('wd', { weekday: 'short', day: 'numeric' }).format(ts) : ''; }
  function time(ts) { return isNum(ts) ? dtf('t', { hour: '2-digit', minute: '2-digit' }).format(ts) : ''; }
  function timeSec(ts) { return isNum(ts) ? dtf('ts', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(ts) : ''; }

  function ago(ts, now) {
    if (!isNum(ts)) return '';
    const s = Math.max(0, Math.round(((now || Date.now()) - ts) / 1000));
    if (s < 10) return 'ahora';
    if (s < 60) return 'hace ' + s + ' s';
    const m = Math.round(s / 60);
    if (m < 60) return 'hace ' + m + ' min';
    const h = Math.round(m / 60);
    if (h < 48) return 'hace ' + h + ' h';
    return 'hace ' + Math.round(h / 24) + ' días';
  }

  return {
    setStyle, getStyle: () => style, isNum, priceDecimals, usd, usdCompact, price, priceAxis, qty, pct, dir,
    parse, parseNum, isExpr, plain, dateTime, date, dayMonth, monthYear, weekday, time, timeSec, ago, MINUS,
  };
});
