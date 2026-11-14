import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const conversationId = "7a1873d7-c9d2-407c-9347-6c6e7c3c1b91";

function createWorker(path: string) {
  const listeners = new Map<string, (event: any) => void>();
  const opened: string[] = [];
  const shown: Array<{ title: string; options: Record<string, any> }> = [];
  const self = {
    location: { origin: "https://eloogo.app" },
    addEventListener: (type: string, handler: (event: any) => void) => listeners.set(type, handler),
    skipWaiting: async () => undefined,
    registration: { showNotification: async (title: string, options: Record<string, any>) => { shown.push({ title, options }); } },
    clients: {
      claim: async () => undefined,
      matchAll: async () => [],
      openWindow: async (url: string) => { opened.push(url); },
    },
  };
  const source = readFileSync(resolve(process.cwd(), path), "utf8");
  runInNewContext(source, { self, URL, Promise, Boolean, String });
  return { listeners, opened, shown };
}

async function click(worker: ReturnType<typeof createWorker>, url: string) {
  let completion: Promise<void> | undefined;
  const handler = worker.listeners.get("notificationclick");
  if (!handler) throw new Error("notificationclick listener missing");
  handler({
    notification: { data: { url }, close: () => undefined },
    waitUntil: (promise: Promise<void>) => { completion = promise; },
  });
  await completion;
}

async function push(worker: ReturnType<typeof createWorker>, payload: Record<string, unknown>) {
  let completion: Promise<void> | undefined;
  const handler = worker.listeners.get("push");
  if (!handler) throw new Error("push listener missing");
  handler({
    data: { json: () => payload },
    waitUntil: (promise: Promise<void>) => { completion = promise; },
  });
  await completion;
}

describe.each(["public/eloogo-sw.js", "public/sw.js"])("mobile push notifications: %s", (path) => {
  it("uses the ElooGo brand mark as the monochrome Android notification badge", async () => {
    const worker = createWorker(path);
    await push(worker, {
      title: "Nouvelle commande",
      body: "Une commande vient d'arriver.",
      url: "/app/acme/orders",
      tag: "order-created",
    });
    expect(worker.shown).toHaveLength(1);
    expect(worker.shown[0].options.icon).toBe("/icon-512.png");
    expect(worker.shown[0].options.badge).toBe("/notification-badge.svg");
    expect(existsSync(resolve(process.cwd(), "public/notification-badge.svg"))).toBe(true);
    expect(worker.shown[0].options.data.url).toBe("/app/acme/orders");
  });

  it("opens a precise Super Admin conversation when the URL has section + conversation", async () => {
    const worker = createWorker(path);
    await click(worker, `/admin?section=outreach&conversation=${conversationId}`);
    expect(worker.opened).toEqual([`https://eloogo.app/admin?section=outreach&conversation=${conversationId}`]);
  });

  it("opens a validated Super Admin module destination", async () => {
    const worker = createWorker(path);
    await click(worker, "/admin?section=billing");
    expect(worker.opened).toEqual(["https://eloogo.app/admin?section=billing"]);
  });

  it("opens exact support inbox tabs from push notifications", async () => {
    const business = createWorker("public/eloogo-sw.js");
    await click(business, "/support?section=inbox&conversation=" + conversationId);
    expect(business.opened[0]).toBe("https://eloogo.app/support?section=inbox&conversation=" + conversationId);

    const visitor = createWorker("public/eloogo-sw.js");
    await click(visitor, "/support?section=inbox&tab=public&publicConversation=" + conversationId);
    expect(visitor.opened[0]).toBe("https://eloogo.app/support?section=inbox&tab=public&publicConversation=" + conversationId);

    const contact = createWorker("public/eloogo-sw.js");
    await click(contact, "/support?section=inbox&tab=contact&contact=" + conversationId);
    expect(contact.opened[0]).toBe("https://eloogo.app/support?section=inbox&tab=contact&contact=" + conversationId);

    const email = createWorker("public/eloogo-sw.js");
    await click(email, "/support?section=emails&emailConversation=" + conversationId);
    expect(email.opened[0]).toBe("https://eloogo.app/support?section=emails&emailConversation=" + conversationId);
  });

  it("keeps tenant conversation deep links and the public support shortcut", async () => {
    const tenant = createWorker(path);
    await click(tenant, `/app/acme/messages?conversation=${conversationId}`);
    expect(tenant.opened[0]).toContain(`/app/acme/messages?conversation=${conversationId}`);

    const email = createWorker(path);
    await click(email, `/app/acme/customer-email?conversation=${conversationId}`);
    expect(email.opened[0]).toContain(`/app/acme/customer-email?conversation=${conversationId}`);

    const support = createWorker(path);
    await click(support, "/assistance?supportChat=1");
    expect(support.opened[0]).toBe("https://eloogo.app/assistance?supportChat=1");
  });

  it("rejects external and unrecognized destinations", async () => {
    const worker = createWorker(path);
    await click(worker, "https://evil.example/steal");
    expect(worker.opened).toEqual(["https://eloogo.app/app"]);
  });
});
