import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
// Privileged Supabase access is loaded only within server-side execution paths.
import { trustedAppOrigin } from "@/lib/trusted-origin.server";

type EmailPayload = {
  to: string;
  subject: string;
  html: string;
  senderName?: string;
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]!);
}

function safeHttpsUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Envoi d'emails transactionnels luxueux via Resend.
 * L'expéditeur affiche le vrai nom de l'entreprise (ex: "Restaurant Le Gourmet <no-reply@eloogo.app>")
 * ou "ElooGo" uniquement pour les communications système de la plateforme.
 */
async function sendEmail({ to, subject, html, senderName }: EmailPayload) {
  const key = process.env["RESEND_API_KEY"];
  if (!key) {
    console.warn("RESEND_API_KEY non configurée — email simulé:", { to, subject });
    return { ok: false, reason: "no_api_key" };
  }

  const fromName = (senderName ? senderName.trim() : "ElooGo").replace(/[\r\n<>"]/g, "").slice(0, 120);
  const fromAddress = process.env["EMAIL_FROM"] || "no-reply@eloogo.app";
  const from = `${fromName} <${fromAddress}>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: subject.replace(/[\r\n]/g, " ").slice(0, 250),
      html,
    }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Resend error:", json);
    return { ok: false, error: json };
  }
  return { ok: true, id: (json as { id?: string }).id };
}

/**
 * Récupère les métadonnées officielles de l'entreprise (Nom, Logo, Couleurs)
 */
async function getCompanyBrand(tenantId: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [tRes, sRes] = await Promise.all([
    db.from("tenants").select("id, name, slug, phone, email, address, city, currency, settings").eq("id", tenantId).maybeSingle(),
    db.from("sites").select("published").eq("tenant_id", tenantId).maybeSingle(),
  ]);

  const tenant = tRes.data;
  const published = sRes.data?.published as Record<string, any> | undefined;

  const companyName = tenant?.name || "Votre Établissement";
  const logo = published?.hero?.image || published?.gallery?.[0] || null;
  const primaryColor = published?.theme?.primary || "#111827";

  return {
    name: companyName,
    logo,
    primaryColor,
    phone: tenant?.phone || "",
    email: tenant?.email || "",
    address: [tenant?.address, tenant?.city].filter(Boolean).join(", "),
    currency: tenant?.currency || "XOF",
  };
}

/**
 * Template de base luxueux et universel (compatible mobile, Dark/Light mode)
 */
function buildLuxuryTemplate({
  companyName,
  logoUrl,
  badgeText,
  title,
  subtitle,
  bodyHtml,
  ctaText,
  ctaUrl,
  footerNotes,
}: {
  companyName: string;
  logoUrl?: string | null;
  badgeText?: string;
  title: string;
  subtitle?: string;
  bodyHtml: string;
  ctaText?: string;
  ctaUrl?: string;
  footerNotes?: string;
}) {
  const initials = companyName
    .split(" ")
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const safeLogoUrl = safeHttpsUrl(logoUrl);
  const safeCtaUrl = safeHttpsUrl(ctaUrl);
  return `
<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(title)}</title>
  <style type="text/css">
    body { margin:0 !important; padding:0 !important; width:100% !important; }
    table { border-collapse:collapse; }
    img { max-width:100%; height:auto; }
    @media screen and (max-width:480px) {
      .eg-luxury-outer { padding:12px 6px !important; }
      .eg-luxury-card { border-radius:14px !important; }
      .eg-luxury-header { padding:22px 16px !important; }
      .eg-luxury-content { padding:22px 16px 18px !important; }
      .eg-luxury-footer { padding:18px 14px !important; }
      .eg-luxury-title { font-size:21px !important; }
      .eg-luxury-cta { display:block !important; width:100% !important; box-sizing:border-box !important; text-align:center !important; padding:14px 12px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" class="eg-luxury-outer" style="width:100%;background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center" style="padding:0">
        <!-- Container Principal -->
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" class="eg-luxury-card" style="width:100%;max-width:580px;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 10px 25px -5px rgba(0,0,0,.05),0 8px 10px -6px rgba(0,0,0,.01);border:1px solid #f1f5f9;">
          
          <!-- En-tête Marque & Logo -->
          <tr>
            <td class="eg-luxury-header" align="center" style="padding:36px 32px 24px;background:#ffffff;border-bottom:1px solid #f1f5f9;">
              ${
                safeLogoUrl
                  ? `<img src="${escapeHtml(safeLogoUrl)}" alt="${escapeHtml(companyName)}" style="max-height: 52px; max-width: 180px; object-fit: contain; display: block;" />`
                  : `<table border="0" cellspacing="0" cellpadding="0"><tr><td align="center" style="background: #0f172a; color: #ffffff; font-weight: 800; font-size: 16px; width: 44px; height: 44px; border-radius: 12px; letter-spacing: 1px;">${escapeHtml(initials)}</td></tr></table>`
              }
              <div style="margin-top: 14px; font-size: 17px; font-weight: 700; color: #0f172a; letter-spacing: -0.2px;">
                ${escapeHtml(companyName)}
              </div>
              ${
                badgeText
                  ? `<div style="margin-top: 8px;"><span style="display: inline-block; background-color: #f1f5f9; color: #475569; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.8px; padding: 4px 12px; border-radius: 20px;">${escapeHtml(badgeText)}</span></div>`
                  : ""
              }
            </td>
          </tr>

          <!-- Contenu Principal -->
          <tr>
            <td class="eg-luxury-content" style="padding:32px 32px 24px;">
              <h1 class="eg-luxury-title" style="margin:0 0 8px;font-size:22px;font-weight:800;color:#0f172a;line-height:1.3;overflow-wrap:anywhere;">
                ${escapeHtml(title)}
              </h1>
              ${
                subtitle
                  ? `<p style="margin: 0 0 24px 0; font-size: 14px; color: #64748b; line-height: 1.5;">${escapeHtml(subtitle)}</p>`
                  : ""
              }

              <!-- Corps du message -->
              <div style="font-size: 14px; line-height: 1.6; color: #334155;">
                ${bodyHtml}
              </div>

              <!-- Bouton d'action CTA (si présent) -->
              ${
                ctaText && safeCtaUrl
                  ? `
                <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 28px; margin-bottom: 8px;">
                  <tr>
                    <td align="center">
                      <a class="eg-luxury-cta" href="${escapeHtml(safeCtaUrl)}" target="_blank" style="display:inline-block;max-width:100%;box-sizing:border-box;background-color:#0f172a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:14px 32px;border-radius:12px;overflow-wrap:anywhere;">
                        ${escapeHtml(ctaText)} &rarr;
                      </a>
                    </td>
                  </tr>
                </table>
                `
                  : ""
              }
            </td>
          </tr>

          <!-- Footer Réassurance & Signature -->
          <tr>
            <td class="eg-luxury-footer" style="padding:24px 32px;background-color:#f8fafc;border-top:1px solid #f1f5f9;text-align:center;">
              ${
                footerNotes
                  ? `<p style="margin: 0 0 10px 0; font-size: 12px; color: #64748b; line-height: 1.5;">${escapeHtml(footerNotes)}</p>`
                  : ""
              }
              <p style="margin: 0; font-size: 11px; color: #94a3b8;">
                Message officiel envoyé par <strong>${escapeHtml(companyName)}</strong> via l'infrastructure sécurisée ElooGo.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

// =========================================================================
// 1. INVITATION D'ÉQUIPE (COLLABORATEUR)
// =========================================================================

export const sendTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        email: z.string().email(),
        role: z.string(),
        roleLabel: z.string().optional(),
        token: z.string().min(1),
        origin: z.string().url(),
        tenantId: z.string().uuid(),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: allowed, error: permissionError } = await context.supabase.rpc("has_tenant_permission", {
      _tenant: data.tenantId,
      _perm: "settings.manage",
    });
    if (permissionError || !allowed) throw new Error("forbidden");

    const { data: invitation, error: inviteError } = await db.from("invitations")
      .select("email, role, tenant_id, accepted_at, expires_at")
      .eq("token", data.token)
      .eq("tenant_id", data.tenantId)
      .maybeSingle();
    if (inviteError || !invitation || invitation.accepted_at || !invitation.expires_at
      || new Date(invitation.expires_at).getTime() <= Date.now()
      || invitation.email.toLowerCase() !== data.email.toLowerCase()) {
      throw new Error("invitation_invalid");
    }

    const brand = await getCompanyBrand(data.tenantId);
    const inviteUrl = `${trustedAppOrigin()}/invite/${encodeURIComponent(data.token)}`;
    const displayRole = invitation.role;

    const html = buildLuxuryTemplate({
      companyName: brand.name,
      logoUrl: brand.logo,
      badgeText: "Invitation officielle",
      title: `Rejoignez l'équipe de ${brand.name}`,
      subtitle: `Une invitation vous a été accordée pour collaborer sur l'espace d'administration.`,
      bodyHtml: `
        <div style="background-color: #f8fafc; border-radius: 14px; padding: 18px 20px; border: 1px solid #e2e8f0; margin-bottom: 20px;">
          <table width="100%" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td style="font-size: 13px; color: #64748b;">Rôle attribué :</td>
              <td align="right" style="font-size: 14px; font-weight: 700; color: #0f172a;">${escapeHtml(displayRole)}</td>
            </tr>
            <tr>
              <td style="font-size: 13px; color: #64748b; padding-top: 8px;">Compte destinataire :</td>
              <td align="right" style="font-size: 13px; font-family: monospace; color: #0f172a; padding-top: 8px;">${escapeHtml(data.email)}</td>
            </tr>
          </table>
        </div>
        <p style="margin: 0 0 12px 0;">
          En acceptant cette invitation, vous aurez accès aux modules opérationnels et outils de gestion de <strong>${escapeHtml(brand.name)}</strong> selon les permissions de votre fonction.
        </p>
        <p style="margin: 0; font-size: 12px; color: #64748b;">
          Si vous ne pouvez pas cliquer sur le bouton ci-dessous, copiez et collez ce lien direct dans votre navigateur :<br/>
          <a href="${escapeHtml(inviteUrl)}" style="color: #2563eb; word-break: break-all;">${escapeHtml(inviteUrl)}</a>
        </p>
      `,
      ctaText: "Accepter l'invitation & Accéder à l'espace",
      ctaUrl: inviteUrl,
      footerNotes: `Cette invitation a été émise directement par un administrateur de ${brand.name}.`,
    });

    return sendEmail({
      to: data.email,
      subject: `${brand.name} — Invitation à rejoindre l'équipe (${displayRole})`,
      html,
      senderName: brand.name,
    });
  });

// =========================================================================
// 2. CONFIRMATION DE COMMANDE & TICKET CLIENT (RESTAURANT & COMMERCE)
// =========================================================================

export const sendOrderConfirmation = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        token: z.string().min(1),
        origin: z.string().url(),
      })
      .parse(d)
  )
  .handler(async ({ data }) => {
    const { data: o } = await db
      .from("orders")
      .select("*, tenant:tenants(id, name, slug, phone, email, currency)")
      .eq("tracking_token", data.token)
      .maybeSingle();

    if (!o) return { ok: false, reason: "order_not_found" };

    const { data: customer } = await db
      .from("customers")
      .select("email, name")
      .eq("id", o.customer_id)
      .maybeSingle();

    const customerEmail = customer?.email || o.customer_email;
    if (!customerEmail || !customerEmail.includes("@")) {
      return { ok: false, reason: "no_customer_email" };
    }

    const brand = await getCompanyBrand(o.tenant_id);
    const trackUrl = `${trustedAppOrigin()}/track/${encodeURIComponent(o.tracking_token)}`;
    const items = (o.items ?? []) as { name: string; qty: number; price?: number }[];

    const itemsRowsHtml = items
      .map(
        (i) => `
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; color: #1e293b;">
            <strong>${i.qty}×</strong> ${escapeHtml(i.name)}
          </td>
          <td align="right" style="padding: 10px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; font-weight: 600; color: #0f172a;">
            ${i.price ? `${(i.price * i.qty).toLocaleString("fr-FR")} ${brand.currency}` : "—"}
          </td>
        </tr>
      `
      )
      .join("");

    const paymentPending = o.payment_status !== "paid" && ["card", "mobile_money"].includes(o.payment_method ?? "");
    const paymentLabel = paymentPending
      ? (o.payment_method === "mobile_money" ? "Mobile Money — paiement à finaliser" : "Carte bancaire — paiement à finaliser")
      : o.payment_status === "paid"
        ? (o.payment_method === "mobile_money" ? "Mobile Money — confirmé" : o.payment_method === "card" ? "Carte bancaire — confirmé" : "Règlement confirmé")
        : "À régler à la livraison / au comptoir";

    const html = buildLuxuryTemplate({
      companyName: brand.name,
      logoUrl: brand.logo,
      badgeText: `Commande #${o.number}`,
      title: o.payment_status === "paid" ? "Votre paiement est confirmé" : "Merci pour votre commande !",
      subtitle: paymentPending
        ? "Votre commande est enregistrée. Finalisez le paiement pour permettre sa prise en charge."
        : o.payment_status === "paid"
          ? "Le règlement de votre commande est confirmé. Conservez cet e-mail comme justificatif."
          : "Votre commande a bien été reçue. Consultez son suivi pour connaître les prochaines étapes.",
      bodyHtml: `
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 20px;">
          ${itemsRowsHtml}
          <tr>
            <td style="padding: 12px 0 4px 0; font-size: 14px; font-weight: 700; color: #0f172a;">${paymentPending ? "Total à régler" : o.payment_status === "paid" ? "Total réglé" : "Total à régler"} :</td>
            <td align="right" style="padding: 12px 0 4px 0; font-size: 16px; font-weight: 800; color: #0f172a;">
              ${Number(o.total).toLocaleString("fr-FR")} ${brand.currency}
            </td>
          </tr>
          <tr>
            <td style="padding: 4px 0; font-size: 12px; color: #64748b;">Moyen de paiement :</td>
            <td align="right" style="padding: 4px 0; font-size: 12px; font-weight: 600; color: #475569;">
              ${paymentLabel}
            </td>
          </tr>
        </table>

        ${
          o.delivery_address
            ? `<div style="background-color: #f8fafc; border-radius: 12px; padding: 14px 16px; border: 1px solid #e2e8f0; margin-bottom: 20px; font-size: 13px;">
                <span style="color: #64748b;">Adresse de livraison :</span><br/>
                <strong style="color: #0f172a;">${escapeHtml(o.delivery_address)}</strong>
               </div>`
            : ""
        }

        <p style="margin: 0; font-size: 13px; color: #64748b;">
          Vous pouvez suivre la préparation et la position du livreur en temps réel sur votre page de suivi dédiée.
        </p>
      `,
      ctaText: paymentPending ? "Reprendre mon paiement" : "Suivre ma commande en direct",
      ctaUrl: trackUrl,
      footerNotes: `Pour toute question concernant votre commande, contactez directement ${brand.name}${brand.phone ? ` au ${brand.phone}` : ""}.`,
    });

    return sendEmail({
      to: customerEmail,
      subject: o.payment_status === "paid"
        ? `${brand.name} — Paiement confirmé / reçu de la commande #${o.number}`
        : `${brand.name} — Confirmation de votre commande #${o.number}`,
      html,
      senderName: brand.name,
    });
  });

// =========================================================================
// 3. REÇU OFFICIEL DE SCOLARITÉ & NOTIFICATION PARENTALE (ÉCOLE)
// =========================================================================

export const sendSchoolTuitionReceipt = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        parentEmail: z.string().email(),
        studentName: z.string(),
        termLabel: z.string(),
        amount: z.number(),
        receiptNo: z.string(),
        tenantId: z.string().uuid(),
      })
      .parse(d)
  )
  .handler(async ({ data }) => {
    const brand = await getCompanyBrand(data.tenantId);

    const html = buildLuxuryTemplate({
      companyName: brand.name,
      logoUrl: brand.logo,
      badgeText: "Reçu de versement officiel",
      title: "Attestation de paiement de scolarité",
      subtitle: `Le versement pour l'élève ${data.studentName} a été enregistré avec succès.`,
      bodyHtml: `
        <div style="background-color: #f8fafc; border-radius: 14px; padding: 20px; border: 1px solid #e2e8f0; margin-bottom: 20px;">
          <table width="100%" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td style="font-size: 13px; color: #64748b;">N° Reçu officiel :</td>
              <td align="right" style="font-size: 13px; font-family: monospace; font-weight: 700; color: #0f172a;">${escapeHtml(data.receiptNo)}</td>
            </tr>
            <tr>
              <td style="font-size: 13px; color: #64748b; padding-top: 8px;">Élève / Étudiant :</td>
              <td align="right" style="font-size: 14px; font-weight: 700; color: #0f172a; padding-top: 8px;">${escapeHtml(data.studentName)}</td>
            </tr>
            <tr>
              <td style="font-size: 13px; color: #64748b; padding-top: 8px;">Objet du règlement :</td>
              <td align="right" style="font-size: 13px; font-weight: 600; color: #0f172a; padding-top: 8px;">${escapeHtml(data.termLabel)}</td>
            </tr>
            <tr>
              <td style="font-size: 14px; font-weight: 700; color: #0f172a; padding-top: 12px; border-top: 1px solid #e2e8f0;">Montant encaissé :</td>
              <td align="right" style="font-size: 16px; font-weight: 800; color: #0f172a; padding-top: 12px; border-top: 1px solid #e2e8f0;">
                ${data.amount.toLocaleString("fr-FR")} ${brand.currency}
              </td>
            </tr>
          </table>
        </div>
        <p style="margin: 0; font-size: 13px; color: #475569;">
          Ce reçu numérique certifié atteste du bon règlement des frais scolaires auprès de la comptabilité de <strong>${escapeHtml(brand.name)}</strong>. Il est valable pour toutes les démarches administratives de l'année scolaire en cours.
        </p>
      `,
      footerNotes: `Service comptabilité & scolarité de ${brand.name}. Conservez cet email comme justificatif officiel.`,
    });

    return sendEmail({
      to: data.parentEmail,
      subject: `${brand.name} — Reçu officiel de paiement : ${data.studentName} (${data.receiptNo})`,
      html,
      senderName: brand.name,
    });
  });

// =========================================================================
// 4. NOTIFICATION DE VIREMENT / REVERSEMENT (FINANCE PAYOUT)
// =========================================================================

export const sendPayoutNotification = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        email: z.string().email(),
        amount: z.number(),
        currency: z.string(),
        method: z.string(),
        destination: z.string(),
        status: z.enum(["approved", "rejected", "paid"]),
        tenantId: z.string().uuid(),
      })
      .parse(d)
  )
  .handler(async ({ data }) => {
    const brand = await getCompanyBrand(data.tenantId);
    const statusLabel =
      data.status === "paid"
        ? "Virement envoyé avec succès"
        : data.status === "approved"
        ? "Demande validée"
        : "Demande refusée";

    const html = buildLuxuryTemplate({
      companyName: "ElooGo Finance",
      badgeText: "Opération Financière",
      title: `Reversement de vos fonds : ${statusLabel}`,
      subtitle: `Mise à jour concernant votre demande de retrait pour l'établissement ${brand.name}.`,
      bodyHtml: `
        <div style="background-color: #f8fafc; border-radius: 14px; padding: 20px; border: 1px solid #e2e8f0; margin-bottom: 20px;">
          <table width="100%" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td style="font-size: 13px; color: #64748b;">Montant :</td>
              <td align="right" style="font-size: 16px; font-weight: 800; color: #0f172a;">
                ${data.amount.toLocaleString("fr-FR")} ${data.currency}
              </td>
            </tr>
            <tr>
              <td style="font-size: 13px; color: #64748b; padding-top: 8px;">Moyen :</td>
              <td align="right" style="font-size: 13px; font-weight: 600; color: #0f172a; padding-top: 8px;">${escapeHtml(data.method)}</td>
            </tr>
            <tr>
              <td style="font-size: 13px; color: #64748b; padding-top: 8px;">Destination :</td>
              <td align="right" style="font-size: 13px; font-family: monospace; color: #0f172a; padding-top: 8px;">${escapeHtml(data.destination)}</td>
            </tr>
            <tr>
              <td style="font-size: 13px; color: #64748b; padding-top: 8px;">Statut :</td>
              <td align="right" style="font-size: 13px; font-weight: 700; color: #059669; padding-top: 8px;">${escapeHtml(statusLabel)}</td>
            </tr>
          </table>
        </div>
      `,
      senderName: "ElooGo Finance",
    });

    return sendEmail({
      to: data.email,
      subject: `ElooGo Finance — Reversement de ${data.amount.toLocaleString("fr-FR")} ${data.currency} (${statusLabel})`,
      html,
      senderName: "ElooGo Finance",
    });
  });

// =========================================================================
// 5. NOTIFICATION DE CONTACT CLIENT
// =========================================================================

export const sendContactNotification = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        tenantEmail: z.string().email(),
        senderName: z.string(),
        senderPhone: z.string().optional(),
        senderEmail: z.string().email().optional().or(z.literal("")),
        message: z.string(),
        tenantId: z.string().uuid(),
      })
      .parse(d)
  )
  .handler(async ({ data }) => {
    const brand = await getCompanyBrand(data.tenantId);

    const html = buildLuxuryTemplate({
      companyName: brand.name,
      logoUrl: brand.logo,
      badgeText: "Nouveau message client",
      title: `Message de ${data.senderName}`,
      subtitle: `Reçu depuis le formulaire de contact de votre site internet.`,
      bodyHtml: `
        <div style="background-color: #f8fafc; border-radius: 12px; padding: 16px; border: 1px solid #e2e8f0; margin-bottom: 16px; font-size: 13px;">
          ${data.senderPhone ? `<strong>Téléphone :</strong> ${escapeHtml(data.senderPhone)}<br/>` : ""}
          ${data.senderEmail ? `<strong>Email :</strong> ${escapeHtml(data.senderEmail)}<br/>` : ""}
        </div>
        <div style="background-color: #ffffff; border-radius: 12px; padding: 18px; border: 1px solid #e2e8f0; font-style: italic; color: #1e293b;">
          "${escapeHtml(data.message).replace(/\n/g, "<br/>")}"
        </div>
      `,
      senderName: brand.name,
    });

    return sendEmail({
      to: data.tenantEmail,
      subject: `${brand.name} — Nouveau message de ${data.senderName}`,
      html,
      senderName: brand.name,
    });
  });
