/* ElooGo push notifications: route notification taps to the intended same-origin page. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeNotificationUrl(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\\\") || value.includes("\\\\") || value.includes("\\0")) return "/app";
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin || url.hash || url.username || url.password) return "/app";
    const pathAllowed =
      url.pathname === "/" ||
      /^\/(?:auth|login|register|forgot-password|reset-password|notifications|app|assistance)(?:\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)?$/.test(url.pathname) ||
      /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
      /^\/track\/[a-f0-9]{32}$/.test(url.pathname) ||
      /^\/chat\/[a-z0-9-]+$/.test(url.pathname) ||
      /^\/admin(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
      /^\/support(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
      /^\/staff(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
      /^\/s\/[a-z0-9-]+$/.test(url.pathname);
    if (!pathAllowed) return "/app";
    const entries = [...url.searchParams];
    if (entries.length === 0) return url.pathname;
    if (entries.length > 3) return "/app";
    const uuid = (v) => UUID.test(v);
    const appPath = /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname);
    const isConversationRoute = /\/messages$|\/chat-clients$|\/customer-email$/.test(url.pathname);
    if (url.pathname === "/admin") {
      const section = url.searchParams.getAll("section");
      const conversations = url.searchParams.getAll("conversation");
      const contacts = url.searchParams.getAll("contact");
      if (section.length === 0 && conversations.length === 1 && entries.length === 1 && uuid(conversations[0])) return url.pathname + url.search;
      if (section.length === 0 && contacts.length === 1 && entries.length === 1 && uuid(contacts[0])) return url.pathname + url.search;
      if (section.length === 1 && entries.length === 1 &&
          ["overview", "monitoring", "tenants", "users", "staff", "payouts", "billing", "plans", "templates", "appearance", "flags", "business-discussions", "site-visitors", "contact-forms", "outreach", "logs", "payments", "maintenance", "email-brand"].includes(section[0])) return url.pathname + url.search;
      if (section.length === 1 && entries.length === 2) {
        const value = section[0];
        if (conversations.length === 1 && contacts.length === 0 && uuid(conversations[0]) &&
            ["business-discussions", "site-visitors", "outreach"].includes(value)) return url.pathname + url.search;
        if (contacts.length === 1 && conversations.length === 0 && uuid(contacts[0]) &&
            value === "contact-forms") return url.pathname + url.search;
      }
      return "/app";
    }
    if (url.pathname === "/support") {
      const sections = url.searchParams.getAll("section");
      const conversations = url.searchParams.getAll("conversation");
      const contacts = url.searchParams.getAll("contact");
      const tabs = url.searchParams.getAll("tab");
      const publicConversations = url.searchParams.getAll("publicConversation");
      const emailConversations = url.searchParams.getAll("emailConversation");
      if (entries.length === 1 && conversations.length === 1 && uuid(conversations[0])) return url.pathname + url.search;
      if (entries.length === 2 && sections.length === 1 && sections[0] === "inbox" &&
          conversations.length === 1 && tabs.length === 0 && uuid(conversations[0])) return url.pathname + url.search;
      if (entries.length === 3 && sections.length === 1 && sections[0] === "inbox" &&
          tabs.length === 1 && tabs[0] === "public" && publicConversations.length === 1 &&
          uuid(publicConversations[0])) return url.pathname + url.search;
      if (entries.length === 3 && sections.length === 1 && sections[0] === "inbox" &&
          tabs.length === 1 && tabs[0] === "contact" && contacts.length === 1 &&
          uuid(contacts[0])) return url.pathname + url.search;
      if (entries.length === 2 && sections.length === 1 && sections[0] === "emails" &&
          emailConversations.length === 1 && uuid(emailConversations[0])) return url.pathname + url.search;
    }
    if (url.pathname === "/assistance" && entries.length === 1 &&
        url.searchParams.getAll("supportChat").length === 1 && url.searchParams.get("supportChat") === "1") return url.pathname + url.search;
    if (appPath && entries.length === 1) {
      if (isConversationRoute && url.searchParams.getAll("conversation").length === 1 && uuid(url.searchParams.get("conversation"))) return url.pathname + url.search;
      if (url.searchParams.getAll("supportConversation").length === 1 && uuid(url.searchParams.get("supportConversation"))) return url.pathname + url.search;
    }
    if (/^\/chat\/[a-z0-9-]+$/.test(url.pathname) && entries.length === 1 &&
        url.searchParams.getAll("conversation").length === 1 && uuid(url.searchParams.get("conversation"))) return url.pathname + url.search;
    return "/app";
  } catch {
    return "/app";
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: event.data?.text?.() || "" }; }
  const title = String(payload.title || "ElooGo");
  const options = {
    body: String(payload.body || "Une nouvelle activité nécessite votre attention."),
    icon: "/icon-512.png",
    badge: "/notification-badge.svg",
    tag: String(payload.notification_id ? `eloogo-${payload.notification_id}` : payload.tag || "eloogo-notification"),
    renotify: false,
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
    const absoluteTarget = new URL(target, self.location.origin).href;
    let windows = [];
    try {
      windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    } catch {
      // Some mobile browsers can reject matchAll while the app is being suspended.
    }

    const sameOrigin = windows.filter((client) => {
      try { return new URL(client.url).origin === self.location.origin; } catch { return false; }
    });

    for (const client of sameOrigin) {
      if (!("navigate" in client) || !("focus" in client)) continue;
      let navigatedClient = null;
      try {
        // WindowClient.navigate() may RESOLVE to null on mobile if the window has
        // already been suspended or closed. A null result is not a successful route.
        navigatedClient = await client.navigate(absoluteTarget);
      } catch {
        // Continue to the next window and ultimately open a fresh one.
      }
      if (navigatedClient) {
        try { await navigatedClient.focus(); } catch { /* Navigation already succeeded. */ }
        return;
      }
    }

    // Critical fallback: never return just because a stale WindowClient existed.
    // If no live window accepted navigation, explicitly open the destination.
    if (self.clients.openWindow) {
      await self.clients.openWindow(absoluteTarget);
    }
  })());
});
