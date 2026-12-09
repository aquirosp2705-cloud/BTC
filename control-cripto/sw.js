/* Service worker de Control Cripto.
   - Permite instalar la app (ícono en el escritorio, la barra de tareas, el Dock o la pantalla de inicio).
   - Siempre pide primero a la red: la app nunca queda desactualizada. Solo si no hay conexión se abre la última
     versión guardada.
   - Solo toca los archivos de la propia app (esta carpeta). Los precios (Binance, CoinGecko), GitHub y las otras
     apps del sitio (Flujo) pasan directo, sin guardarse.
   - Abre la app al tocar un aviso de orden alcanzada. */
'use strict';
const CACHE = 'cc-app-v3';
const SCOPE = self.registration.scope; // p. ej. https://usuario.github.io/BTC/control-cripto/

// Al instalarse guarda la página y sus archivos (?v=…), así abre sin conexión desde la primera vez.
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const res = await fetch(SCOPE, { cache: 'reload' });
    if (!res.ok || res.redirected) return;
    const html = await res.clone().text();
    await c.put(SCOPE, res);
    const urls = [...html.matchAll(/(?:src|href)="([^"]+\?v=[^"]+)"/g)].map((m) => new URL(m[1], SCOPE).href).filter((u) => u.startsWith(SCOPE));
    await Promise.all(urls.map(async (u) => { const r = await fetch(u, { cache: 'reload' }); if (r.ok) await c.put(u, r); }));
  })().catch(() => { /* sin conexión: se guarda en la próxima visita */ }));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    let upgraded = false;
    for (const k of await caches.keys()) if (k.startsWith('cc-app-') && k !== CACHE) { await caches.delete(k); upgraded = true; }
    await self.clients.claim();
    // Llegó una versión nueva: las ventanas que siguen abiertas con la vieja se recargan solas (una vez).
    if (upgraded) {
      for (const w of await self.clients.matchAll({ type: 'window' })) {
        if (w.url.startsWith(SCOPE) && 'navigate' in w) w.navigate(w.url).catch(() => { /* ventana cerrada */ });
      }
    }
  })());
});

// Una sola copia por archivo: index.html, js/app.js?v=5… (las versiones viejas se borran al guardar la nueva).
const keyOf = (req) => {
  const u = new URL(req.url);
  if (req.mode === 'navigate') return SCOPE; // ?a=compra, #… → la misma página
  u.hash = '';
  return u.href;
};
// Solo se guarda como «la app» su propia página (no otra página HTML de la carpeta, como README).
function isAppPage(req, res) {
  const p = new URL(req.url).pathname;
  const s = new URL(SCOPE).pathname;
  return (p === s || p === s + 'index.html') && /text\/html/.test(res.headers.get('content-type') || '');
}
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
      if (res.ok && res.type === 'basic' && !res.redirected && (req.mode !== 'navigate' || isAppPage(req, res))) event.waitUntil(store(req, res.clone()));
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
