/* Estudio BTC · trabajo sin conexión: siempre intenta la red primero; si no hay red, usa la última copia guardada.
   La página (el HTML) se pide siempre preguntándole a GitHub si cambió: GitHub deja que el navegador la guarde
   10 minutos, y sin esto los cambios publicados no se verían al abrir la app.
   Solo guarda archivos de esta app (Binance y Bitstamp van directo a la red). */
const CACHE = 'eb-app-v6';
const BASE = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'css/estudio.css?v=6', 'js/formato.js?v=6', 'js/eventos.js?v=6', 'js/analisis.js?v=6', 'js/analista.js?v=6',
  'js/rentabilidad.js?v=6', 'js/grafico.js?v=6', 'js/app.js?v=6', 'data/btc-diario.json',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' = copias recién traídas de GitHub, no las que el navegador tenga guardadas
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('eb-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const esPagina = (req, u) => req.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('.html');
// Lo que sale de la copia guardada (sin conexión) va marcado, para que la página sepa que no vino de GitHub
// (el botón «Actualizar» lo usa para avisar que no hay conexión en vez de recargar la copia).
const marcarCopia = (r) => {
  const h = new Headers(r.headers);
  h.set('x-estudio-copia', '1');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
};

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  let pedido = e.request;
  // La página se revalida siempre con GitHub (si no cambió, responde «sin cambios» y se usa la copia del navegador)
  if (esPagina(e.request, u) && e.request.cache === 'default') {
    try { pedido = new Request(e.request, { cache: 'no-cache' }); } catch (err) { /* se pide tal cual */ }
  }
  e.respondWith(
    fetch(pedido)
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
        return r;
      })
      // Sin red: la copia guardada. Solo una página puede caer en index.html; cualquier otro archivo sin copia
      // (los precios, un script) falla como falla la red, en vez de recibir la página y romperse al leerla.
      .catch(() => caches.match(e.request)
        .then((r) => r || caches.match(e.request, { ignoreSearch: true }))
        .then((r) => r || (esPagina(e.request, u) ? caches.match('index.html') : null))
        .then((r) => (r ? marcarCopia(r) : Response.error()))),
  );
});
