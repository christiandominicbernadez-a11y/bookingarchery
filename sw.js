// Service worker: shows phone notifications when a waiting-list slot opens, even if the site is closed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || "CSU Archery Club", {
    body: data.body || "A slot may have opened up.",
    icon: "assets/CSU_-_AC_Emblem.png",
    badge: "assets/CSU_-_AC_Emblem.png",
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
