/* ElooGo push notifications: runs when the app is closed, subject to browser/OS permissions. */
self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: event.data?.text?.() || "" }; }
  const title = String(payload.title || "ElooGo");
  const options = {
    body: String(payload.body || "Une nouvelle activité nécessite votre attention."),
    icon: "/icon-512.png",
    badge: "/icon-512.png",
    tag: String(payload.tag || payload.notification_id || "eloogo-notification"),
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: [180, 90, 180],
    data: { url: typeof payload.url === "string" && (
      /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(payload.url)
      || /^\/track\/[a-f0-9]{32}$/.test(payload.url)
      || payload.url === "/admin"
      || payload.url === "/support"
      || /^\/s\/[a-z0-9-]+$/.test(payload.url)
    ) ? payload.url : "/app" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/app";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
