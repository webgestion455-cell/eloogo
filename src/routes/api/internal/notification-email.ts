import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const payloadSchema = z.object({
  to: z.string().email().max(320),
  title: z.string().min(1).max(140),
  body: z.string().min(1).max(400),
  actionUrl: z.string().regex(/^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/).max(300),
  notificationId: z.string().uuid(),
});

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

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
        const apiKey = process.env["RESEND_API_KEY"];
        if (!apiKey) return new Response("email_not_configured", { status: 503 });

        const { to, title, body, actionUrl } = parsed.data;
        const base = (process.env["EMAIL_FROM"] || "no-reply@eloogo.app").trim();
        const safeTitle = escapeHtml(title);
        const safeBody = escapeHtml(body);
        const safeUrl = `https://eloogo.app${actionUrl}`;
        const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f6f8;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;color:#182230"><main style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e4e8ee;border-radius:18px;overflow:hidden"><header style="padding:24px 28px;background:#122c24;color:#fff"><p style="margin:0;color:#c7dfd2;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase">ElooGo · Notification</p><h1 style="margin:10px 0 0;font-size:22px;line-height:1.3">${safeTitle}</h1></header><section style="padding:26px 28px"><p style="font-size:15px;line-height:1.65;color:#344054">${safeBody}</p><a href="${safeUrl}" style="display:inline-block;margin-top:14px;padding:13px 18px;border-radius:10px;background:#1e5b45;color:#fff;text-decoration:none;font-size:14px;font-weight:700">Ouvrir ElooGo</a><p style="margin-top:24px;color:#98a2b3;font-size:11px">Vous recevez cet email parce que les notifications email sont activées dans votre espace ElooGo.</p></section></main></body></html>`;
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: `ElooGo <${base}>`, to: [to], subject: title, html }),
        });
        if (!response.ok) {
          console.error("Resend notification delivery failed:", response.status);
          return new Response("email_delivery_failed", { status: 502 });
        }
        return Response.json({ ok: true });
      },
    },
  },
});
