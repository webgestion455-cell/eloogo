import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Transactional emails through Resend. Needs RESEND_API_KEY (and EMAIL_FROM on a domain verified in Resend).
 * Without the key it returns { sent: false, reason: "not_configured" } — nothing is simulated.
 * Recipients are resolved server-side from stored rows, never taken from the browser.
 */
async function send(to: string, subject: string, html: string) {
  const key = process.env["RESEND_API_KEY"];
  if (!key) return { sent: false as const, reason: "not_configured" };
  const from = process.env["EMAIL_FROM"] ?? "ElooGo <onboarding@resend.dev>";
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [to], subject, html }) });
  if (!r.ok) { console.error("resend", r.status, await r.text()); return { sent: false as const, reason: "provider_error" }; }
  return { sent: true as const };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const layout = (title: string, body: string) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:32px;color:#111"><p style="font-size:22px;font-weight:700">Eloo<span style="color:#ec4899">Go</span></p><h1 style="font-size:20px">${title}</h1>${body}<p style="margin-top:32px;font-size:12px;color:#777">ElooGo — l'espace numérique de votre entreprise.</p></div>`;

/** Notifies the platform owner of the latest contact message. */
export const notifyContactMessage = createServerFn({ method: "POST" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: m } = await supabaseAdmin.from("contact_messages").select("*").gt("created_at", new Date(Date.now() - 60_000).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!m) return { sent: false, reason: "none" };
  const owner = process.env["OWNER_EMAIL"] ?? "webgestion455@gmail.com";
  return send(owner, `Nouveau message : ${m.topic ?? "contact"}`, layout(`Message de ${esc(m.name)}`, `<p>${esc(m.email)} ${m.phone ? "· " + esc(m.phone) : ""}</p><p>${esc(m.message).replace(/\n/g, "<br>")}</p>`));
});

/** Order confirmation to the customer (when they gave an email). */
export const sendOrderConfirmation = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(8).max(100), origin: z.string().url() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: o } = await supabaseAdmin.from("orders").select("number, total, customer_id, created_at, tenants(name, currency)").eq("tracking_token", data.token).maybeSingle();
    if (!o || Date.now() - new Date(o.created_at).getTime() > 10 * 60_000) return { sent: false, reason: "none" };
    const { data: c } = o.customer_id ? await supabaseAdmin.from("customers").select("email").eq("id", o.customer_id).maybeSingle() : { data: null };
    if (!c?.email) return { sent: false, reason: "no_email" };
    const t = o.tenants as unknown as { name: string; currency: string };
    const link = `${new URL(data.origin).origin}/track/${data.token}`;
    return send(c.email, `Commande #${o.number} confirmée — ${t.name}`, layout(`Merci pour votre commande #${o.number}`, `<p>${esc(t.name)} a bien reçu votre commande (${o.total} ${t.currency}).</p><p><a href="${link}" style="background:#111;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none">Suivre ma commande</a></p>`));
  });
