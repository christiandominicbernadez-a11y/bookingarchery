// Service worker: shows phone notifications when a waiting-list slot opens, even if the site is closed.
// Cache of the site files, so the app opens even with a weak connection.
// Network first: when online you always get the newest version; the cache is only a fallback.
const CACHE = "csuac-shell-v5";
const SHELL = ["index.html", "style.css", "app.js", "config.js", "manifest.webmanifest", "icon-192.png", "CSU_-_AC_Emblem.png", "splash-bg.jpg", "splash-bg-wide.jpg"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  // Only our own site files. Database calls (Supabase) and everything else always go straight to the network.
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.endsWith("/sw.js")) return;
  event.respondWith(
    fetch(req).then(res => {
      if (res && res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});

self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || "CSU Archery Club", {
    body: data.body || "A slot may have opened up.",
    icon: "CSU_-_AC_Emblem.png",
    badge: "CSU_-_AC_Emblem.png",
    tag: "slot-open",
    renotify: true,
    data: { url: data.url || "/" }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) { if ("focus" in client) return client.focus(); }
    return self.clients.openWindow(url);
  }));
});
