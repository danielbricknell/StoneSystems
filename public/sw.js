// Service worker for the installed app.
//
// - Other pages always come from the server; with no signal they show
//   /offline.html.
// - My Visits (/visits) also works offline: this keeps a copy of that one page
//   and the code it needs (never data; the visits themselves are in
//   IndexedDB, see lib/offline-store.ts). Online it always loads fresh and
//   only falls back to the copy when the network fails.
// - The copy is deleted on log-out (the page deletes the "stone-systems-visits"
//   cache) and replaced every time the app refreshes the visits.
const CACHE = "stone-systems-offline-v2";
const VISITS_CACHE = "stone-systems-visits";
const OFFLINE_URL = "/offline.html";
const VISITS_URL = "/visits";
const OFFLINE_ASSETS = [OFFLINE_URL, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(OFFLINE_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE && k !== VISITS_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// A fresh copy of /visits for this signed-in person, and every script, style
// and font it loads. Anything no longer used is dropped.
async function cacheVisitsPage() {
  const page = await fetch(VISITS_URL, { credentials: "same-origin", cache: "no-store" });
  // Signed out (redirected to /login) or an error: keep nothing new.
  if (!page.ok || page.redirected || new URL(page.url).pathname !== VISITS_URL) return;
  const html = await page.clone().text();

  const assets = new Set(["/logo.png"]);
  // Script/style/font URLs, including the chunk paths Next.js lists inside
  // the page's own data ("static/chunks/...").
  for (const match of html.matchAll(/(?:\/_next\/)?static\/[\w\-./%@~]+?\.(?:js|css|woff2?)/g)) {
    assets.add(match[0].startsWith("/_next/") ? match[0] : `/_next/${match[0]}`);
  }

  const responses = await Promise.all(
    [...assets].map((url) =>
      fetch(url, { credentials: "same-origin" })
        .then((res) => (res.ok ? [url, res] : null))
        .catch(() => null),
    ),
  );

  const cache = await caches.open(VISITS_CACHE);
  await cache.put(VISITS_URL, page);
  const keep = new Set([VISITS_URL]);
  for (const entry of responses) {
    if (!entry) continue;
    await cache.put(entry[0], entry[1]);
    keep.add(entry[0]);
  }
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    if (!keep.has(url.pathname + url.search) && !keep.has(url.pathname)) await cache.delete(request);
  }
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "cache-visits") {
    event.waitUntil(cacheVisitsPage().catch(() => undefined));
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (url.pathname === VISITS_URL) {
      event.respondWith(
        fetch(request).catch(async () => {
          const cached = await caches.match(VISITS_URL, { cacheName: VISITS_CACHE });
          return cached || caches.match(OFFLINE_URL);
        }),
      );
      return;
    }
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Code and images My Visits needs: network first, the saved copy offline.
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/logo.png" || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached =
          (await caches.match(request, { cacheName: VISITS_CACHE, ignoreSearch: true })) ||
          (await caches.match(request, { cacheName: CACHE, ignoreSearch: true }));
        return cached || Response.error();
      }),
    );
  }
});
