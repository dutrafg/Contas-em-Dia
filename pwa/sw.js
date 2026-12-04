/* Cache de aplicação versionado e isolado por escopo. Dados financeiros ficam no IndexedDB. */
const VERSION = '1.7.0-rc.41';
const BASE = new URL(self.registration.scope);
const CACHE = `contas-em-dia-${VERSION}-${BASE.pathname}`;
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'].map(x => new URL(x, BASE).href);
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  // Remove somente caches deste escopo, nunca dados ou caches de outros aplicativos.
  for (const name of await caches.keys()) {
    const match = /^contas-em-dia-\d+\.\d+\.\d+(?:-rc\.\d+)?-(\/.*)$/.exec(name);
    if (name !== CACHE && match?.[1] === BASE.pathname) await caches.delete(name);
  }
  await self.clients.claim();
})()));
self.addEventListener('message', event => { if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting()); });
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) return;
  // A versão ativa usa seu próprio shell; não mistura HTML de uma atualização pendente.
  if (req.mode === 'navigate' && [BASE.pathname, new URL('index.html', BASE).pathname].includes(url.pathname)) {
    event.respondWith((async () => (await (await caches.open(CACHE)).match(ASSETS[1])) || fetch(req))());
  } else if (ASSETS.includes(url.href)) {
    event.respondWith((async () => (await (await caches.open(CACHE)).match(req)) || fetch(req))());
  }
});
