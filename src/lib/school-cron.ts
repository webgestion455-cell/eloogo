import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Daily Cloudflare Cron: close expired school periods, mark overdue invoices/loans and email guardians. */
export async function runSchoolDailyMaintenance() {
  const { error: maintenanceError } = await supabaseAdmin.rpc("school_close_all_expired_years");
  if (maintenanceError) throw maintenanceError;

  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) {
    console.warn("[school-cron] RESEND_API_KEY is not configured; overdue statuses were updated, reminders were skipped.");
    return { sent: 0, skipped: 0, reason: "email_not_configured" as const };
  }
  const today = new Date().toISOString().slice(0, 10);
  const { data: tenants, error: tenantError } = await supabaseAdmin.from("tenants")
    .select("id,name,currency").eq("sector", "school").eq("status", "active").limit(500);
  if (tenantError) throw tenantError;

  const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
  let sent = 0;
  let skipped = 0;

  for (const tenant of tenants ?? []) {
    const { data: invoices, error: invoiceError } = await supabaseAdmin.from("school_invoices")
      .select("id,invoice_number,student_id,total,paid_total,currency,due_date")
      .eq("tenant_id", tenant.id).eq("status", "overdue").lt("due_date", today).limit(500);
    if (invoiceError) { console.error("[school-cron] invoice lookup failed", tenant.id, invoiceError); continue; }

    for (const invoice of invoices ?? []) {
      const { data: student } = await supabaseAdmin.from("records").select("id,title,data")
        .eq("id", invoice.student_id).eq("tenant_id", tenant.id).eq("kind", "student").maybeSingle();
      if (!student) { skipped++; continue; }

      const { data: links } = await supabaseAdmin.from("school_student_guardians").select("guardian_id")
        .eq("tenant_id", tenant.id).eq("student_id", student.id).eq("receives_billing", true);
      let recipients: Array<{id:string|null;email:string;name:string}> = [];
      if (links?.length) {
        const { data: guardians } = await supabaseAdmin.from("school_guardians").select("id,email,full_name")
          .eq("tenant_id", tenant.id).in("id", links.map(link => link.guardian_id));
        recipients = (guardians ?? []).map(g => ({ id:g.id, email:g.email, name:g.full_name }));
      }
      if (!recipients.length) {
        const studentData = student.data as Record<string, unknown>;
        const email = String(studentData["parent_email"] ?? "").trim().toLowerCase();
        if (email.includes("@")) recipients.push({ id:null, email, name:String(studentData["parent"] ?? "Responsable légal") });
      }

      for (const recipient of recipients) {
        const email = recipient.email.trim().toLowerCase();
        if (!email.includes("@")) { skipped++; continue; }
        const { data: previous } = await supabaseAdmin.from("school_invoice_reminders")
          .select("id,last_sent_at,reminder_count").eq("tenant_id", tenant.id)
          .eq("invoice_id", invoice.id).eq("recipient_email", email).maybeSingle();
        if (previous && Date.now() - new Date(previous.last_sent_at).getTime() < 7*24*60*60*1000) {
          skipped++; continue;
        }
        let reminderId = previous?.id ?? null;
        if (!previous) {
          const { data: inserted, error } = await supabaseAdmin.from("school_invoice_reminders").insert({
            tenant_id:tenant.id, invoice_id:invoice.id, guardian_id:recipient.id, recipient_email:email,
          }).select("id").single();
          if (error || !inserted) { skipped++; continue; }
          reminderId = inserted.id;
        }

        const balance = Number(invoice.total) - Number(invoice.paid_total);
        const response = await fetch("https://api.resend.com/emails", {
          method:"POST",
          headers:{ Authorization:"Bearer "+apiKey, "Content-Type":"application/json" },
          body:JSON.stringify({
            from:process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>",
            to:[email],
            subject:"Rappel de scolarité — "+tenant.name,
            html:`<!doctype html><html lang="fr"><body style="margin:0;background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:28px"><p style="font-size:12px;color:#777;text-transform:uppercase;letter-spacing:1px">${escape(tenant.name)}</p><h1 style="font-size:22px">Rappel de paiement</h1><p>Bonjour ${escape(recipient.name)}, un solde de scolarité reste à régler pour <b>${escape(student.title)}</b>.</p><p>Facture : <b>${escape(invoice.invoice_number)}</b></p><p>Montant restant : <b>${new Intl.NumberFormat("fr-FR").format(balance)} ${escape(invoice.currency)}</b></p><p>Date limite : ${escape(String(invoice.due_date ?? ""))}</p><p>Si le règlement a déjà été effectué, veuillez contacter le service de scolarité.</p></main></body></html>`,
          }),
        });
        if (response.ok) {
          if (previous && reminderId) await supabaseAdmin.from("school_invoice_reminders")
            .update({ last_sent_at:new Date().toISOString(), reminder_count:Number(previous.reminder_count ?? 0)+1 })
            .eq("id", reminderId);
          sent++;
        } else {
          if (!previous && reminderId) await supabaseAdmin.from("school_invoice_reminders").delete().eq("id", reminderId);
          skipped++;
          console.error("[school-cron] reminder delivery failed", tenant.id, invoice.id, response.status, await response.text());
        }
      }
    }
  }
  console.info("[school-cron] daily school maintenance completed", { sent, skipped, schools: tenants?.length ?? 0 });
  return { sent, skipped };
}
