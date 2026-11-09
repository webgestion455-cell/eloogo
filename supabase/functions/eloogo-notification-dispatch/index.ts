import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-eloogo-dispatch-token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Content-Type": "application/json",
};

type NotificationRow = {
  id: string; tenant_id?: string | null; user_id: string | null; title: string; body: string;
  action_url: string; event_key: string; recipient_email?: string | null; recipient_name?: string | null; email_sent_at?: string | null; push_sent_at?: string | null; email_attempts?: number; push_attempts?: number;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const env = (key: string) => Deno.env.get(key) || "";

async function rest(path: string, init: RequestInit = {}) {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("notification_backend_not_configured");
  const headers = new Headers(init.headers);
  headers.set("apikey", key);
  headers.set("Authorization", `Bearer ${key}`);
  headers.set("Content-Type", "application/json");
  return fetch(`${url}/rest/v1/${path}`, { ...init, headers });
}
async function rpc(name: string, body: unknown) {
  const response = await rest(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`rpc_${name}_failed_${response.status}`);
  return response.json();
}
async function ensureVapidKeys() {
  const response = await rest("notification_system_config?select=vapid_public_key,vapid_private_key&id=eq.true");
  if (!response.ok) throw new Error("vapid_config_read_failed");
  const rows = await response.json();
  if (rows[0]?.vapid_public_key && rows[0]?.vapid_private_key) return rows[0];
  const generated = webpush.generateVAPIDKeys();
  const updated = await rest("notification_system_config?id=eq.true", {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ vapid_public_key: generated.publicKey, vapid_private_key: generated.privateKey, updated_at: new Date().toISOString() }),
  });
  if (!updated.ok) throw new Error("vapid_config_write_failed");
  const saved = await updated.json();
  return saved[0] || generated;
}
async function sendEmail(notification: NotificationRow, _email: string, token: string, platform: boolean) {
  const base = env("ELOOGO_PUBLIC_URL") || "https://eloogo.app";
  let attempts = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    attempts++;
    try {
      const response = await fetch(`${base}/api/internal/notification-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-eloogo-dispatch-token": token },
        body: JSON.stringify({ notificationId: notification.id, platform }),
      });
      if (response.ok) {
        const result = await response.json().catch(() => ({})) as { sent?: boolean; skipped?: boolean };
        return { sent: result.sent === true, skipped: result.skipped === true, attempts };
      }
      if (response.status < 500 && response.status !== 429) return { sent: false, skipped: false, attempts };
    } catch {
      // Retry transient network errors; the internal email endpoint uses a Resend idempotency key.
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)));
  }
  return { sent: false, skipped: false, attempts };
}
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (request.method === "GET" && new URL(request.url).searchParams.get("publicKey") === "1") {
      const keys = await ensureVapidKeys();
      return json({ publicKey: keys.vapid_public_key });
    }
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

    const payload = await request.json().catch(() => ({}));
    if (payload?.action === "public_key") {
      const keys = await ensureVapidKeys();
      return json({ publicKey: keys.vapid_public_key });
    }

    const token = request.headers.get("x-eloogo-dispatch-token") || "";
    if (!token || !(await rpc("verify_notification_dispatch_token", { p_token: token }))) {
      return json({ error: "unauthorized" }, 401);
    }
    if (payload?.action === "public_chat_reply") {
      const conversationId = typeof payload?.conversation_id === "string" ? payload.conversation_id : "";
      const messageId = typeof payload?.message_id === "string" ? payload.message_id : "";
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!uuidPattern.test(conversationId) || !uuidPattern.test(messageId)) {
        return json({ error: "invalid_public_chat_reference" }, 400);
      }

      const conversationResponse = await rest(`tenant_conversations?select=id,tenant_id,visitor_id,type&id=eq.${conversationId}`);
      if (!conversationResponse.ok) return json({ error: "public_chat_conversation_read_failed" }, 502);
      const conversations = await conversationResponse.json() as { id: string; tenant_id: string; visitor_id: string | null; type: string }[];
      const conversation = conversations[0];
      if (!conversation || conversation.type !== "customer_chat" || !conversation.visitor_id) {
        return json({ ok: true, pushSent: false, skipped: "not_a_public_chat" });
      }

      const messageResponse = await rest(`tenant_messages?select=id,sender_type&id=eq.${messageId}&conversation_id=eq.${conversationId}`);
      if (!messageResponse.ok) return json({ error: "public_chat_message_read_failed" }, 502);
      const messages = await messageResponse.json() as { id: string; sender_type: string }[];
      if (!messages[0] || messages[0].sender_type !== "member") {
        return json({ ok: true, pushSent: false, skipped: "not_a_business_reply" });
      }

      const tenantResponse = await rest(`tenants?select=slug,name,status&id=eq.${conversation.tenant_id}`);
      if (!tenantResponse.ok) return json({ error: "public_chat_tenant_read_failed" }, 502);
      const tenants = await tenantResponse.json() as { slug: string; name: string; status: string }[];
      const tenant = tenants[0];
      if (!tenant || tenant.status !== "active" || !/^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])?$/.test(tenant.slug)) {
        return json({ ok: true, pushSent: false, skipped: "tenant_unavailable" });
      }

      const subscriptionsResponse = await rest(
        `public_chat_push_subscriptions?select=id,endpoint,subscription&tenant_id=eq.${conversation.tenant_id}&visitor_id=eq.${conversation.visitor_id}`,
      );
      if (!subscriptionsResponse.ok) return json({ error: "public_chat_subscriptions_read_failed" }, 502);
      const subscriptions = await subscriptionsResponse.json() as { id: string; endpoint: string; subscription: unknown }[];
      if (!subscriptions.length) return json({ ok: true, pushSent: false, skipped: "no_subscriptions" });

      const keys = await ensureVapidKeys();
      webpush.setVapidDetails("mailto:support@eloogo.app", keys.vapid_public_key, keys.vapid_private_key);
      const outcomes = await Promise.allSettled(subscriptions.map(async (item) => {
        try {
          await webpush.sendNotification(item.subscription, JSON.stringify({
            title: tenant.name || "Nouvelle réponse",
            body: "L’entreprise vous a répondu dans votre discussion. Touchez pour lire le message.",
            url: `/chat/${tenant.slug}`,
            tag: `public-chat-${conversation.id}`,
          }), { TTL: 86400, urgency: "high" });
          await rest(`public_chat_push_subscriptions?id=eq.${item.id}`, {
            method: "PATCH",
            body: JSON.stringify({ last_used_at: new Date().toISOString() }),
          });
          return true;
        } catch (error) {
          const status = Number((error as { statusCode?: number })?.statusCode || 0);
          if (status === 404 || status === 410) {
            await rest(`public_chat_push_subscriptions?id=eq.${item.id}`, { method: "DELETE" });
          }
          throw error;
        }
      }));
      const delivered = outcomes.filter((item) => item.status === "fulfilled").length;
      return json({ ok: true, pushSent: delivered > 0, delivered, failed: outcomes.length - delivered });
    }

    const notificationId = typeof payload?.notification_id === "string" ? payload.notification_id : "";
    const platform = payload?.platform === true;
    if (!notificationId) return json({ error: "notification_id_required" }, 400);

    const table = platform ? "platform_notifications" : "notifications";
    const fields = platform
      ? "id,user_id,title,body,action_url,event_key,email_sent_at,push_sent_at,email_attempts,push_attempts"
      : "id,tenant_id,user_id,title,body,action_url,event_key,recipient_email,recipient_name,email_sent_at,push_sent_at";
    const nr = await rest(`${table}?select=${fields}&id=eq.${encodeURIComponent(notificationId)}`);
    if (!nr.ok) return json({ error: "notification_read_failed" }, 502);
    const notifications = await nr.json() as NotificationRow[];
    const notification = notifications[0];
    if (!notification) return json({ ok: true, skipped: "not_found" });

    let emailSent = Boolean(notification.email_sent_at);
    let pushSent = Boolean(notification.push_sent_at);
    const failures: string[] = [];
    let emailAttemptDelta = 0;
    let pushAttemptDelta = 0;
    let emailEnabled = true;
    let pushEnabled = Boolean(notification.user_id);
    // Email business owners about incoming public-site chat messages as well as push/in-app.
    // Other conversation events remain push/in-app only unless explicitly enabled here.
    const emailAllowed = notification.event_key === "chat.customer" || !/^(message|chat|support)\./i.test(notification.event_key);

    if (notification.user_id) {
      const prefsPath = platform
        ? `platform_notification_preferences?select=email_enabled,push_enabled&user_id=eq.${notification.user_id}`
        : `notification_preferences?select=email_enabled,push_enabled&user_id=eq.${notification.user_id}&tenant_id=eq.${notification.tenant_id}`;
      const prefsResponse = await rest(prefsPath);
      const prefsRows = prefsResponse.ok ? await prefsResponse.json() : [];
      const preferences = prefsRows[0] || { email_enabled: true, push_enabled: true };
      emailEnabled = Boolean(preferences.email_enabled) && emailAllowed;
      pushEnabled = Boolean(preferences.push_enabled);
    }

    if (!emailAllowed) emailEnabled = false;

    let email = String(notification.recipient_email || "");
    if (notification.user_id && emailEnabled) {
      try {
        const authResponse = await fetch(`${env("SUPABASE_URL")}/auth/v1/admin/users/${notification.user_id}`, {
          headers: { apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}` },
        });
        if (authResponse.ok) email = String((await authResponse.json()).email || "");
      } catch { /* Email is optional; push and inbox delivery must continue. */ }
    }
    if (!notification.email_sent_at && emailEnabled && email.includes("@")) {
      const outcome = await sendEmail(notification, email, token, platform).catch(() => ({ sent: false, skipped: false, attempts: 1 }));
      emailAttemptDelta = outcome.attempts;
      emailSent = outcome.sent;
      if (!emailSent && !outcome.skipped) failures.push("email");
    }

    let subscriptions: { id: string; endpoint: string; subscription: unknown }[] = [];
    let expoSubscriptions: { id: string; expo_push_token: string }[] = [];
    if (notification.user_id && pushEnabled) {
      const subsPath = platform
        ? `platform_push_subscriptions?select=id,endpoint,subscription&user_id=eq.${notification.user_id}`
        : `push_subscriptions?select=id,endpoint,subscription&user_id=eq.${notification.user_id}&tenant_id=eq.${notification.tenant_id}`;
      const subsResponse = await rest(subsPath);
      if (subsResponse.ok) subscriptions = await subsResponse.json();
      else failures.push("subscriptions");

      if (!platform && notification.tenant_id) {
        const expoResponse = await rest(
          `expo_push_subscriptions?select=id,expo_push_token&user_id=eq.${notification.user_id}&tenant_id=eq.${notification.tenant_id}&is_enabled=eq.true`,
        );
        if (expoResponse.ok) expoSubscriptions = await expoResponse.json();
        else failures.push("expo_subscriptions");
      }
    } else if (!platform && !notification.user_id && notification.event_key.startsWith("customer.order.") && !notification.push_sent_at) {
      const tokenMatch = notification.action_url.match(/^\/track\/([a-f0-9]{32})$/);
      if (tokenMatch) {
        const orderResponse = await rest(`orders?select=id,tenant_id&tenant_id=eq.${notification.tenant_id}&tracking_token=eq.${tokenMatch[1]}`);
        if (orderResponse.ok) {
          const orders = await orderResponse.json() as { id: string; tenant_id: string }[];
          if (orders[0]) {
            const customerSubs = await rest(`order_push_subscriptions?select=id,endpoint,subscription&order_id=eq.${orders[0].id}&tenant_id=eq.${notification.tenant_id}`);
            if (customerSubs.ok) subscriptions = await customerSubs.json();
            else failures.push("customer_subscriptions");
          }
        }
      }
    }
    if (!notification.push_sent_at && subscriptions.length) {
      const keys = await ensureVapidKeys();
      webpush.setVapidDetails("mailto:support@eloogo.app", keys.vapid_public_key, keys.vapid_private_key);
      pushAttemptDelta = 1;
      const outcomes = await Promise.allSettled(subscriptions.map(async (item) => {
        const subscriptionTable = platform ? "platform_push_subscriptions" : notification.user_id ? "push_subscriptions" : "order_push_subscriptions";
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await webpush.sendNotification(item.subscription, JSON.stringify({
              notification_id: notification.id,
              title: notification.title,
              body: notification.body,
              url: notification.action_url,
              tag: notification.event_key,
            }), { TTL: 86400, urgency: "high" });
            await rest(`${subscriptionTable}?id=eq.${item.id}`, { method: "PATCH", body: JSON.stringify({ last_used_at: new Date().toISOString() }) });
            return true;
          } catch (error) {
            lastError = error;
            const status = Number((error as { statusCode?: number })?.statusCode || 0);
            if (status === 404 || status === 410) {
              await rest(`${subscriptionTable}?id=eq.${item.id}`, { method: "DELETE" });
              throw error;
            }
            if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)));
          }
        }
        throw lastError || new Error("push_delivery_failed");
      }));
      pushSent = outcomes.some((x) => x.status === "fulfilled");
      if (outcomes.some((x) => x.status === "rejected")) failures.push("push");
    }

    if (!notification.push_sent_at && expoSubscriptions.length) {
      const validExpoSubscriptions = expoSubscriptions.filter((item) =>
        /^Expo(nent)?PushToken\[[^\]]+\]$/.test(item.expo_push_token),
      );
      if (validExpoSubscriptions.length) {
        if (!subscriptions.length) pushAttemptDelta = 1;
        let delivered = 0;
        for (let offset = 0; offset < validExpoSubscriptions.length; offset += 100) {
          const batch = validExpoSubscriptions.slice(offset, offset + 100);
          try {
            const response = await fetch("https://exp.host/--/api/v2/push/send", {
              method: "POST",
              headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
              },
              body: JSON.stringify(batch.map((item) => ({
                to: item.expo_push_token,
                sound: "default",
                priority: "high",
                channelId: "default",
                title: notification.title.slice(0, 120),
                body: notification.body.slice(0, 500),
                data: {
                  notification_id: notification.id,
                  action_url: notification.action_url,
                  tenant_id: notification.tenant_id,
                },
                ttl: 86400,
              }))),
            });
            if (!response.ok) {
              failures.push("expo_push");
              continue;
            }
            const result = await response.json() as {
              data?: { status?: string; details?: { error?: string }; message?: string }[];
            };
            const tickets = Array.isArray(result.data) ? result.data : [];
            for (let index = 0; index < tickets.length; index++) {
              const ticket = tickets[index];
              const item = batch[index];
              if (ticket?.status === "ok") {
                delivered++;
                await rest(`expo_push_subscriptions?id=eq.${item.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ last_used_at: new Date().toISOString() }),
                });
              } else if (ticket?.details?.error === "DeviceNotRegistered") {
                await rest(`expo_push_subscriptions?id=eq.${item.id}`, {
                  method: "DELETE",
                });
              } else {
                failures.push("expo_push");
              }
            }
          } catch {
            failures.push("expo_push");
          }
        }
        pushSent = pushSent || delivered > 0;
      }
    }

    await rest(`${table}?id=eq.${notification.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...(emailSent ? { email_sent_at: new Date().toISOString() } : {}),
        ...(pushSent ? { push_sent_at: new Date().toISOString() } : {}),
        email_attempts: Number(notification.email_attempts || 0) + emailAttemptDelta,
        push_attempts: Number(notification.push_attempts || 0) + pushAttemptDelta,
        last_dispatch_at: new Date().toISOString(),
        ...(failures.length ? { dispatch_error: failures.join(",").slice(0, 120) } : { dispatch_error: null }),
      }),
    });
    return json({ ok: true, emailSent, pushSent, failures });
  } catch (error) {
    console.error("ElooGo notification dispatch error", error);
    return json({ error: "dispatch_failed" }, 500);
  }
});
