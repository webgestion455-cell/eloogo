import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { buildNotificationEmail, safeNotificationPath } from "@/lib/notification-email-template";
import { sendEmail, getTenantSenderAddress } from "@/lib/email-delivery.server";

const payloadSchema = z.object({ notificationId: z.string().uuid(), platform: z.boolean().optional().default(false), marketplace: z.boolean().optional().default(false) });
const validEmailAddress = (value: string) => /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value.trim());

export const Route = createFileRoute("/api/internal/notification-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("x-eloogo-dispatch-token") || "";
        if (!token || token.length > 256) return new Response("unauthorized", { status: 401 });
        const { data: valid, error: authError } = await db.rpc("verify_notification_dispatch_token", { p_token: token });
        if (authError || valid !== true) return new Response("unauthorized", { status: 401 });
        const parsed = payloadSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return new Response("invalid_payload", { status: 400 });

        const platform = parsed.data.platform;
        const marketplace = parsed.data.marketplace;
        let n: Record<string, unknown> | null = null;
        if (platform) {
          const result = await db.from("platform_notifications").select("id,user_id,event_key,title,body,action_url,email_sent_at")
            .eq("id", parsed.data.notificationId).maybeSingle();
          if (result.error) return new Response("notification_read_failed", { status: 502 });
          n = result.data as unknown as Record<string, unknown> | null;
        } else if (marketplace) {
          const result = await db.from("marketplace_notifications").select("id,user_id,event_key,title,message,action_url,email_sent_at")
            .eq("id", parsed.data.notificationId).maybeSingle();
          if (result.error) return new Response("notification_read_failed", { status: 502 });
          n = result.data ? { ...result.data, body: result.data.message } as unknown as Record<string, unknown> : null;
        } else {
          const result = await db.from("notifications").select("id,tenant_id,user_id,recipient_email,recipient_name,event_key,title,body,action_url,email_sent_at")
            .eq("id", parsed.data.notificationId).maybeSingle();
          if (result.error) return new Response("notification_read_failed", { status: 502 });
          n = result.data as unknown as Record<string, unknown> | null;
        }
        if (!n) return new Response("notification_not_found", { status: 404 });
        if (n.email_sent_at) return Response.json({ ok: true, sent: false, skipped: true });
        const path = safeNotificationPath(String(n.action_url || ""));
        if (!path) return new Response("unsafe_action_url", { status: 400 });

        const userId = typeof n.user_id === "string" ? n.user_id : "";
        let to = typeof n.recipient_email === "string" ? n.recipient_email : "";
        let locale = "fr";
        if (userId) {
          const { data: profile } = await db.from("profiles").select("locale").eq("id", userId).maybeSingle();
          if (typeof profile?.locale === "string" && profile.locale.trim()) locale = profile.locale.trim();
          const prefs = platform || marketplace
            ? await db.from("platform_notification_preferences").select("email_enabled").eq("user_id", userId).maybeSingle()
            : await db.from("notification_preferences").select("email_enabled").eq("tenant_id", String(n.tenant_id)).eq("user_id", userId).maybeSingle();
          if (prefs.data?.email_enabled === false) return Response.json({ ok: true, sent: false, skipped: true });
          const { data: authUser, error: authUserError } = await db.auth.admin.getUserById(userId);
          if (authUserError || !authUser.user?.email) return new Response("recipient_unavailable", { status: 422 });
          to = authUser.user.email;
        }
        if (!to || to.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
          return Response.json({ ok: true, sent: false, skipped: true });
        }

        let companyName = "ElooGo";
        let tenantSenderSlug: string | null = null;
        let tenantReplyTo: string | null = null;
        let logoUrl: string | null = null;
        let primaryColor: string | null = null;
        // Account and subscription lifecycle messages are ElooGo platform communications,
        // even though their in-app records live in the tenant notifications table.
        // Never let a workspace name (e.g. a customer brand) become their sender identity.
        const platformIdentity = platform || marketplace || n.event_key === "account.welcome" || String(n.event_key || "").startsWith("subscription.");
        if (!platform && !marketplace) {
          const { data: tenant } = await db.from("tenants").select("id,name,slug,email,created_by,locale").eq("id", String(n.tenant_id)).maybeSingle();
          if (!tenant) return new Response("tenant_not_found", { status: 404 });
          if (!userId && typeof tenant.locale === "string" && tenant.locale.trim()) locale = tenant.locale.trim();
          if (!platformIdentity) {
            companyName = tenant.name || "ElooGo";
            tenantSenderSlug = tenant.slug || null;
            tenantReplyTo = tenant.email || null;
            if ((!tenantReplyTo || !validEmailAddress(tenantReplyTo)) && tenant.created_by) {
              const { data: owner } = await db.auth.admin.getUserById(tenant.created_by);
              tenantReplyTo = owner.user?.email || null;
            }
            const { data: site } = await db.from("sites").select("published").eq("tenant_id", tenant.id).maybeSingle();
            const published = (site?.published || {}) as Record<string, unknown>;
            const hero = (published.hero || {}) as Record<string, unknown>;
            const theme = (published.theme || {}) as Record<string, unknown>;
            logoUrl = typeof hero.image === "string" ? hero.image : null;
            primaryColor = typeof theme.primary === "string" ? theme.primary : null;
          }
        }
        const email = buildNotificationEmail({
          companyName, recipientName: typeof n.recipient_name === "string" ? n.recipient_name : null,
          title: String(n.title || "Notification ElooGo"), body: String(n.body || ""),
          actionUrl: path, eventKey: String(n.event_key || ""), logoUrl, primaryColor, locale,
        });
        const fromAddress = (!platformIdentity && tenantSenderSlug ? getTenantSenderAddress(tenantSenderSlug) : (process.env["EMAIL_FROM"] || "no-reply@eloogo.app")).trim();
        if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(fromAddress)) {
          return new Response("email_sender_not_configured", { status: 503 });
        }
        const fromName = companyName.replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 90) || "ElooGo";
        const delivery = await sendEmail({
          to, sender: { name: fromName, email: fromAddress },
          ...(!platformIdentity && tenantReplyTo && validEmailAddress(tenantReplyTo) ? { replyTo: { email: tenantReplyTo.trim() } } : {}),
          subject: email.subject,
          htmlContent: email.html, textContent: email.text,
          idempotencyKey: `eloogo-notification-${n.id}`,
        });
        if (!delivery.ok) return new Response("email_delivery_failed", { status: 502 });
        const now = new Date().toISOString();
        if (platform) {
          await db.from("platform_notifications").update({ email_sent_at: now, dispatch_error: null }).eq("id", String(n.id)).is("email_sent_at", null);
        } else if (marketplace) {
          await db.from("marketplace_notifications").update({ email_sent_at: now, dispatch_error: null }).eq("id", String(n.id)).is("email_sent_at", null);
        } else {
          await db.from("notifications").update({ email_sent_at: now, dispatch_error: null }).eq("id", String(n.id)).is("email_sent_at", null);
        }
        return Response.json({ ok: true, sent: true });
      },
    },
  },
});
