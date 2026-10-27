export type NotificationEmailInput = {
  companyName: string;
  recipientName?: string | null;
  title: string;
  body: string;
  actionUrl: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  eventKey?: string;
  locale?: string | null;
};

export function escapeNotificationHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function localizeNotificationStatusText(value: string, locale = "fr"): string {
  let text = value.replace(/_/g, " ");
  const english = locale.toLowerCase().startsWith("en");
  const replacements: Array<[RegExp, string]> = english
    ? [
        [/Nouvelle commande reçue/gi, "New order received"],
        [/Votre commande a bien été reçue/gi, "Your order has been received"],
        [/Une livraison vous a été assignée/gi, "A delivery has been assigned to you"],
        [/Mise à jour de votre livraison/gi, "Delivery update"],
        [/Livraison réattribuée/gi, "Delivery reassigned"],
        [/Livraison assignée/gi, "Delivery assigned"],
        [/Paiement de la commande #/gi, "Payment for order #"],
        [/Paiement confirmé/gi, "Payment confirmed"],
        [/Paiement non finalisé/gi, "Payment not completed"],
        [/Commande annulée/gi, "Order cancelled"],
        [/Votre commande #/gi, "Your order #"],
        [/Commande #/gi, "Order #"],
        [/Le statut de votre commande #/gi, "The status of your order #"],
        [/Statut du paiement\s*:/gi, "Payment status:"],
        [/Le paiement de votre commande #/gi, "The payment for your order #"],
        [/a bien été enregistrée\./gi, "has been placed."],
        [/a été confirmé\./gi, "has been confirmed."],
        [/n['’]a pas abouti/gi, "failed"],
        [/est désormais\s*:/gi, "is now:"],
        [/En cours de livraison/gi, "Out for delivery"],
        [/En préparation/gi, "Preparing"],
        [/En attente/gi, "Pending"],
        [/Prête?/gi, "Ready"],
        [/Livrée?/gi, "Delivered"],
        [/Reçue?/gi, "Received"],
        [/Terminée?/gi, "Completed"],
        [/Annulée?/gi, "Cancelled"],
        [/Confirmée?/gi, "Confirmed"],
        [/Échoué(?:e)?/gi, "Failed"],
        [/\bready\b/gi, "Ready"],
        [/\bpreparing\b/gi, "Preparing"],
        [/\bout for delivery\b/gi, "Out for delivery"],
        [/\bdelivered\b/gi, "Delivered"],
        [/\breceived\b/gi, "Received"],
        [/\bconfirmed\b/gi, "Completed"],
        [/\bcancelled|canceled\b/gi, "Cancelled"],
        [/\bpending\b/gi, "Pending"],
        [/\bconfirmed\b/gi, "Confirmed"],
        [/\bfailed\b/gi, "Failed"],
      ]
    : [
        [/\bnew order received\b/gi, "Nouvelle commande reçue"],
        [/\byour order #/gi, "Votre commande #"],
        [/\border #/gi, "Commande #"],
        [/\bpayment confirmed\b/gi, "Paiement confirmé"],
        [/\bpayment not completed\b/gi, "Paiement non finalisé"],
        [/\bpreparing\b/gi, "En préparation"],
        [/\bout for delivery\b/gi, "En cours de livraison"],
        [/\bready\b/gi, "Prête"],
        [/\bdelivered\b/gi, "Livrée"],
        [/\breceived\b/gi, "Reçue"],
        [/\bcompleted\b/gi, "Terminée"],
        [/\bcancelled|canceled\b/gi, "Annulée"],
        [/\bpending\b/gi, "En attente"],
        [/\bconfirmed\b/gi, "Confirmée"],
        [/\bfailed\b/gi, "Échoué"],
      ];
  for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);
  return text;
}

export function safeNotificationPath(value: string): string | null {
  if (/^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(value)) return value;
  if (/^\/app\/[a-z0-9-]+\/(messages|chat-clients)\?conversation=[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) return value;
  if (/^\/admin(?:\/[a-z0-9_-]+)*$/.test(value)) return value;
  if (/^\/support(?:\/[a-z0-9_-]+)*$/.test(value)) return value;
  if (/^\/s\/[a-z0-9-]+$/.test(value)) return value;
  if (/^\/track\/[a-f0-9]{32}$/.test(value)) return value;
  return null;
}

function getCategoryBadge(eventKey?: string, locale = "fr"): string {
  const isEn = locale.toLowerCase().startsWith("en");
  if (!eventKey) return isEn ? "Notification" : "Notification";
  const key = eventKey.toLowerCase();
  if (key.includes("order") || key.includes("commande")) return isEn ? "Order update" : "Commande";
  if (key.includes("delivery") || key.includes("livraison")) return isEn ? "Delivery update" : "Livraison";
  if (key.includes("payment") || key.includes("paiement") || key.includes("invoice") || key.includes("facture")) return isEn ? "Payment" : "Paiement";
  if (key.includes("security") || key.includes("auth") || key.includes("login")) return isEn ? "Security" : "Sécurité";
  if (key.includes("team") || key.includes("member")) return isEn ? "Team" : "Équipe";
  return isEn ? "Official notification" : "Notification";
}

export function buildNotificationEmail(input: NotificationEmailInput) {
  const companyName = input.companyName.replace(/[<>\r\n"]/g, " ").trim().slice(0, 90) || "ElooGo";
  const safeCompany = escapeNotificationHtml(companyName);
  const locale = input.locale?.toLowerCase().startsWith("en") ? "en" : "fr";
  const localizedTitle = localizeNotificationStatusText(input.title, locale);
  const localizedBody = localizeNotificationStatusText(input.body, locale);
  const safeTitle = escapeNotificationHtml(localizedTitle.slice(0, 140));
  const safeBody = escapeNotificationHtml(localizedBody.slice(0, 500)).replace(/\r?\n/g, "<br>");
  const safeRecipient = escapeNotificationHtml((input.recipientName || "").trim().slice(0, 120));
  const path = safeNotificationPath(input.actionUrl);
  const url = path ? `https://eloogo.app${path}` : "https://eloogo.app";

  const cta = locale === "en"
    ? (path?.startsWith("/track/") ? "Track my order" : path?.startsWith("/s/") ? "Visit website" : "Open my ElooGo workspace")
    : (path?.startsWith("/track/") ? "Suivre ma commande" : path?.startsWith("/s/") ? "Visiter le site" : "Ouvrir mon espace ElooGo");

  const rawLogo = input.logoUrl || "";
  const logoUrl = /^https:\/\//i.test(rawLogo) ? rawLogo.replace(/[\"<>\s]/g, "") : "";
  const accentColor = "#ec4899";
  const isElooGoBrand = companyName.toLowerCase().includes("eloogo");
  const badgeLabel = getCategoryBadge(input.eventKey, locale);

  const greeting = locale === "en"
    ? (safeRecipient ? `Hello ${safeRecipient},` : "Hello,")
    : (safeRecipient ? `Bonjour ${safeRecipient},` : "Bonjour,");

  const footer = locale === "en"
    ? (input.eventKey?.startsWith("customer.")
        ? "This email confirms an action related to your order or request. Keep it to access your live tracking."
        : "You received this notification because notifications are enabled in your ElooGo workspace.")
    : (input.eventKey?.startsWith("customer.")
        ? "Cet email confirme une action liée à votre commande ou demande. Conservez-le pour retrouver facilement votre suivi."
        : "Vous recevez cette notification parce que les notifications sont activées dans votre espace ElooGo.");

  const disclaimer = locale === "en"
    ? "Message sent through ElooGo\x27s secure infrastructure.<br>If you did not expect this message, you can safely ignore it."
    : "Message envoyé via l\x27infrastructure sécurisée ElooGo.<br>Vous n\x27êtes pas à l\x27origine de cette action ? Ignorez simplement cet email.";

  const html = `<!doctype html>
<html lang="${locale}" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${safeTitle}</title>
<style type="text/css">
body{margin:0!important;padding:0!important;width:100%!important;background:#ffffff}
table{border-collapse:collapse}
img{border:0;max-width:100%;height:auto}
@media screen and (max-width:480px){
  .eg-email-outer{padding:16px 8px!important}
  .eg-email-card{border-radius:18px!important}
  .eg-email-header{padding:22px 20px!important}
  .eg-email-body-pad{padding:28px 20px 20px!important}
  .eg-email-title{font-size:22px!important;line-height:1.25!important}
  .eg-email-box{padding:16px 14px!important;font-size:14px!important}
  .eg-email-cta{display:block!important;box-sizing:border-box!important;width:100%!important;text-align:center!important;padding:14px 16px!important}
  .eg-email-footer{padding:20px 16px!important}
}
</style>
</head>
<body style="margin:0;padding:0;width:100%;background:#ffffff;font-family:'Helvetica Neue',Arial,sans-serif;color:#0a0a0a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eg-email-outer" style="width:100%;background:#ffffff;padding:32px 12px">
<tr><td align="center" style="padding:0">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eg-email-card" style="width:100%;max-width:520px;background:#ffffff;border:1px solid #eeeeee;border-radius:24px;overflow:hidden">
<!-- HEADER -->
<tr>
<td class="eg-email-header" style="background:#0a0a0a;padding:26px 32px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
<tr>
<td style="vertical-align:middle">
${
  isElooGoBrand
    ? `<span style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-.5px">Eloo<span style="color:${accentColor}">Go</span></span>`
    : logoUrl
      ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="vertical-align:middle;padding-right:12px"><img src="${escapeNotificationHtml(logoUrl)}" alt="${safeCompany}" style="display:block;max-height:38px;max-width:140px;border-radius:8px;object-fit:contain"></td><td style="vertical-align:middle"><span style="color:#ffffff;font-size:16px;font-weight:700">${safeCompany}</span></td></tr></table>`
      : `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td><span style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-.5px">Eloo<span style="color:${accentColor}">Go</span></span><br><span style="display:inline-block;margin-top:5px;color:#d1d5db;font-size:12px;font-weight:600">${safeCompany}</span></td></tr></table>`
}
</td>
<td align="right" style="vertical-align:middle">
${
  badgeLabel
    ? `<span style="display:inline-block;padding:4px 10px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);border-radius:12px;color:#f3f4f6;font-size:11px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase">${escapeNotificationHtml(badgeLabel)}</span>`
    : ""
}
</td>
</tr>
</table>
</td>
</tr>

<!-- MAIN CONTENT -->
<tr>
<td class="eg-email-body-pad" style="padding:36px 32px 8px">
${
  badgeLabel
    ? `<p style="margin:0 0 8px;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:${accentColor};font-weight:700">${escapeNotificationHtml(badgeLabel)}</p>`
    : ""
}
<h1 class="eg-email-title" style="margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:800;color:#0a0a0a;letter-spacing:-.5px;overflow-wrap:anywhere">${safeTitle}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#555555">${greeting}</p>

<!-- HIGHLIGHTED CONTENT BOX -->
<div class="eg-email-box" style="padding:18px 20px;background:#fafafa;border:1px solid #eeeeee;border-radius:16px;color:#1a1a1a;font-size:15px;line-height:1.7;overflow-wrap:anywhere">
${safeBody}
</div>

<!-- CTA INDICATOR -->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:520px;margin-top:28px;margin-bottom:6px">
<tr>
<td align="center">
<a class="eg-email-cta" href="${url}" style="display:inline-block;max-width:100%;box-sizing:border-box;padding:14px 32px;background:#0a0a0a;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;letter-spacing:-.2px;border-radius:14px;overflow-wrap:anywhere">${cta} &nbsp;↉</a>
</td>
</tr>
</table>

<!-- REASSURANCE NOTE =->
<p style="margin:24px 0 0;color:#777777;font-size:13px;line-height:1.6">${escapeNotificationHtml(footer)}</p>
</td>
</tr>

<!-- FOOTER -->
<tr>
<td class="eg-email-footer" style="padding:24px 32px 28px">
<div style="border-top:1px solid #eeeeee;padding-top:20px;font-size:12px;line-height:1.6;color:#999999;text-align:center">
${disclaimer}<br>
ElooGo — l'espace numérique de votre entreprise · <a href="https://eloogo.app" style="color:#999999;text-decoration:underline">eloogo.app</a>
</div>
</td>
</tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = `${companyName}\n\n${badgeLabel.toUpperCase()}\n${localizedTitle}\n\n${greeting}\n\n${localizedBody}\n\n${cta}: ${url}\n\n${footer}\n\nElooGo — eloogo.app`;
  return { html, text, url, cta, subject: `${companyName} · ${input.title.slice(0, 120)}` };
}
