/* Estudio BTC · trabajo sin conexión: siempre intenta la red primero; si no hay red, usa la última copia guardada.
   La página (el HTML) se pide siempre preguntándole a GitHub si cambió: GitHub deja que el navegador la guarde
   10 minutos, y sin esto los cambios publicados no se verían al abrir la app.
   Solo guarda archivos de esta app (Binance y Bitstamp van directo a la red). */
const CACHE = 'eb-app-v4';
const BASE = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'css/estudio.css?v=4', 'js/formato.js?v=4', 'js/eventos.js?v=4', 'js/analisis.js?v=4', 'js/analista.js?v=4',
  'js/rentabilidad.js?v=4', 'js/grafico.js?v=4', 'js/app.js?v=4', 'data/btc-diario.json',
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
      .catch(() => caches.match(e.request).then((r) => r || caches.match(e.request, { ignoreSearch: true })).then((r) => r || caches.match('index.html'))),
  );
});
