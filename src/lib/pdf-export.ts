/**
 * Utilitaires universels d'export PDF et de génération de reçus officiels pour ElooGo.
 * Fonctionne 100% côté client sans aucune dépendance lourde, génère un document vectoriel net
 * prêt à être imprimé ou sauvegardé en PDF via la boîte de dialogue native du navigateur.
 */

export interface ReceiptItem {
  label: string;
  qty?: number;
  unitPrice?: number;
  total: number;
}

export interface OfficialReceiptData {
  type: "school" | "purchase" | "general";
  receiptNumber: string;
  date: string;
  tenantName: string;
  tenantLogo?: string;
  tenantPhone?: string;
  tenantEmail?: string;
  tenantAddress?: string;
  tenantCurrency?: string;
  // Spécifique École (Maternelle, Primaire, Collège, Lycée, Université)
  studentName?: string;
  studentMatricule?: string;
  schoolClass?: string;
  schoolLevel?: "maternelle" | "primaire" | "college" | "lycee" | "universite" | string;
  academicYear?: string;
  term?: string; // Trimestre / Semestre / Tranche
  // Spécifique Client / Commande
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  orderNumber?: number | string;
  // Données financières
  items: ReceiptItem[];
  subtotal?: number;
  discount?: number;
  tax?: number;
  total: number;
  amountPaid: number;
  balanceDue?: number;
  paymentStatus?: string;
  paymentMethod: string; // Mobile Money, Carte bancaire, Espèces, Virement
  transactionRef?: string;
  notes?: string;
}

export function formatMoneyFr(amount: number, currency: string = "XOF"): string {
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: currency || "XOF",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString("fr-FR")} ${currency}`;
  }
}

/**
 * Imprime ou enregistre en PDF un reçu officiel parfaitement stylé (École, Restaurant, Commerce, etc.)
 */
export function printOfficialReceipt(data: OfficialReceiptData) {
  const currency = data.tenantCurrency || "XOF";
  const formattedTotal = formatMoneyFr(data.total, currency);
  const formattedPaid = formatMoneyFr(data.amountPaid, currency);
  const balanceDue = data.balanceDue ?? Math.max(0, data.total - data.amountPaid);
  const formattedBalance = balanceDue > 0 ? formatMoneyFr(balanceDue, currency) : null;
  const isPaid = data.amountPaid > 0 && balanceDue <= 0;
  const isPartial = data.amountPaid > 0 && !isPaid;
  const isCancelled = data.paymentStatus === "cancelled";
  const isFailed = data.paymentStatus === "failed";
  const isOnlinePending = !isPaid && !isCancelled && !isFailed && /mobile money|carte bancaire/i.test(data.paymentMethod);
  const paymentLabel = isPaid
    ? "RÈGLEMENT CONFIRMÉ"
    : isCancelled
    ? "PAIEMENT ANNULÉ"
    : isFailed
    ? "PAIEMENT REFUSÉ"
    : isPartial
    ? "PARTIELLEMENT RÉGLÉ"
    : isOnlinePending
    ? "PAIEMENT EN ATTENTE"
    : "NON RÉGLÉ — DOCUMENT INFORMATIF";
  const paymentColor = isPaid ? "#059669" : isPartial || isOnlinePending ? "#b45309" : "#b91c1c";

  const isSchool = data.type === "school";
  const title = isSchool
    ? "REÇU OFFICIEL DE SCOLARITÉ"
    : isCancelled
    ? "COMMANDE ANNULÉE — RÉCAPITULATIF"
    : data.type === "purchase"
    ? isPaid ? "REÇU D'ACHAT / FACTURETTE" : "RÉCAPITULATIF DE COMMANDE"
    : isPaid ? "REÇU DE PAIEMENT" : "RÉCAPITULATIF DE PAIEMENT";

  const subtitle = isSchool
    ? (data.academicYear ? `Année académique ${data.academicYear}` : "Frais de scolarité & formation")
    : isCancelled
    ? "Commande annulée — aucun paiement confirmé"
    : isPaid ? "Justificatif de règlement confirmé" : "Document informatif — ne constitue pas une preuve de paiement";

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>${data.receiptNumber} - ${data.tenantName}</title>
  <style>
    @page { size: A4; margin: 15mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111827; background: #fff; margin: 0; padding: 24px; font-size: 13px; line-height: 1.5; }
    .receipt-container { max-width: 780px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 32px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    @media print {
      body { padding: 0; }
      .receipt-container { border: none; box-shadow: none; padding: 0; max-width: 100%; }
      .no-print { display: none !important; }
    }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 20px; margin-bottom: 24px; gap: 20px; }
    .brand-logo { max-height: 64px; max-width: 180px; object-fit: contain; }
    .tenant-name { font-size: 22px; font-weight: 800; color: #111827; margin: 0 0 4px; text-transform: uppercase; letter-spacing: -0.02em; }
    .tenant-meta { font-size: 11px; color: #4b5563; line-height: 1.4; }
    .receipt-badge-box { text-align: right; }
    .doc-title { font-size: 18px; font-weight: 800; color: #0f766e; margin: 0 0 6px; letter-spacing: 0.05em; text-transform: uppercase; }
    .doc-meta { font-size: 12px; color: #374151; font-weight: 500; }
    .status-stamp { display: inline-block; margin-top: 8px; border: 2px solid #059669; color: #059669; padding: 4px 12px; border-radius: 6px; font-weight: 800; text-transform: uppercase; font-size: 13px; letter-spacing: 0.1em; transform: rotate(-2deg); }
    
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; background: #f9fafb; border: 1px solid #f3f4f6; border-radius: 8px; padding: 16px; margin-bottom: 24px; }
    .meta-col h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; margin: 0 0 8px; font-weight: 700; }
    .meta-row { display: flex; justify-content: space-between; margin-bottom: 4px; font-size: 12px; }
    .meta-row .label { color: #4b5563; }
    .meta-row .value { font-weight: 600; color: #111827; text-align: right; }

    table.items-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
    table.items-table th { background: #111827; color: #ffffff; text-align: left; padding: 10px 14px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
    table.items-table th.text-right { text-align: right; }
    table.items-table td { padding: 12px 14px; border-bottom: 1px solid #e5e7eb; font-size: 12px; }
    table.items-table tr:last-child td { border-bottom: 2px solid #111827; }
    
    .summary-box { display: flex; justify-content: flex-end; margin-bottom: 30px; }
    .summary-table { width: 320px; }
    .summary-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 12px; }
    .summary-row.total { font-size: 16px; font-weight: 800; border-top: 2px solid #111827; border-bottom: 2px solid #111827; padding: 10px 0; margin-top: 6px; color: #111827; }
    .summary-row.paid { color: #059669; font-weight: 700; }
    .summary-row.balance { color: #dc2626; font-weight: 700; }

    .signatures-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 40px; padding-top: 20px; }
    .signature-card { border: 1px dashed #d1d5db; border-radius: 8px; padding: 16px; min-height: 110px; display: flex; flex-direction: column; justify-content: space-between; text-align: center; }
    .signature-title { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #4b5563; }
    .signature-space { font-size: 10px; color: #9ca3af; margin-top: auto; }

    .footer { text-align: center; border-top: 1px solid #e5e7eb; padding-top: 16px; margin-top: 32px; font-size: 10px; color: #6b7280; line-height: 1.5; }
    .btn-bar { display: flex; justify-content: flex-end; gap: 12px; margin-bottom: 20px; }
    .btn { background: #0f766e; color: #fff; padding: 10px 20px; border-radius: 8px; font-weight: 600; text-decoration: none; border: none; cursor: pointer; font-size: 13px; }
    .btn:hover { background: #115e59; }
  </style>
</head>
<body>
  <div class="no-print btn-bar">
    <button class="btn" onclick="window.print()">🖨️ Imprimer / Enregistrer en PDF</button>
  </div>
  <div class="receipt-container">
    <div class="header">
      <div>
        ${data.tenantLogo ? `<img src="${data.tenantLogo}" alt="${data.tenantName}" class="brand-logo" />` : ""}
        <h1 class="tenant-name">${data.tenantName}</h1>
        <div class="tenant-meta">
          ${data.tenantAddress ? `<div>📍 ${data.tenantAddress}</div>` : ""}
          ${data.tenantPhone ? `<div>📞 ${data.tenantPhone}</div>` : ""}
          ${data.tenantEmail ? `<div>✉️ ${data.tenantEmail}</div>` : ""}
        </div>
      </div>
      <div class="receipt-badge-box">
        <div class="doc-title">${title}</div>
        <div class="doc-meta"><strong>N° :</strong> ${data.receiptNumber}</div>
        <div class="doc-meta"><strong>Date :</strong> ${data.date}</div>
        <div class="status-stamp" style="color: ${paymentColor}; border-color: ${paymentColor};">${paymentLabel}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="meta-col">
        <h3>${isSchool ? "Informations de l'Élève / Apprenant" : "Informations Client"}</h3>
        ${isSchool ? `
          <div class="meta-row"><span class="label">Nom complet :</span> <span class="value">${data.studentName || "—"}</span></div>
          ${data.studentMatricule ? `<div class="meta-row"><span class="label">Matricule :</span> <span class="value">${data.studentMatricule}</span></div>` : ""}
          <div class="meta-row"><span class="label">Classe / Niveau :</span> <span class="value">${data.schoolClass || data.schoolLevel || "—"}</span></div>
          ${data.term ? `<div class="meta-row"><span class="label">Tranche / Échéance :</span> <span class="value">${data.term}</span></div>` : ""}
          ${data.customerName ? `<div class="meta-row"><span class="label">Parent / Tuteur :</span> <span class="value">${data.customerName}</span></div>` : ""}
        ` : `
          <div class="meta-row"><span class="label">Nom :</span> <span class="value">${data.customerName || "Client comptant"}</span></div>
          ${data.customerPhone ? `<div class="meta-row"><span class="label">Téléphone :</span> <span class="value">${data.customerPhone}</span></div>` : ""}
          ${data.orderNumber ? `<div class="meta-row"><span class="label">Commande N° :</span> <span class="value">#${data.orderNumber}</span></div>` : ""}
        `}
      </div>
      <div class="meta-col">
        <h3>Règlement & Transaction</h3>
        <div class="meta-row"><span class="label">Mode de règlement :</span> <span class="value">${data.paymentMethod}</span></div>
        ${data.transactionRef ? `<div class="meta-row"><span class="label">Réf. transaction :</span> <span class="value">${data.transactionRef}</span></div>` : ""}
        <div class="meta-row"><span class="label">Devise :</span> <span class="value">${currency}</span></div>
        <div class="meta-row"><span class="label">Statut :</span> <span class="value" style="color: ${paymentColor};">${paymentLabel}</span></div>
      </div>
    </div>

    <table class="items-table">
      <thead>
        <tr>
          <th>Description / Désignation</th>
          <th style="width: 70px; text-align: center;">Qté</th>
          <th class="text-right" style="width: 140px;">Prix unitaire</th>
          <th class="text-right" style="width: 150px;">Montant</th>
        </tr>
      </thead>
      <tbody>
        ${data.items.map(it => `
          <tr>
            <td><strong>${it.label}</strong></td>
            <td style="text-align: center;">${it.qty ?? 1}</td>
            <td class="text-right">${it.unitPrice != null ? formatMoneyFr(it.unitPrice, currency) : "—"}</td>
            <td class="text-right"><strong>${formatMoneyFr(it.total, currency)}</strong></td>
          </tr>
        `).join("")}
      </tbody>
    </table>

    <div class="summary-box">
      <div class="summary-table">
        ${data.subtotal != null ? `
          <div class="summary-row"><span>Sous-total :</span> <span>${formatMoneyFr(data.subtotal, currency)}</span></div>
        ` : ""}
        ${data.discount ? `
          <div class="summary-row" style="color: #059669;"><span>Remise :</span> <span>-${formatMoneyFr(data.discount, currency)}</span></div>
        ` : ""}
        <div class="summary-row total">
          <span>TOTAL :</span>
          <span>${formattedTotal}</span>
        </div>
        <div class="summary-row paid">
          <span>Montant payé :</span>
          <span>${formattedPaid}</span>
        </div>
        ${formattedBalance && balanceDue > 0 ? `
          <div class="summary-row balance">
            <span>Reste à Payer :</span>
            <span>${formattedBalance}</span>
          </div>
        ` : ""}
      </div>
    </div>

    ${data.notes ? `
      <div style="background: #fffbeb; border: 1px solid #fef3c7; border-radius: 6px; padding: 12px; margin-bottom: 24px; font-size: 11px; color: #92400e;">
        <strong>Remarques :</strong> ${data.notes}
      </div>
    ` : ""}

    <div class="signatures-grid">
      <div class="signature-card">
        <div class="signature-title">${isSchool ? "Le Parent / L'Élève" : "Le Client"}</div>
        <div class="signature-space">Mention "Bon pour accord" ou signature</div>
      </div>
      <div class="signature-card">
        <div class="signature-title">${isSchool ? "Cachet & Signature de l'Intendance" : "Cachet & Signature de l'Établissement"}</div>
        <div class="signature-space" style="color: #059669; font-weight: 600;">
          [ Document authentifié par ${data.tenantName} ]
        </div>
      </div>
    </div>

    <div class="footer">
      <div>Ce reçu est délivré à titre de justificatif officiel de paiement. Document généré le ${new Date().toLocaleDateString("fr-FR")} via ElooGo.</div>
      <div>${data.tenantName} · Tous droits réservés.</div>
    </div>
  </div>
  <script>
    window.addEventListener("load", () => {
      // Optionnel : déclenchement automatique
    });
  </script>
</body>
</html>`;

  const printWindow = window.open("", "_blank");
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  }
}

/**
 * Exporte n'importe quelle table de données (Finance, Clients, Records, etc.) en un PDF vectoriel propre.
 */
export function exportTableToPdf(params: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number)[][];
  tenantName: string;
  currency?: string;
  summaryText?: string;
}) {
  const { title, subtitle, headers, rows, tenantName, currency = "XOF", summaryText } = params;

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>${title} - ${tenantName}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111827; background: #fff; margin: 0; padding: 24px; font-size: 11px; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111827; padding-bottom: 14px; margin-bottom: 18px; }
    .brand { font-size: 18px; font-weight: 800; text-transform: uppercase; }
    .title { font-size: 16px; font-weight: 700; color: #0f766e; }
    .meta { font-size: 11px; color: #6b7280; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: #111827; color: #fff; text-align: left; padding: 8px 10px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 8px 10px; border-bottom: 1px solid #e5e7eb; }
    tr:nth-child(even) { background: #f9fafb; }
    .summary-badge { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; padding: 8px 14px; border-radius: 6px; font-weight: 600; font-size: 12px; margin-bottom: 16px; display: inline-block; }
    .btn { background: #0f766e; color: #fff; padding: 8px 16px; border-radius: 6px; font-weight: 600; border: none; cursor: pointer; font-size: 12px; }
    .no-print { display: flex; justify-content: flex-end; margin-bottom: 14px; }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="btn" onclick="window.print()">🖨️ Imprimer / Enregistrer en PDF</button>
  </div>
  <div class="header">
    <div>
      <div class="brand">${tenantName}</div>
      <div class="title">${title}</div>
      ${subtitle ? `<div class="meta">${subtitle}</div>` : ""}
    </div>
    <div style="text-align: right;">
      <div class="meta">Édité le ${new Date().toLocaleDateString("fr-FR")} à ${new Date().toLocaleTimeString("fr-FR")}</div>
      <div class="meta">Total lignes : ${rows.length}</div>
    </div>
  </div>

  ${summaryText ? `<div class="summary-badge">${summaryText}</div>` : ""}

  <table>
    <thead>
      <tr>
        ${headers.map(h => `<th>${h}</th>`).join("")}
      </tr>
    </thead>
    <tbody>
      ${rows.map(r => `
        <tr>
          ${r.map(cell => `<td>${cell != null ? String(cell) : "—"}</td>`).join("")}
        </tr>
      `).join("")}
    </tbody>
  </table>

  <div style="text-align: center; color: #9ca3af; font-size: 10px; margin-top: 24px; border-top: 1px solid #f3f4f6; padding-top: 8px;">
    Export officiel généré depuis la plateforme ElooGo.
  </div>
</body>
</html>`;

  const w = window.open("", "_blank");
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}
