const CACHE_NAME = "kirayahub-pwa-network-first-v4";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/base.css",
  "./css/components.css",
  "./css/payment-rose.css",
  "./icons/icon.svg?v=3",
  "./icons/icon-192.png?v=3",
  "./icons/icon-512.png?v=3",
  "./icons/icon-maskable-512.png?v=3",
  "./icons/apple-touch-icon.png?v=3",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((assetUrl) =>
            cache.add(new Request(assetUrl, { cache: "no-cache" }))
          )
        )
      )
      .catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests; let Firebase, Google APIs, and CDNs go direct to network
  if (url.origin !== self.location.origin) return;

  // Network-First Strategy: always fetch latest version from network so updates apply automatically
  event.respondWith(
    (async () => {
      try {
        const networkRequest =
          request.mode === "navigate"
            ? new Request(request.url, { cache: "no-cache" })
            : request;
        const networkResponse = await fetch(networkRequest);

        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === "basic"
        ) {
          let responseToReturn = networkResponse;
          if (request.mode === "navigate" && networkResponse.redirected) {
            const cleanHeaders = new Headers(networkResponse.headers);
            cleanHeaders.delete("location");
            responseToReturn = new Response(
              await networkResponse.clone().arrayBuffer(),
              {
                status: 200,
                statusText: "OK",
                headers: cleanHeaders,
              }
            );
          }
          const cacheClone = responseToReturn.clone();
          const contentType = responseToReturn.headers.get("content-type") || "";
          caches
            .open(CACHE_NAME)
            .then((cache) => {
              cache.put(request, cacheClone.clone()).catch(() => {});
              if (
                request.mode === "navigate" &&
                contentType.toLowerCase().includes("text/html")
              ) {
                cache.put("./index.html", cacheClone).catch(() => {});
              }
            })
            .catch(() => {});
          return responseToReturn;
        }
        return networkResponse;
      } catch {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) return cachedResponse;

        if (request.mode === "navigate") {
          const fallbackHtml =
            (await caches.match("./index.html")) ||
            (await caches.match("./"));
          if (fallbackHtml) return fallbackHtml;
        }

        return new Response("Offline", {
          status: 503,
          statusText: "Service Unavailable",
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })()
  );
});
