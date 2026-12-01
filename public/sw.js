const CACHE = "contas-em-dia-v15";
const BASE_URL = new URL("./", self.location.href);
const INDEX_URL = new URL("index.html", BASE_URL);
const APP_PATH = BASE_URL.pathname;

// Instala a versão completa antes de substituir os arquivos já armazenados.
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch(INDEX_URL);
      if (!response.ok)
        throw new Error("Não foi possível baixar a página inicial");
      const html = await response.clone().text();
      const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((match) => new URL(match[1], BASE_URL))
        .filter(
          (url) =>
            url.origin === self.location.origin &&
            url.pathname.startsWith(APP_PATH),
        )
        .map((url) => url.href);
      const cache = await caches.open(CACHE);
      await cache.put(INDEX_URL, response);
      const offlineFiles = new Set([
        BASE_URL.href,
        INDEX_URL.href,
        new URL("manifest.webmanifest", BASE_URL).href,
        new URL("icon.svg", BASE_URL).href,
        ...assets,
      ]);
      await cache.addAll([...offlineFiles]);
      await self.skipWaiting();
    })(),
  );
});

// Só remove versões antigas depois que o navegador ativou o novo cache.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("contas-em-dia-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Usa a rede primeiro e recorre ao cache se a pessoa estiver sem conexão.
self.addEventListener("fetch", (event) => {
  const requestUrl = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    requestUrl.origin !== self.location.origin ||
    !requestUrl.pathname.startsWith(APP_PATH)
  )
    return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === "navigate") {
          const index = await caches.match(INDEX_URL);
          if (index) return index;
        }
        return Response.error();
      }),
  );
});
