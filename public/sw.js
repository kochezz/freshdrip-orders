// freshDrip portal service worker.
// Pages and API calls always go to the network (prices, orders and sign-in
// must be live); if the phone is offline, a friendly offline page is shown.
// Exception: the field Prospects screen (/staff/prospects) is network-first
// with the last copy kept, so a salesperson can reopen it with no signal.
// Its data lives in localStorage; changes queue on the phone (lib/offline-queue.js).
// Only static files (scripts, styles, product photos, icons) are cached.
const VERSION = "fd-v4"; // v4: "we've moved to orders.vilag.io" page
const PAGES = "fd-staff-pages";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/freshdrip-logo.png", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isStatic = (url) =>
  url.origin === self.location.origin &&
  (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/products/") || url.pathname.startsWith("/icons/") || /\.(png|webp|svg|woff2?)$/.test(url.pathname));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (req.mode === "navigate" && url.origin === self.location.origin && url.pathname === "/staff/prospects") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Only keep a real page (not a redirect to sign-in).
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put("/staff/prospects", copy));
          }
          return res;
        })
        .catch(() => caches.open(PAGES).then((c) => c.match("/staff/prospects")).then((hit) => hit || caches.match(OFFLINE_URL)))
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  if (isStatic(url)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
  }
  // Everything else (API, staff pages): straight to the network.
});
