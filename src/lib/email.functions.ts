import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Emails transactionnels professionnels via Resend pour ElooGo.
 * Nécessite RESEND_API_KEY (et EMAIL_FROM sur un domaine vérifié ou no-reply@eloogo.app).
 * Sans clé, retourne { sent: false, reason: "not_configured" } de façon propre et non-bloquante.
 */
async function send(to: string, subject: string, html: string) {
  const key = process.env["RESEND_API_KEY"];
  if (!key) {
    console.warn("[Email] RESEND_API_KEY manquante, envoi simulé ignoré.");
    return { sent: false as const, reason: "not_configured" };
  }
  const from = process.env["EMAIL_FROM"] ?? "ElooGo <no-reply@eloogo.app>";
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    if (!r.ok) {
      console.error("[Email Resend Error]", r.status, await r.text());
      return { sent: false as const, reason: "provider_error" };
    }
    return { sent: true as const };
  } catch (err) {
    console.error("[Email Network Error]", err);
    return { sent: false as const, reason: "network_error" };
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Template de base ultra-pro, responsive sur tous les clients mails (Gmail, Apple Mail, Outlook).
 */
function emailWrapper(params: {
  title: string;
  badge?: string;
  badgeColor?: string;
  tenantName?: string;
  tenantLogo?: string;
  body: string;
  ctaText?: string;
  ctaUrl?: string;
}) {
  const { title, badge, badgeColor = "#0f766e", tenantName, tenantLogo, body, ctaText, ctaUrl } = params;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 580px; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
          <!-- Top bar -->
          <tr>
            <td style="padding: 24px 32px; border-bottom: 1px solid #f1f5f9; background-color: #ffffff;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="left">
                    ${
                      tenantLogo
                        ? `<img src="${esc(tenantLogo)}" alt="${esc(tenantName || "Logo")}" height="36" style="max-height: 36px; max-width: 140px; object-fit: contain; display: block;" />`
                        : `<span style="font-size: 20px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: -0.02em;">${esc(tenantName || "ElooGo")}</span>`
                    }
                  </td>
                  <td align="right">
                    <span style="font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: 0.05em; text-transform: uppercase;">Propulsé par Eloo<span style="color: #ec4899;">Go</span></span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 32px;">
              ${
                badge
                  ? `<div style="display: inline-block; padding: 4px 12px; background-color: ${badgeColor}15; color: ${badgeColor}; border-radius: 9999px; font-size: 12px; font-weight: 700; margin-bottom: 16px; text-transform: uppercase; letter-spacing: 0.05em;">${esc(badge)}</div>`
                  : ""
              }
              <h1 style="margin: 0 0 16px; font-size: 22px; font-weight: 800; color: #0f172a; line-height: 1.3;">
                ${esc(title)}
              </h1>
              
              <div style="font-size: 14px; line-height: 1.6; color: #334155;">
                ${body}
              </div>

              ${
                ctaText && ctaUrl
                  ? `
                  <div style="margin-top: 32px; text-align: center;">
                    <a href="${esc(ctaUrl)}" style="display: inline-block; background-color: #0f172a; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 14px 28px; border-radius: 9999px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                      ${esc(ctaText)} →
                    </a>
                  </div>
                  `
                  : ""
              }
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 24px 32px; background-color: #f8fafc; border-top: 1px solid #f1f5f9; text-align: center;">
              <p style="margin: 0 0 8px; font-size: 12px; font-weight: 600; color: #475569;">
                ${esc(tenantName || "ElooGo")}
              </p>
              <p style="margin: 0; font-size: 11px; color: #94a3b8; line-height: 1.4;">
                Ceci est une notification automatique. Merci de ne pas y répondre directement.<br>
                ElooGo — Plateforme numérique des entreprises et établissements.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * 1. Notification du propriétaire de la plateforme lors d'un message de contact.
 */
export const notifyContactMessage = createServerFn({ method: "POST" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: m } = await supabaseAdmin
    .from("contact_messages")
    .select("*")
    .gt("created_at", new Date(Date.now() - 60_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!m) return { sent: false, reason: "none" };
  const owner = process.env["OWNER_EMAIL"] ?? "webgestion455@gmail.com";

  return send(
    owner,
    `Nouveau message : ${m.topic ?? "contact"}`,
    emailWrapper({
      title: `Message de ${m.name}`,
      badge: "Nouveau message",
      badgeColor: "#3b82f6",
      body: `
        <p><strong>Email :</strong> <a href="mailto:${esc(m.email)}">${esc(m.email)}</a></p>
        ${m.phone ? `<p><strong>Téléphone :</strong> ${esc(m.phone)}</p>` : ""}
        <div style="background-color: #f1f5f9; border-radius: 8px; padding: 16px; margin-top: 12px;">
          ${esc(m.message).replace(/\n/g, "<br>")}
        </div>
      `,
    })
  );
});

/**
 * 2. Invitation d'un membre d'équipe (Personnel école, serveur restaurant, employé, gestionnaire).
 */
export const sendTeamInvite = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      email: z.string().email(),
      role: z.string(),
      roleLabel: z.string(),
      token: z.string().min(8),
      origin: z.string().url(),
      tenantId: z.string().uuid(),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: tenant } = await supabaseAdmin
      .from("tenants")
      .select("name, logo_url, sector")
      .eq("id", data.tenantId)
      .single();

    const tenantName = tenant?.name || "Votre entreprise";
    const inviteUrl = `${new URL(data.origin).origin}/invite/${data.token}`;

    const subject = `Invitation à rejoindre l'équipe de ${tenantName}`;
    const body = `
      <p>Bonjour,</p>
      <p>Vous avez été invité(e) à rejoindre l'espace de gestion de <strong>${esc(tenantName)}</strong> sur la plateforme ElooGo.</p>
      <div style="background-color: #f1f5f9; border-radius: 8px; padding: 16px; margin: 20px 0;">
        <p style="margin: 0 0 6px;"><strong>Établissement :</strong> ${esc(tenantName)}</p>
        <p style="margin: 0;"><strong>Rôle attribué :</strong> <span style="display: inline-block; background-color: #e2e8f0; padding: 2px 8px; border-radius: 4px; font-weight: 600;">${esc(data.roleLabel)}</span></p>
      </div>
      <p>Cliquez sur le bouton ci-dessous pour accepter l'invitation et configurer votre mot de passe :</p>
    `;

    return send(
      data.email,
      subject,
      emailWrapper({
        title: `Rejoignez l'équipe ${tenantName}`,
        badge: "Invitation Collaborateur",
        badgeColor: "#6366f1",
        tenantName,
        tenantLogo: tenant?.logo_url ?? undefined,
        body,
        ctaText: "Accepter l'invitation",
        ctaUrl: inviteUrl,
      })
    );
  });

/**
 * 3. Confirmation de commande & Reçu d'achat pour les clients (Restaurant & Commerce).
 */
export const sendOrderConfirmation = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      token: z.string().min(8).max(100),
      origin: z.string().url(),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: o } = await supabaseAdmin
      .from("orders")
      .select("id, number, total, customer_name, customer_phone, delivery_address, items, payment_method, payment_status, customer_id, created_at, tenants(name, logo_url, currency)")
      .eq("tracking_token", data.token)
      .maybeSingle();

    if (!o) return { sent: false, reason: "none" };

    const { data: c } = o.customer_id
      ? await supabaseAdmin.from("customers").select("email").eq("id", o.customer_id).maybeSingle()
      : { data: null };

    if (!c?.email) return { sent: false, reason: "no_email" };

    const t = o.tenants as unknown as { name: string; logo_url?: string; currency: string };
    const trackingLink = `${new URL(data.origin).origin}/track/${data.token}`;
    const itemsList = Array.isArray(o.items) ? o.items : [];

    const itemsHtml = itemsList
      .map(
        (i: any) => `
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">${esc(i.name || "Article")}</td>
          <td align="center" style="padding: 8px 0; border-bottom: 1px solid #e2e8f0; color: #64748b;">${i.qty || 1}</td>
          <td align="right" style="padding: 8px 0; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${Number(i.price * (i.qty || 1)).toLocaleString("fr-FR")} ${t.currency}</td>
        </tr>
      `
      )
      .join("");

    const body = `
      <p>Bonjour <strong>${esc(o.customer_name || "Client")}</strong>,</p>
      <p>Nous vous confirmons la bonne réception de votre commande <strong>#${o.number}</strong> auprès de <strong>${esc(t.name)}</strong>.</p>
      
      <table width="100%" cellpadding="0" cellspacing="0" style="margin: 20px 0; font-size: 13px;">
        <thead>
          <tr style="color: #64748b; font-size: 11px; text-transform: uppercase;">
            <th align="left" style="padding-bottom: 8px;">Article</th>
            <th align="center" style="padding-bottom: 8px;">Qté</th>
            <th align="right" style="padding-bottom: 8px;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="2" style="padding-top: 12px; font-weight: 700; font-size: 15px;">TOTAL RÉGLÉ</td>
            <td align="right" style="padding-top: 12px; font-weight: 800; font-size: 16px; color: #0f766e;">
              ${Number(o.total).toLocaleString("fr-FR")} ${t.currency}
            </td>
          </tr>
        </tfoot>
      </table>

      ${o.delivery_address ? `<p style="font-size: 12px; color: #64748b;">📍 <strong>Adresse de livraison :</strong> ${esc(o.delivery_address)}</p>` : ""}
      <p style="font-size: 12px; color: #64748b;">💳 <strong>Mode de paiement :</strong> ${esc(o.payment_method || "En ligne")} · <span style="color: #059669; font-weight: 600;">Confirmé</span></p>
    `;

    return send(
      c.email,
      `Confirmation de commande #${o.number} — ${t.name}`,
      emailWrapper({
        title: `Merci pour votre commande #${o.number}`,
        badge: "Commande Confirmée",
        badgeColor: "#059669",
        tenantName: t.name,
        tenantLogo: t.logo_url,
        body,
        ctaText: "Suivre ma commande en direct",
        ctaUrl: trackingLink,
      })
    );
  });

/**
 * 4. Confirmation de paiement de scolarité & Reçu officiel pour Écoles (Maternelle à Université).
 */
export const sendSchoolTuitionReceipt = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      email: z.string().email(),
      parentName: z.string().optional(),
      studentName: z.string().min(1),
      studentMatricule: z.string().optional(),
      schoolClass: z.string().min(1),
      term: z.string().optional(),
      amount: z.number().positive(),
      receiptNumber: z.string().min(1),
      paymentMethod: z.string(),
      tenantId: z.string().uuid(),
      origin: z.string().url(),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: tenant } = await supabaseAdmin
      .from("tenants")
      .select("name, logo_url, currency")
      .eq("id", data.tenantId)
      .single();

    const schoolName = tenant?.name || "Établissement Scolaire";
    const currency = tenant?.currency || "XOF";
    const formattedAmount = `${data.amount.toLocaleString("fr-FR")} ${currency}`;

    const body = `
      <p>Bonjour ${esc(data.parentName || "Parent d'élève")},</p>
      <p>Nous accusons réception du paiement des frais scolaires pour l'élève <strong>${esc(data.studentName)}</strong> au sein de <strong>${esc(schoolName)}</strong>.</p>
      
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0; font-size: 13px;">
        <table width="100%" cellpadding="4" cellspacing="0">
          <tr><td style="color: #64748b;">N° Reçu officiel :</td><td align="right"><strong>${esc(data.receiptNumber)}</strong></td></tr>
          <tr><td style="color: #64748b;">Élève :</td><td align="right"><strong>${esc(data.studentName)}</strong></td></tr>
          ${data.studentMatricule ? `<tr><td style="color: #64748b;">Matricule :</td><td align="right">${esc(data.studentMatricule)}</td></tr>` : ""}
          <tr><td style="color: #64748b;">Classe / Niveau :</td><td align="right">${esc(data.schoolClass)}</td></tr>
          ${data.term ? `<tr><td style="color: #64748b;">Motif / Tranche :</td><td align="right">${esc(data.term)}</td></tr>` : ""}
          <tr><td style="color: #64748b;">Mode de règlement :</td><td align="right">${esc(data.paymentMethod)}</td></tr>
          <tr style="border-top: 1px solid #cbd5e1;"><td style="font-weight: 700; padding-top: 8px;">Montant encaissé :</td><td align="right" style="font-weight: 800; font-size: 15px; color: #0f766e; padding-top: 8px;">${formattedAmount}</td></tr>
        </table>
      </div>

      <p style="font-size: 12px; color: #64748b;">Ce document fait office de quittance officielle de versement. Vous pouvez le conserver pour vos archives comptables et d'inscription.</p>
    `;

    return send(
      data.email,
      `Reçu de paiement de scolarité #${data.receiptNumber} — ${schoolName}`,
      emailWrapper({
        title: `Paiement de scolarité enregistré`,
        badge: "Reçu Officiel Scolarité",
        badgeColor: "#0d9488",
        tenantName: schoolName,
        tenantLogo: tenant?.logo_url ?? undefined,
        body,
      })
    );
  });

/**
 * 5. Notification de reversement (Payout) envoyée au dirigeant de l'entreprise.
 */
export const sendPayoutNotification = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      email: z.string().email(),
      tenantName: z.string(),
      amount: z.number().positive(),
      currency: z.string(),
      status: z.enum(["approved", "completed", "rejected"]),
      transferRef: z.string().optional(),
      reason: z.string().optional(),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const isSuccess = data.status === "completed" || data.status === "approved";
    const formattedAmount = `${data.amount.toLocaleString("fr-FR")} ${data.currency}`;

    const subject = isSuccess
      ? `Reversement de ${formattedAmount} confirmé — ${data.tenantName}`
      : `Mise à jour concernant votre demande de reversement — ${data.tenantName}`;

    const body = isSuccess
      ? `
        <p>Bonjour,</p>
        <p>Nous vous informons que votre demande de reversement d'un montant de <strong>${formattedAmount}</strong> pour <strong>${esc(data.tenantName)}</strong> a été validée et transmise sur vos coordonnées bancaires / Mobile Money.</p>
        ${data.transferRef ? `<p><strong>Référence de transaction :</strong> <code>${esc(data.transferRef)}</code></p>` : ""}
        <p>Le délai d'apparition sur votre compte dépend de votre opérateur (instantané pour Mobile Money, 24 à 48h ouvrées pour virement bancaire).</p>
      `
      : `
        <p>Bonjour,</p>
        <p>Votre demande de reversement de <strong>${formattedAmount}</strong> n'a pas pu être exécutée pour la raison suivante :</p>
        <div style="background-color: #fee2e2; border-radius: 8px; padding: 12px; color: #991b1b; margin: 16px 0;">
          ${esc(data.reason || "Informations de coordonnées invalides ou vérification de sécurité en cours.")}
        </div>
        <p>Veuillez vérifier vos coordonnées dans votre onglet Finance ou contacter le support.</p>
      `;

    return send(
      data.email,
      subject,
      emailWrapper({
        title: isSuccess ? "Reversement validé avec succès" : "Demande de reversement rejetée",
        badge: isSuccess ? "Paiement envoyé" : "Action requise",
        badgeColor: isSuccess ? "#059669" : "#dc2626",
        tenantName: data.tenantName,
        body,
      })
    );
  });
