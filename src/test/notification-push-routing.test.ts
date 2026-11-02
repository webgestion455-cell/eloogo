import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const conversationId = "7a1873d7-c9d2-407c-9347-6c6e7c3c1b91";

function createWorker(path: string) {
  const listeners = new Map<string, (event: any) => void>();
  const opened: string[] = [];
  const self = {
    location: { origin: "https://eloogo.app" },
    addEventListener: (type: string, handler: (event: any) => void) => listeners.set(type, handler),
    skipWaiting: async () => undefined,
    registration: { showNotification: async () => undefined },
    clients: {
      claim: async () => undefined,
      matchAll: async () => [],
      openWindow: async (url: string) => { opened.push(url); },
    },
  };
  const source = readFileSync(resolve(process.cwd(), path), "utf8");
  runInNewContext(source, { self, URL, Promise, Boolean, String });
  return { listeners, opened };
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

describe.each(["public/eloogo-sw.js", "public/sw.js"])("mobile push deep links: %s", (path) => {
  it("opens a precise Super Admin conversation when the URL has section + conversation", async () => {
    const worker = createWorker(path);
    await click(worker, `/admin?section=outreach&conversation=${conversationId}`);
    expect(worker.opened).toEqual([`https://eloogo.app/admin?section=outreach&conversation=${conversationId}`]);
  });

  it("opens validated Super Admin module and exact visitor/contact threads", async () => {
    const worker = createWorker(path);
    await click(worker, "/admin?section=billing");
    expect(worker.opened).toEqual(["https://eloogo.app/admin?section=billing"]);

    const visitor = createWorker(path);
    await click(visitor, `/admin?section=site-visitors&conversation=${conversationId}`);
    expect(visitor.opened[0]).toContain(`/admin?section=site-visitors&conversation=${conversationId}`);

    const contact = createWorker(path);
    await click(contact, `/admin?section=contact-forms&contact=${conversationId}`);
    expect(contact.opened[0]).toContain(`/admin?section=contact-forms&contact=${conversationId}`);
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
