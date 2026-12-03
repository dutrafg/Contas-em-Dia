// Cada instalação guarda um conjunto completo de arquivos para o próprio escopo.
const BASE = new URL(self.registration.scope);
const PREFIX = "contas-em-dia:" + BASE.pathname + ":";
const CACHE = PREFIX + "__BUILD_HASH__";
const INDEX = new URL("index.html", BASE).href;
const SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icon.svg",
  "icon-192.png",
  "icon-512.png",
].map((name) => new URL(name, BASE).href);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(
        SHELL.map((url) => new Request(url, { cache: "reload" })),
      );
    })(),
  );
});

// Atualizações aguardam a confirmação da interface ou o fechamento das abas.
self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE")
    event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== BASE.origin ||
    !url.pathname.startsWith(BASE.pathname)
  )
    return;
  if (
    url.pathname === BASE.pathname ||
    url.pathname === new URL(INDEX).pathname
  ) {
    event.respondWith(
      caches
        .open(CACHE)
        .then(
          async (cache) => (await cache.match(INDEX)) || fetch(event.request),
        ),
    );
    return;
  }
  if (SHELL.includes(url.href)) {
    event.respondWith(
      caches
        .open(CACHE)
        .then(
          async (cache) =>
            (await cache.match(event.request)) || fetch(event.request),
        ),
    );
  }
});
