export type PublicRequestNotificationInput = {
  companyName: string;
  slug: string;
  kind: "lead" | "appointment" | "booking" | "student" | "custom_order";
  requestName: string;
  phone: string;
  date?: string;
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Build a privacy-conscious notification: sensitive request details stay in the authenticated back-office. */
export function buildPublicRequestNotification(input: PublicRequestNotificationInput) {
  const labels = {
    lead: "Nouveau contact / demande de devis",
    appointment: "Demande de rendez-vous médical",
    booking: "Demande de réservation",
    student: "Préinscription scolaire",
    custom_order: "Demande de création sur mesure",
  } as const;
  const companyName = input.companyName.replace(/[<>\r\n"]/g, " ").trim().slice(0, 90) || "ElooGo";
  const label = labels[input.kind];
  const safeCompany = escapeHtml(companyName);
  const safeName = escapeHtml(input.requestName);
  const safePhone = escapeHtml(input.phone);
  const dateLabel = input.date ? new Date(input.date).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "Non précisée";
  const safeDate = escapeHtml(dateLabel);
  const backOfficeUrl = `https://eloogo.app/app/${encodeURIComponent(input.slug)}`;
  return {
    senderName: companyName,
    subject: `${companyName} — ${label}`,
    html: `<!doctype html>
<html lang="fr"><body style="margin:0;background:#f4f6fb;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;color:#182230">
  <main style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e4e8ee;border-radius:18px;overflow:hidden">
    <header style="padding:26px 28px;background:#172554;border-top:4px solid #c6a15b;color:#fff">
      <p style="margin:0 0 8px;color:#dbeafe;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase">ElooGo · Nouvelle demande</p>
      <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:700">${safeCompany}</h1>
      <p style="margin:9px 0 0;color:#eff6ff;font-size:14px">${escapeHtml(label)}</p>
    </header>
    <section style="padding:26px 28px">
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6">Une nouvelle demande a été enregistrée depuis votre site public.</p>
      <div style="padding:16px;border:1px solid #e6eaf0;border-radius:12px;background:#fafbfc">
        <p style="margin:0 0 10px;font-size:13px;color:#667085">Nom du demandeur</p>
        <p style="margin:0 0 16px;font-size:16px;font-weight:700">${safeName}</p>
        <p style="margin:0 0 8px;font-size:13px;color:#667085">Téléphone</p>
        <p style="margin:0 0 16px;font-size:15px;font-weight:600">${safePhone}</p>
        <p style="margin:0 0 8px;font-size:13px;color:#667085">Date souhaitée</p>
        <p style="margin:0;font-size:15px;font-weight:600">${safeDate}</p>
      </div>
      <p style="margin:20px 0;color:#475467;font-size:13px;line-height:1.6">Pour protéger les informations personnelles, le dossier complet est consultable uniquement dans votre back-office ElooGo.</p>
      <a href="${backOfficeUrl}" style="display:inline-block;padding:13px 18px;border-radius:10px;background:#1d4ed8;color:#fff;text-decoration:none;font-size:14px;font-weight:700">Ouvrir mon back-office</a>
    </section>
    <footer style="padding:16px 28px;border-top:1px solid #eef0f3;color:#98a2b3;font-size:11px">Notification automatique · ElooGo</footer>
  </main>
</body></html>`,
  };
}
