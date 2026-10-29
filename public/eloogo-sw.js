/* ElooGo push notifications: runs when the app is closed, subject to browser/OS permissions. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeNotificationUrl(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/app";
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin || url.hash || url.username || url.password) return "/app";
    const pathAllowed =
      /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
      /^\/track\/[a-f0-9]{32}$/.test(url.pathname) ||
      /^\\/chat\\/[a-z0-9-]+$/.test(url.pathname) ||\n      url.pathname === "/admin" ||
      /^\/support(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
      /^\/s\/[a-z0-9-]+$/.test(url.pathname);
    if (!pathAllowed || [...url.searchParams].length > 1) return "/app";
    for (const [key, entry] of url.searchParams) {
      const appPath = /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname);
      const isConversationRoute = /\/messages$|\/chat-clients$/.test(url.pathname);
      if (key === "conversation" && appPath && isConversationRoute && UUID.test(entry)) continue;
      if (key === "supportConversation" && appPath && UUID.test(entry)) continue;
      if (key === "conversation" && url.pathname.startsWith("/support/") && UUID.test(entry)) continue;
      return "/app";
    }
    return url.pathname + url.search;
  } catch {
    return "/app";
  }
}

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
    data: { url: safeNotificationUrl(payload.url) },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeNotificationUrl(event.notification.data?.url || "/app");
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const sameOrigin = windows.filter((client) => {
      try { return new URL(client.url).origin === self.location.origin; } catch { return false; }
    });
    for (const client of sameOrigin) {
      if ("focus" in client && "navigate" in client) {
        await client.navigate(target);
        await client.focus();
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
