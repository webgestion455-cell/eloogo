import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { buildNotificationEmail, safeNotificationPath } from "@/lib/notification-email-template";

const payloadSchema = z.object({ notificationId: z.string().uuid() });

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
        const { data: n, error } = await db.from("notifications")
          .select("id,tenant_id,user_id,recipient_email,recipient_name,event_key,title,body,action_url,email_sent_at")
          .eq("id", parsed.data.notificationId).maybeSingle();
        if (error || !n) return new Response("notification_not_found", { status: 404 });
        if (n.email_sent_at) return Response.json({ ok: true, sent: false, skipped: true });
        const path = safeNotificationPath(n.action_url);
        if (!path) return new Response("unsafe_action_url", { status: 400 });
        let to = n.recipient_email || "";
        if (n.user_id) {
          const { data: prefs } = await db.from("notification_preferences").select("email_enabled")
            .eq("tenant_id", n.tenant_id).eq("user_id", n.user_id).maybeSingle();
          if (prefs?.email_enabled === false) return Response.json({ ok: true, sent: false, skipped: true });
          const { data: authUser, error: authUserError } = await db.auth.admin.getUserById(n.user_id);
          if (authUserError || !authUser.user?.email) return new Response("recipient_unavailable", { status: 422 });
          to = authUser.user.email;
        }
        if (!to || to.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
          return Response.json({ ok: true, sent: false, skipped: true });
        }
        const { data: tenant } = await db.from("tenants").select("id,name").eq("id", n.tenant_id).maybeSingle();
        if (!tenant) return new Response("tenant_not_found", { status: 404 });
        const { data: site } = await db.from("sites").select("published").eq("tenant_id", n.tenant_id).maybeSingle();
        const published = (site?.published || {}) as Record<string, unknown>;
        const hero = (published.hero || {}) as Record<string, unknown>;
        const theme = (published.theme || {}) as Record<string, unknown>;
        const email = buildNotificationEmail({
          companyName: tenant.name || "ElooGo", recipientName: n.recipient_name, title: n.title, body: n.body,
          actionUrl: path, eventKey: n.event_key,
          logoUrl: typeof hero.image === "string" ? hero.image : null,
          primaryColor: typeof theme.primary === "string" ? theme.primary : null,
        });
        const key = process.env["RESEND_API_KEY"];
        const fromAddress = (process.env["EMAIL_FROM"] || "no-reply@eloogo.app").trim();
        if (!key || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(fromAddress)) {
          return new Response("email_not_configured", { status: 503 });
        }
        const fromName = (tenant.name || "ElooGo").replace(/[<>\r\n"]/g, " ").trim().slice(0, 90) || "ElooGo";
        const sent = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `eloogo-notification-${n.id}` },
          body: JSON.stringify({ from: `${fromName} <${fromAddress}>`, to: [to], subject: email.subject, html: email.html, text: email.text }),
        });
        if (!sent.ok) return new Response("email_delivery_failed", { status: 502 });
        const now = new Date().toISOString();
        await db.from("notifications").update({ email_sent_at: now, email_attempts: 1, last_dispatch_at: now, dispatch_error: null })
          .eq("id", n.id).is("email_sent_at", null);
        return Response.json({ ok: true, sent: true });
      },
    },
  },
});
