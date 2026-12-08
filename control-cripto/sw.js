/* Service worker de Control Cripto.
   - Permite instalar la app (ícono en el escritorio, la barra de tareas, el Dock o la pantalla de inicio).
   - Siempre pide primero a la red: la app nunca queda desactualizada. Solo si no hay conexión se abre la última
     versión guardada.
   - Solo toca los archivos de la propia app (esta carpeta). Los precios (Binance, CoinGecko), GitHub y las otras
     apps del sitio (Flujo) pasan directo, sin guardarse.
   - Abre la app al tocar un aviso de orden alcanzada. */
'use strict';
const CACHE = 'cc-app-v1';
const SCOPE = self.registration.scope; // p. ej. https://usuario.github.io/BTC/control-cripto/

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('cc-app-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Una sola copia por archivo: index.html, js/app.js?v=5… (las versiones viejas se borran al guardar la nueva).
const keyOf = (req) => {
  const u = new URL(req.url);
  if (req.mode === 'navigate') return SCOPE; // ?a=compra, #… → la misma página
  u.hash = '';
  return u.href;
};
async function store(req, res) {
  try {
    const c = await caches.open(CACHE);
    const key = keyOf(req);
    await c.put(key, res);
    if (req.mode !== 'navigate') {
      const path = new URL(key).pathname;
      for (const old of await c.keys()) if (old.url !== key && new URL(old.url).pathname === path) await c.delete(old);
    }
  } catch (e) { /* sin espacio o no se pudo guardar: no importa */ }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return; // APIs, GitHub, Flujo: directo a la red
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (new URL(req.url).pathname === new URL(SCOPE + 'sw.js').pathname) return;
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic' && !res.redirected) event.waitUntil(store(req, res.clone()));
      return res;
    } catch (err) {
      const c = await caches.open(CACHE);
      const hit = (await c.match(keyOf(req))) || (req.mode === 'navigate' ? await c.match(SCOPE + 'index.html') : null);
      if (hit) return hit;
      throw err;
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) if (w.url.startsWith(SCOPE) && 'focus' in w) return w.focus();
    if (self.clients.openWindow) return self.clients.openWindow(SCOPE);
    return undefined;
  })());
});
