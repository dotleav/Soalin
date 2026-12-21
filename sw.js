// Offline-first PWA service worker (ramah Safari iOS & Android).
// - Navigation (HTML): network-first, fallback ke cache index.html.
// - Aset statis lokal (CSS/JS/gambar/font/audio): stale-while-revalidate.
const CACHE = "soalin-v37";

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon-tab.ico",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./bundle.css",
  "./bundle.js",
  "./images/modes/bekicot.webp",
  "./images/modes/cbt.webp",
  "./images/modes/cheetah.webp",
  "./images/modes/folivora.webp",
  "./images/modes/minites.webp",
  "./images/modes/normies.webp"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          fetch(url, { cache: "reload" }).then((res) => {
            if (res.ok) return cache.put(url, res);
          })
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.origin !== location.origin) return;   // font Google / Firebase: biarkan browser
  if (req.headers.has("range")) return;         // audio/video streaming (penting utk Safari iOS)

  // Navigasi HTML: network-first supaya update cepat masuk, fallback ke cache saat offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html")))
    );
    return;
  }

  // Aset statis same-origin: stale-while-revalidate (instan saat offline / sinyal lemah).
  e.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
