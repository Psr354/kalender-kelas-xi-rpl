const CACHE_NAME = "kalender-shell-v1";
const SHELL_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/assets/css/styles.css",
  "/assets/js/app.js",
  "/assets/js/notification-helpers.mjs",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
];
const SHELL_PATHS = new Set(SHELL_ASSETS);
const CACHE_PREFIX = "kalender-shell-";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName))
      )
    )
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !SHELL_PATHS.has(url.pathname)) return;

  event.respondWith(caches.match(request).then((cachedResponse) => cachedResponse || fetch(request)));
});

self.addEventListener("push", (event) => {
  let payload = {};
  const rawData = event.data ? event.data.text() : "";
  try {
    const parsed = JSON.parse(rawData);
    payload = parsed && typeof parsed === "object" ? parsed : { body: rawData };
  } catch {
    payload = { body: rawData };
  }

  const title = typeof payload.title === "string" && payload.title ? payload.title : "Kalender Kelas";
  const body = typeof payload.body === "string" ? payload.body : "";
  const url = typeof payload.url === "string" ? payload.url : "/";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/assets/icons/icon-192.png",
      badge: "/assets/icons/icon-192.png",
      data: { url },
      // Tag yang sama menggantikan notifikasi lama (dipakai notifikasi "berikutnya").
      ...(typeof payload.tag === "string" && payload.tag ? { tag: payload.tag } : {}),
      silent: payload.silent === true,
      requireInteraction: payload.requireInteraction === true,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let targetUrl = `${self.location.origin}/`;
  try {
    const target = new URL(event.notification.data?.url || "/", self.location.origin);
    if (target.origin === self.location.origin) targetUrl = target.href;
  } catch {
    targetUrl = `${self.location.origin}/`;
  }
  event.waitUntil(self.clients.openWindow(targetUrl));
});
