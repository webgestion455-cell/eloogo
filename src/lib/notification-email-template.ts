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
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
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
        [/\\bready\\b/gi, "Ready"],
        [/\\bpreparing\\b/gi, "Preparing"],
        [/\\bout for delivery\\b/gi, "Out for delivery"],
        [/\\bdelivered\\b/gi, "Delivered"],
        [/\\breceived\\b/gi, "Received"],
        [/\\bcompleted\\b/gi, "Completed"],
        [/\\bcancelled|canceled\\b/gi, "Cancelled"],
        [/\\bpending\\b/gi, "Pending"],
        [/\\bconfirmed\\b/gi, "Confirmed"],
        [/\\bfailed\\b/gi, "Failed"],
      ]
    : [
        [/\\bnew order received\\b/gi, "Nouvelle commande reçue"],
        [/\\byour order #/gi, "Votre commande #"],
        [/\\border #/gi, "Commande #"],
        [/\\bpayment confirmed\\b/gi, "Paiement confirmé"],
        [/\\bpayment not completed\\b/gi, "Paiement non finalisé"],
        [/\\bpreparing\\b/gi, "En préparation"],
        [/\\bout for delivery\\b/gi, "En cours de livraison"],
        [/\\bready\\b/gi, "Prête"],
        [/\\bdelivered\\b/gi, "Livrée"],
        [/\\breceived\\b/gi, "Reçue"],
        [/\\bcompleted\\b/gi, "Terminée"],
        [/\\bcancelled|canceled\\b/gi, "Annulée"],
        [/\\bpending\\b/gi, "En attente"],
        [/\\bconfirmed\\b/gi, "Confirmée"],
        [/\\bfailed\\b/gi, "Échoué"],
      ];
  for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);
  return text;
}

export function safeNotificationPath(value: string): string | null {
  if (/^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(value)) return value;
  if (value === "/admin") return value;
  if (/^\/s\/[a-z0-9-]+$/.test(value)) return value;
  if (/^\/track\/[a-f0-9]{32}$/.test(value)) return value;
  return null;
}

export function buildNotificationEmail(input: NotificationEmailInput) {
  const companyName = input.companyName.replace(/[<>\r\n"]/g, " ").trim().slice(0, 90) || "ElooGo";
  const safeCompany = escapeNotificationHtml(companyName);
  const locale = input.locale?.toLowerCase().startsWith("en") ? "en" : "fr";
  const localizedTitle = localizeNotificationStatusText(input.title, locale);
  const localizedBody = localizeNotificationStatusText(input.body, locale);
  const safeTitle = escapeNotificationHtml(localizedTitle.slice(0, 140));
  const safeBody = escapeNotificationHtml(localizedBody.slice(0, 400)).replace(/\r?\n/g, "<br>");
  const safeRecipient = escapeNotificationHtml((input.recipientName || "").trim().slice(0, 120));
  const path = safeNotificationPath(input.actionUrl);
  const url = path ? `https://eloogo.app${path}` : "https://eloogo.app";
  const cta = locale === "en"
    ? (path?.startsWith("/track/") ? "Track my order" : path?.startsWith("/s/") ? "Visit website" : "Open my ElooGo workspace")
    : (path?.startsWith("/track/") ? "Suivre ma commande" : path?.startsWith("/s/") ? "Visiter le site" : "Ouvrir mon espace ElooGo");
  const rawLogo = input.logoUrl || "";
  const logoUrl = /^https:\/\//i.test(rawLogo) ? rawLogo.replace(/["<>\s]/g, "") : "";
  const color = "#172554";
  const initials = companyName.split(/\s+/).map((word) => word[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  const greeting = locale === "en" ? (safeRecipient ? `Hello ${safeRecipient},` : "Hello,") : (safeRecipient ? `Bonjour ${safeRecipient},` : "Bonjour,");
  const footer = locale === "en"
    ? (input.eventKey?.startsWith("customer.") ? "This email confirms an action related to your request or order. Keep it to find your tracking details." : "You received this notification because the corresponding notifications are enabled in your ElooGo workspace.")
    : (input.eventKey?.startsWith("customer.") ? "Cet email confirme une action liée à votre demande ou commande. Conservez ce message pour retrouver facilement votre suivi." : "Vous recevez cette notification parce que les notifications correspondantes sont activées dans votre espace ElooGo.");
  const html = `<!doctype html>
<html lang="${locale}" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${safeTitle}</title>
<style type="text/css">
body{margin:0!important;padding:0!important;width:100%!important}table{border-collapse:collapse}img{border:0;max-width:100%;height:auto}
@media screen and (max-width:480px){.eg-email-outer{padding:12px 6px!important}.eg-email-card{border-radius:14px!important}.eg-email-pad{padding:20px 16px!important}.eg-email-header{padding:20px 16px!important}.eg-email-title{font-size:21px!important;line-height:1.3!important}.eg-email-body{padding:15px 14px!important;font-size:15px!important}.eg-email-cta{display:block!important;box-sizing:border-box!important;width:100%!important;text-align:center!important;padding:14px 12px!important}.eg-email-footer{padding:16px 14px!important}}
</style></head>
<body style="margin:0;padding:0;width:100%;background:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#18243a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eg-email-outer" style="width:100%;background:#f4f6fb;padding:28px 12px"><tr><td align="center" style="padding:0">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eg-email-card" style="width:100%;max-width:600px;background:#fff;border:1px solid #e1e7f0;border-radius:20px;overflow:hidden">
<tr><td class="eg-email-header" style="padding:28px 30px;background:${color};border-top:4px solid #c6a15b;color:#fff">
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="vertical-align:middle;padding-right:12px">
${logoUrl ? `<img src="${escapeNotificationHtml(logoUrl)}" alt="${safeCompany}" style="display:block;max-width:54px;max-height:54px;border-radius:10px;background:#fff;padding:3px">` : `<div style="width:48px;height:48px;border-radius:13px;background:#fff;color:${color};font-size:16px;font-weight:800;text-align:center;line-height:48px">${escapeNotificationHtml(initials)}</div>`}
</td><td style="vertical-align:middle"><p style="margin:0 0 4px;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#d6e8df;font-weight:700">${locale === "en" ? "Official notification" : "Notification officielle"}</p><p style="margin:0;font-size:19px;font-weight:750;line-height:1.3">${safeCompany}</p></td></tr></table>
</td></tr>
<tr><td class="eg-email-pad" style="padding:30px"><p style="margin:0 0 18px;color:#475a53;font-size:14px;line-height:1.6">${greeting}</p>
<h1 class="eg-email-title" style="margin:0 0 14px;color:#17223b;font-size:24px;line-height:1.3;letter-spacing:-.4px;overflow-wrap:anywhere">${safeTitle}</h1>
<div class="eg-email-body" style="padding:18px 20px;background:#f7f9fc;border:1px solid #e5eaf3;border-radius:14px;color:#34473f;font-size:15px;line-height:1.75;overflow-wrap:anywhere">${safeBody}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin-top:26px"><tr><td align="center"><a class="eg-email-cta" href="${url}" style="display:inline-block;max-width:100%;box-sizing:border-box;padding:14px 24px;border-radius:11px;background:${color};color:#fff;text-decoration:none;font-size:14px;font-weight:700;overflow-wrap:anywhere">${cta} &nbsp;→</a></td></tr></table>
<p style="margin:22px 0 0;color:#687970;font-size:12px;line-height:1.65">${escapeNotificationHtml(footer)}</p></td></tr>
<tr><td class="eg-email-footer" style="padding:18px 30px;background:#f8f9fc;border-top:1px solid #e9efeb;text-align:center"><p style="margin:0;color:#84938c;font-size:11px;line-height:1.6">${locale === "en" ? "Message sent through ElooGo's secure infrastructure.<br>If you do not recognize this activity, you can ignore this message." : "Message envoyé via l'infrastructure sécurisée ElooGo.<br>Si vous ne reconnaissez pas cette activité, vous pouvez ignorer ce message."}</p><p style="margin:8px 0 0;color:#a3afa9;font-size:10px">© ElooGo · ${safeCompany}</p></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${companyName}\n\n${localizedTitle}\n\n${localizedBody}\n\n${cta}: ${url}\n\n${footer}\nElooGo`;
  return { html, text, url, cta, subject: `${companyName} · ${input.title.slice(0, 120)}` };
}
