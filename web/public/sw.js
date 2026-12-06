// Service worker: mostra o aviso e abre o app ao tocar.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(
    self.registration.showNotification(d.title || "Hora do remédio", {
      body: d.body || "",
      tag: d.tag,
      renotify: true,
      requireInteraction: true,
      icon: "/icone-192.png",
      badge: "/icone-192.png",
      data: { url: d.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abas) => {
      for (const a of abas) if ("focus" in a) return a.navigate(url).then((c) => c && c.focus());
      return self.clients.openWindow(url);
    }),
  );
});
