import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { sendEmail as sendEmailViaGateway, getTenantSenderAddress } from "@/lib/email-delivery.server";

type EmailPayload = { to: string; subject: string; html: string; senderName?: string; senderEmail?: string; replyTo?: string };
function escapeHtml(value: unknown): string {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, ch => entities[ch] ?? ch);
}
function validEmailAddress(value: string) { return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value.trim()); }
async function sha(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
function safeHttpsUrl(value?: string | null): string | null {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === "https:" ? url.toString() : null; } catch { return null; }
}
async function sendEmail({ to, subject, html, senderName, senderEmail, replyTo }: EmailPayload) {
  const fromAddress = senderEmail || process.env["EMAIL_FROM"] || "no-reply@eloogo.app";
  const fromName = (senderName ? senderName.trim() : "ElooGo").replace(/[\\r\\n<>"]/g, "").slice(0, 120);
  const result = await sendEmailViaGateway({
    to, subject, htmlContent: html,
    sender: { name: fromName, email: fromAddress },
    ...(replyTo && validEmailAddress(replyTo) ? { replyTo: { email: replyTo.trim() } } : {}),
  });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, id: result.id };
}
async function getCompanyBrand(tenantId: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [tRes, sRes] = await Promise.all([
    db.from("tenants").select("id, name, slug, phone, email, address, city, currency, settings, created_by").eq("id", tenantId).maybeSingle(),
    db.from("sites").select("published").eq("tenant_id", tenantId).maybeSingle(),
  ]);
  const tenant = tRes.data;
  const published = sRes.data?.published as Record<string, any> | undefined;
  let replyToEmail = tenant?.email || "";
  if (!validEmailAddress(replyToEmail) && tenant?.created_by) {
    const { data: owner } = await db.auth.admin.getUserById(tenant.created_by);
    replyToEmail = owner.user?.email || "";
  }
  return { name: tenant?.name || "Votre Établissement", senderEmail: tenant?.slug ? getTenantSenderAddress(tenant.slug) : "no-reply@eloogo.app", logo: published?.hero?.image || published?.gallery?.[0] || null,
    primaryColor: published?.theme?.primary || "#111827", phone: tenant?.phone || "", email: replyToEmail,
    address: [tenant?.address, tenant?.city].filter(Boolean).join(", "), currency: tenant?.currency || "XOF" };
}
/** OTP-aligned transactional presentation; tenant identity remains the primary brand. */
function buildLuxuryTemplate({ companyName, logoUrl, badgeText, title, subtitle, bodyHtml, ctaText, ctaUrl, footerNotes }: {
  companyName: string; logoUrl?: string | null; badgeText?: string; title: string; subtitle?: string;
  bodyHtml: string; ctaText?: string; ctaUrl?: string; footerNotes?: string;
}) {
  const initials = companyName.split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  const safeLogo = safeHttpsUrl(logoUrl); const safeCta = safeHttpsUrl(ctaUrl);
  return `<!doctype html><html lang="fr" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${escapeHtml(title)}</title>
<style>body{margin:0!important;padding:0!important;width:100%!important}table{border-collapse:collapse}img{border:0;max-width:100%;height:auto}@media screen and (max-width:480px){.eg-luxury-outer{padding:16px 8px!important}.eg-luxury-header{padding:24px 20px!important}.eg-luxury-content{padding:28px 20px!important}.eg-luxury-footer{padding:20px!important}.eg-luxury-title{font-size:22px!important}.eg-luxury-cta{display:block!important;width:100%!important;box-sizing:border-box!important;padding:14px 16px!important}.eg-brand{font-size:20px!important}}</style></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:'Helvetica Neue',Arial,sans-serif;color:#0a0a0a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="eg-luxury-outer" style="width:100%;background:#ffffff;padding:32px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:520px;background:#ffffff;border:1px solid #eeeeee;border-radius:24px;overflow:hidden">
<tr><td class="eg-luxury-header" style="padding:28px 32px;background:#0a0a0a"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="vertical-align:middle;padding-right:14px">${safeLogo ? `<img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(companyName)}" style="display:block;max-height:48px;max-width:100px;object-fit:contain;border-radius:8px">` : `<table role="presentation" cellspacing="0" cellpadding="0"><tr><td align="center" style="width:44px;height:44px;background:#ec4899;border-radius:12px;color:#ffffff;font-size:17px;font-weight:800">${escapeHtml(initials)}</td></tr></table>`}</td><td class="eg-brand" style="vertical-align:middle;color:#ffffff;font-size:22px;line-height:1.3;font-weight:800;overflow-wrap:anywhere">${escapeHtml(companyName)}</td></tr></table></td></tr>
<tr><td class="eg-luxury-content" style="padding:36px 32px 28px">${badgeText ? `<p style="margin:0 0 10px;color:#ec4899;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase">${escapeHtml(badgeText)}</p>` : ""}<h1 class="eg-luxury-title" style="margin:0 0 14px;color:#0a0a0a;font-size:24px;font-weight:800;line-height:1.3;overflow-wrap:anywhere">${escapeHtml(title)}</h1>${subtitle ? `<p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:#555555">${escapeHtml(subtitle)}</p>` : ""}<div style="font-size:14px;line-height:1.7;color:#333333;overflow-wrap:anywhere">${bodyHtml}</div>${ctaText && safeCta ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:28px"><tr><td align="center"><a class="eg-luxury-cta" href="${escapeHtml(safeCta)}" style="display:inline-block;max-width:100%;box-sizing:border-box;background:#0a0a0a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:15px 28px;border-radius:14px;overflow-wrap:anywhere">${escapeHtml(ctaText)} &rarr;</a></td></tr></table>` : ""}</td></tr>
<tr><td class="eg-luxury-footer" style="padding:0 32px 28px"><div style="border-top:1px solid #eeeeee;padding-top:20px;text-align:center">${footerNotes ? `<p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#777777">${escapeHtml(footerNotes)}</p>` : ""}<p style="margin:0;color:#999999;font-size:11px;line-height:1.6">Message officiel de <strong>${escapeHtml(companyName)}</strong><br>Envoyé via l'infrastructure sécurisée ElooGo.</p></div></td></tr></table></td></tr></table></body></html>`;
}
const detailBox = "background:#fafafa;border:1px solid #eeeeee;border-radius:16px;padding:20px;margin-bottom:20px";
const labelStyle = "font-size:13px;color:#777777;padding:6px 0";
const valueStyle = "font-size:14px;font-weight:700;color:#0a0a0a;padding:6px 0";
function detailRow(label: string, value: string) { return `<tr><td style="${labelStyle}">${escapeHtml(label)}</td><td align="right" style="${valueStyle}">${escapeHtml(value)}</td></tr>`; }
export const sendTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ email: z.string().email(), role: z.string(), roleLabel: z.string().optional(), token: z.string().min(1), origin: z.string().url(), tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: allowed, error: permissionError } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (permissionError || !allowed) throw new Error("forbidden");
    const { data: invitation, error: inviteError } = await db.rpc("get_invitation_by_token_hash", { p_token_hash: await sha(data.token) });
    if (inviteError || !invitation || invitation.accepted_at || !invitation.expires_at || new Date(invitation.expires_at).getTime() <= Date.now() || invitation.email.toLowerCase() !== data.email.toLowerCase()) throw new Error("invitation_invalid");
    const brand = await getCompanyBrand(data.tenantId);
    const inviteUrl = `${trustedAppOrigin()}/invite#${encodeURIComponent(data.token)}`;
    const displayRole = invitation.role;
    const html = buildLuxuryTemplate({ companyName: brand.name, logoUrl: brand.logo, badgeText: "Invitation d'équipe", title: `Rejoignez l'équipe de ${brand.name}`,
      subtitle: "Vous êtes invité à rejoindre l'espace de votre entreprise pour collaborer avec votre équipe.",
      bodyHtml: `<div style="${detailBox}"><table role="presentation" width="100%">${detailRow("Rôle attribué", displayRole)}${detailRow("Compte destinataire", data.email)}</table></div><p style="margin:0 0 16px">Votre accès aux outils et aux modules de <strong>${escapeHtml(brand.name)}</strong> sera défini par les permissions de votre rôle.</p><p style="margin:0;color:#777777;font-size:12px">Si le bouton ne s'ouvre pas, utilisez ce lien :<br><a href="${escapeHtml(inviteUrl)}" style="color:#ec4899;word-break:break-all">${escapeHtml(inviteUrl)}</a></p>`,
      ctaText: "Accepter l'invitation", ctaUrl: inviteUrl, footerNotes: `Invitation émise par un administrateur de ${brand.name}. Si elle ne vous est pas destinée, vous pouvez l'ignorer.` });
    return sendEmail({ to: data.email, subject: `${brand.name} — Invitation à rejoindre l'équipe (${displayRole})`, html, senderName: brand.name, senderEmail: brand.senderEmail, replyTo: brand.email });
  });
export const sendOrderConfirmation = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(1), origin: z.string().url() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: o } = await db.from("orders").select("*, tenant:tenants(id, name, slug, phone, email, currency)").eq("tracking_token", data.token).maybeSingle();
    if (!o) return { ok: false, reason: "order_not_found" };
    const { data: customer } = await db.from("customers").select("email, name").eq("id", o.customer_id).maybeSingle();
    const customerEmail = customer?.email || o.customer_email;
    if (!customerEmail || !customerEmail.includes("@")) return { ok: false, reason: "no_customer_email" };
    const brand = await getCompanyBrand(o.tenant_id);
    const trackUrl = `${trustedAppOrigin()}/track/${encodeURIComponent(o.tracking_token)}`;
    const items = (o.items ?? []) as { name: string; qty: number; price?: number }[];
    const itemsRowsHtml = items.map(i => `<tr><td style="padding:10px 0;border-bottom:1px solid #eeeeee;font-size:13px"><strong>${i.qty}×</strong> ${escapeHtml(i.name)}</td><td align="right" style="padding:10px 0;border-bottom:1px solid #eeeeee;font-size:13px;font-weight:600">${i.price ? `${(i.price * i.qty).toLocaleString("fr-FR")} ${escapeHtml(brand.currency)}` : "—"}</td></tr>`).join("");
    const paymentPending = o.payment_status !== "paid" && ["card", "mobile_money"].includes(o.payment_method ?? "");
    const paymentLabel = paymentPending ? (o.payment_method === "mobile_money" ? "Mobile Money — paiement à finaliser" : "Carte bancaire — paiement à finaliser") : o.payment_status === "paid" ? (o.payment_method === "mobile_money" ? "Mobile Money — confirmé" : o.payment_method === "card" ? "Carte bancaire — confirmé" : "Règlement confirmé") : "À régler à la livraison / au comptoir";
    const html = buildLuxuryTemplate({ companyName: brand.name, logoUrl: brand.logo, badgeText: `Commande #${o.number}`, title: o.payment_status === "paid" ? "Votre paiement est confirmé" : "Merci pour votre commande !",
      subtitle: paymentPending ? "Votre commande est enregistrée. Finalisez le paiement pour permettre sa prise en charge." : o.payment_status === "paid" ? "Le règlement de votre commande est confirmé. Conservez cet e-mail comme justificatif." : "Votre commande a bien été reçue. Consultez son suivi pour connaître les prochaines étapes.",
      bodyHtml: `<div style="${detailBox}"><table role="presentation" width="100%">${itemsRowsHtml}${detailRow(o.payment_status === "paid" ? "Total réglé" : "Total à régler", `${Number(o.total).toLocaleString("fr-FR")} ${brand.currency}`)}${detailRow("Moyen de paiement", paymentLabel)}</table></div>${o.delivery_address ? `<div style="${detailBox}"><span style="color:#777777">Adresse de livraison</span><br><strong>${escapeHtml(o.delivery_address)}</strong></div>` : ""}<p style="margin:0;color:#777777;font-size:13px">Retrouvez les prochaines étapes de préparation et de livraison sur votre page de suivi dédiée.</p>`,
      ctaText: paymentPending ? "Reprendre mon paiement" : "Suivre ma commande en direct", ctaUrl: trackUrl, footerNotes: `Pour toute question concernant votre commande, contactez directement ${brand.name}${brand.phone ? ` au ${brand.phone}` : ""}.` });
    return sendEmail({ to: customerEmail, subject: o.payment_status === "paid" ? `${brand.name} — Paiement confirmé / reçu de la commande #${o.number}` : `${brand.name} — Confirmation de votre commande #${o.number}`, html, senderName: brand.name, senderEmail: brand.senderEmail, replyTo: brand.email });
  });
export const sendSchoolTuitionReceipt = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ parentEmail: z.string().email(), studentName: z.string(), termLabel: z.string(), amount: z.number(), receiptNo: z.string(), tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const brand = await getCompanyBrand(data.tenantId);
    const html = buildLuxuryTemplate({ companyName: brand.name, logoUrl: brand.logo, badgeText: "Reçu de scolarité", title: "Votre paiement de scolarité est enregistré", subtitle: `Le versement pour l'élève ${data.studentName} a été enregistré avec succès.`,
      bodyHtml: `<div style="${detailBox}"><table role="presentation" width="100%">${detailRow("N° de reçu", data.receiptNo)}${detailRow("Élève / Étudiant", data.studentName)}${detailRow("Objet du règlement", data.termLabel)}${detailRow("Montant encaissé", `${data.amount.toLocaleString("fr-FR")} ${brand.currency}`)}</table></div><p style="margin:0">Ce reçu récapitule le règlement enregistré auprès de <strong>${escapeHtml(brand.name)}</strong>. Pour toute question, contactez le service de comptabilité de l'établissement.</p>`, footerNotes: `Service comptabilité et scolarité de ${brand.name}. Conservez cet email comme justificatif.` });
    return sendEmail({ to: data.parentEmail, subject: `${brand.name} — Reçu officiel de paiement : ${data.studentName} (${data.receiptNo})`, html, senderName: brand.name, senderEmail: brand.senderEmail, replyTo: brand.email });
  });
export const sendPayoutNotification = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ email: z.string().email(), amount: z.number(), currency: z.string(), method: z.string(), destination: z.string(), status: z.enum(["approved", "rejected", "paid"]), tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const brand = await getCompanyBrand(data.tenantId);
    const statusLabel = data.status === "paid" ? "Virement envoyé avec succès" : data.status === "approved" ? "Demande validée" : "Demande refusée";
    const html = buildLuxuryTemplate({ companyName: "ElooGo Finance", badgeText: "Opération financière", title: `Reversement de vos fonds : ${statusLabel}`, subtitle: `Mise à jour concernant votre demande de retrait pour l'établissement ${brand.name}.`,
      bodyHtml: `<div style="${detailBox}"><table role="presentation" width="100%">${detailRow("Montant", `${data.amount.toLocaleString("fr-FR")} ${data.currency}`)}${detailRow("Moyen", data.method)}${detailRow("Destination", data.destination)}${detailRow("Statut", statusLabel)}</table></div><p style="margin:0">${data.status === "paid" ? "Le virement a été envoyé. Le délai de réception dépend de votre établissement financier." : data.status === "approved" ? "Votre demande a été validée. Une nouvelle notification vous informera de l'envoi du virement." : "Votre demande n'a pas été approuvée. Consultez votre espace financier pour connaître les informations disponibles."}</p>`, footerNotes: "Notification du service financier ElooGo. Conservez ce récapitulatif pour votre suivi comptable." });
    return sendEmail({ to: data.email, subject: `ElooGo Finance — Reversement de ${data.amount.toLocaleString("fr-FR")} ${data.currency} (${statusLabel})`, html, senderName: "ElooGo Finance" });
  });
export const sendContactNotification = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ tenantEmail: z.string().email(), senderName: z.string(), senderPhone: z.string().optional(), senderEmail: z.string().email().optional().or(z.literal("")), message: z.string(), tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const brand = await getCompanyBrand(data.tenantId);
    const html = buildLuxuryTemplate({ companyName: brand.name, logoUrl: brand.logo, badgeText: "Nouveau message client", title: `Message de ${data.senderName}`, subtitle: "Un nouveau message a été reçu depuis le formulaire de contact de votre site.",
      bodyHtml: `<div style="${detailBox}">${data.senderPhone ? `<strong>Téléphone :</strong> ${escapeHtml(data.senderPhone)}<br>` : ""}${data.senderEmail ? `<strong>Email :</strong> ${escapeHtml(data.senderEmail)}<br>` : ""}</div><div style="${detailBox};white-space:normal">${escapeHtml(data.message).replace(/\n/g, "<br>")}</div>`, footerNotes: `Message adressé à ${brand.name}. Répondez directement au client à l'aide des coordonnées indiquées.` });
    return sendEmail({ to: data.tenantEmail, subject: `${brand.name} — Nouveau message de ${data.senderName}`, html, senderName: brand.name, senderEmail: brand.senderEmail, replyTo: brand.email });
  });
