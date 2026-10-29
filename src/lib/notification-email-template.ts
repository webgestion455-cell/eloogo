import { buildNotificationEmail as buildContent, escapeNotificationHtml } from "./notification-email-content";
import type { NotificationEmailInput } from "./notification-email-content";
export { escapeNotificationHtml, localizeNotificationStatusText, safeNotificationPath } from "./notification-email-content";
export type { NotificationEmailInput } from "./notification-email-content";
/** Preserve event localization and safe actions; tenant notifications lead with their own identity. */
export function buildNotificationEmail(input: NotificationEmailInput) {
  const result = buildContent(input);
  const company = input.companyName.replace(/[<>\r\n"]/g, " ").trim().slice(0, 90) || "ElooGo";
  const safeCompany = escapeNotificationHtml(company);
  let html = result.html.replace("<!-- REASSURANCE NOTE =->", "<!-- REASSURANCE NOTE -->").replace("↉", "→");
  if (!/^eloogo(?: finance)?$/i.test(company)) {
    const initials = escapeNotificationHtml(company.split(/\s+/).map(w => w[0] ?? "").slice(0, 2).join("").toUpperCase());
    let logo = "";
    try { const parsed = new URL(input.logoUrl || ""); if (parsed.protocol === "https:") logo = parsed.toString(); } catch { /* Initials are used when no valid company logo exists. */ }
    const mark = logo ? `<img src="${escapeNotificationHtml(logo)}" alt="${safeCompany}" style="display:block;max-height:44px;max-width:100px;object-fit:contain;border-radius:8px">` : `<table role="presentation" cellspacing="0" cellpadding="0"><tr><td align="center" style="width:44px;height:44px;background:#ec4899;color:#ffffff;border-radius:12px;font-size:17px;font-weight:800">${initials}</td></tr></table>`;
    const header = `<tr><td class="eg-email-header" style="background:#0a0a0a;padding:26px 32px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="vertical-align:middle;width:1%;padding-right:14px">${mark}</td><td style="vertical-align:middle;color:#ffffff;font-size:22px;line-height:1.3;font-weight:800;overflow-wrap:anywhere">${safeCompany}</td></tr></table></td></tr>`;
    html = html.replace(/<!-- HEADER -->[\s\S]*?<!-- MAIN CONTENT -->/, `<!-- HEADER -->${header}\n<!-- MAIN CONTENT -->`);
  }
  return { ...result, html };
}
