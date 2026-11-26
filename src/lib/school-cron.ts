import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendResendEmail } from "@/lib/resend-email.server";

function schoolEmailSender() {
  const configured = process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>";
  const match = configured.match(/^(.*?)\s*<([^>]+)>$/);
  return { name: (match?.[1] || "ElooGo").trim(), email: (match?.[2] || configured).trim() };
}
async function sendSchoolEmail(to: string, subject: string, htmlContent: string, idempotencyKey: string) {
  return sendResendEmail({ to, subject, htmlContent, sender: schoolEmailSender(), idempotencyKey });
}

/** Daily Cloudflare Cron: close expired school periods, mark overdue invoices/loans and email guardians. */
export async function runSchoolDailyMaintenance() {
  const { error: maintenanceError } = await supabaseAdmin.rpc("school_close_all_expired_years");
  if (maintenanceError) throw maintenanceError;

  const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
  // Deliver queued student and family credentials created by the normal student form.
  const now = new Date();
  const nowIso = now.toISOString();
  await supabaseAdmin.from("school_student_access_outbox")
    .update({status:"pending",next_attempt_at:nowIso})
    .eq("status","sending").lt("next_attempt_at",nowIso);
  const { data: pendingAccess, error: outboxError } = await supabaseAdmin.from("school_student_access_outbox")
    .select("*").eq("status","pending").lte("next_attempt_at",nowIso).order("created_at",{ascending:true}).limit(100);
  if (outboxError) console.error("[school-cron] student access outbox lookup failed",outboxError);
  let accessSent=0;let accessSkipped=0;
  for (const message of pendingAccess ?? []) {
    const claimUntil = new Date(Date.now()+30*60*1000).toISOString();
    const { data: claimed, error: claimError } = await supabaseAdmin.from("school_student_access_outbox")
      .update({status:"sending",next_attempt_at:claimUntil}).eq("id",message.id).eq("status","pending").select("id").maybeSingle();
    if (claimError || !claimed) continue;
    const studentCode = message.student_portal_code ?? "";
    const hasStudentCode = studentCode.length > 0;
    const delivery = await sendSchoolEmail(message.recipient_email, "Accès scolaire de " + message.student_name + " — " + message.school_name, `<!doctype html><html lang="fr"><body style="margin:0;background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:28px"><p style="font-size:12px;color:#777;text-transform:uppercase;letter-spacing:1px">${escape(message.school_name)}</p><h1 style="font-size:22px">Votre accès scolaire est prêt</h1><p>Bonjour ${escape(message.recipient_name)}, le dossier de <b>${escape(message.student_name)}</b> est disponible.</p><p>Matricule : <b>${escape(message.matricule)}</b></p>${hasStudentCode?`<p>Code du portail élève : <b style="letter-spacing:2px">${escape(studentCode)}</b></p><p><a href="https://eloogo.app/portail/${encodeURIComponent(message.school_slug)}">Ouvrir le portail élève</a></p>`:""}<p>Code du portail famille : <b style="letter-spacing:2px;font-size:20px">${escape(message.family_code)}</b></p><p><a href="https://eloogo.app/portail-famille/${encodeURIComponent(message.school_slug)}">Ouvrir le portail famille</a></p><p style="font-size:12px;color:#777">Ne partagez pas ces codes. En cas de perte, contactez le secrétariat pour les renouveler.</p></main></body></html>`, "school-student-access-" + message.id);
    if (delivery.ok) {
      await supabaseAdmin.from("school_student_access_outbox").update({
        status:"sent",sent_at:new Date().toISOString(),student_portal_code:null,family_code:"",last_error:null,
        attempts:Number(message.attempts??0)+1,next_attempt_at:new Date().toISOString(),
      }).eq("id",message.id);
      accessSent++;
    } else {
      accessSkipped++;
      const attempts=Number(message.attempts??0)+1;
      const delayMinutes=Math.min(24*60,Math.pow(2,Math.min(attempts,10))*5);
      await supabaseAdmin.from("school_student_access_outbox").update({
        status:attempts>=8 || delivery.error.includes("Delivery status is unknown") ? "failed" : "pending",attempts,
        next_attempt_at:new Date(Date.now()+delayMinutes*60*1000).toISOString(),
        last_error:delivery.error.slice(0,500),
      }).eq("id",message.id);
      console.error("[school-cron] student credential email failed",message.id,delivery.error);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data: tenants, error: tenantError } = await supabaseAdmin.from("tenants")
    .select("id,name,currency").eq("sector", "school").eq("status", "active").limit(500);
  if (tenantError) throw tenantError;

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
        const delivery = await sendSchoolEmail(email, "Rappel de scolarité — " + tenant.name, `<!doctype html><html lang="fr"><body style="margin:0;background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:28px"><p style="font-size:12px;color:#777;text-transform:uppercase;letter-spacing:1px">${escape(tenant.name)}</p><h1 style="font-size:22px">Rappel de paiement</h1><p>Bonjour ${escape(recipient.name)}, un solde de scolarité reste à régler pour <b>${escape(student.title)}</b>.</p><p>Facture : <b>${escape(invoice.invoice_number)}</b></p><p>Montant restant : <b>${new Intl.NumberFormat("fr-FR").format(balance)} ${escape(invoice.currency)}</b></p><p>Date limite : ${escape(String(invoice.due_date ?? ""))}</p><p>Si le règlement a déjà été effectué, veuillez contacter le service de scolarité.</p></main></body></html>`, "school-invoice-reminder-" + String(reminderId));
        if (delivery.ok) {
          if (previous && reminderId) await supabaseAdmin.from("school_invoice_reminders")
            .update({ last_sent_at:new Date().toISOString(), reminder_count:Number(previous.reminder_count ?? 0)+1 })
            .eq("id", reminderId);
          sent++;
        } else {
          if (delivery.error.includes("Delivery status is unknown") && reminderId) await supabaseAdmin.from("school_invoice_reminders").update({ last_sent_at: new Date().toISOString() }).eq("id", reminderId);
          else if (!previous && reminderId) await supabaseAdmin.from("school_invoice_reminders").delete().eq("id", reminderId);
          skipped++;
          console.error("[school-cron] reminder delivery failed", tenant.id, invoice.id, delivery.error);
        }
      }
    }
  }
  console.info("[school-cron] scheduled school maintenance completed", { accessSent, accessSkipped, remindersSent:sent, remindersSkipped:skipped, schools: tenants?.length ?? 0 });
  return { sent, skipped, accessSent, accessSkipped };
}
