/* Copia de estudio-btc/js/lineas.js, para la pestaña «Velas».
   Marcas que la persona pone en el gráfico: soporte (piso), resistencia (techo) y regla (mide entre dos puntos).
   Lógica pura: funciona en el navegador (window.EB.lineas) y en Node (module.exports) para las pruebas.
   Una marca: { id, tipo: 'soporte'|'resistencia', p } o { id, tipo: 'regla', a: { t, p }, b: { t, p } }. */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.EB = root.EB || {}).lineas = mod;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DIA = 86400000;
  const MAX = 20;
  const precioOk = (p) => typeof p === 'number' && isFinite(p) && p > 0;
  const puntoOk = (q) => !!q && typeof q.t === 'number' && isFinite(q.t) && precioOk(q.p);

  /* Deja solo las marcas sanas (por si lo guardado se dañó) y les pone un número propio. */
  function limpiar(lista) {
    if (!Array.isArray(lista)) return [];
    const ok = lista.filter((l) => l && (l.tipo === 'regla' ? puntoOk(l.a) && puntoOk(l.b) : (l.tipo === 'soporte' || l.tipo === 'resistencia') && precioOk(l.p)));
    return ok.slice(0, MAX).map((l, i) => Object.assign({}, l, { id: i + 1 }));
  }
  /* Entre dos puntos, siempre del más antiguo al más nuevo. */
  function medir(a, b) {
    const [d, h] = a.t <= b.t ? [a, b] : [b, a];
    return { desde: d, hasta: h, cambio: h.p / d.p - 1, dif: h.p - d.p, dias: Math.round((h.t - d.t) / DIA) };
  }
  /* roto: el precio ya pasó al otro lado. dist: sin romper, cuánto falta para llegar a la línea (sobre el precio de
     hoy); rota, cuánto se alejó el precio de la línea (sobre la línea). */
  function estado(l, precio) {
    const roto = l.tipo === 'soporte' ? precio < l.p : precio > l.p;
    return { roto, dist: roto ? Math.abs(precio / l.p - 1) : Math.abs(l.p / precio - 1) };
  }
  return { MAX, limpiar, medir, estado };
});
