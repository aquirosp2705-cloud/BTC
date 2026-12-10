/* Estudio BTC · trabajo sin conexión: siempre intenta la red primero; si no hay red, usa la última copia guardada.
   Solo guarda archivos de esta app (Binance y Bitstamp van directo a la red). */
const CACHE = 'eb-app-v2';
const BASE = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'css/estudio.css?v=2', 'js/formato.js?v=2', 'js/eventos.js?v=2', 'js/analisis.js?v=2', 'js/analista.js?v=2',
  'js/rentabilidad.js?v=2', 'js/grafico.js?v=2', 'js/app.js?v=2', 'data/btc-diario.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('eb-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match(e.request, { ignoreSearch: true })).then((r) => r || caches.match('index.html'))),
  );
});
