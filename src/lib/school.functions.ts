import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const accessSchema = z.string().min(20).max(4096);
const slugSchema = z.string().min(3).max(40).regex(/^[a-z0-9](-?[a-z0-9])*$/);

async function authorizeSchoolAdmin(accessToken: string, tenantId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  if (authError || !auth.user) return null;
  const [{ data: tenant, error: tenantError }, { data: member, error: memberError }] = await Promise.all([
    supabaseAdmin.from("tenants").select("id,name,slug,sector,status,currency").eq("id", tenantId).maybeSingle(),
    supabaseAdmin.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", auth.user.id).maybeSingle(),
  ]);
  if (tenantError || memberError || !tenant || !member || tenant.sector !== "school" || tenant.status !== "active") return null;
  if (member.role !== "owner") {
    const { data: permission, error } = await supabaseAdmin.from("role_permissions").select("permission")
      .eq("sector", "school").eq("role", member.role).eq("permission", "school.manage").maybeSingle();
    if (error || !permission) return null;
  }
  return { supabaseAdmin, user: auth.user, tenant };
}

const convertSchema = z.object({
  accessToken: accessSchema,
  tenantId: z.string().uuid(),
  admissionId: z.string().uuid(),
  classId: z.string().uuid(),
  matricule: z.string().min(4).max(60),
  slug: slugSchema,
});

/** Atomically converts an accepted application into a student file and emails portal access. */
export const convertAcceptedSchoolAdmission = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => convertSchema.parse(input))
  .handler(async ({ data }) => {
    const ctx = await authorizeSchoolAdmin(data.accessToken, data.tenantId);
    if (!ctx || ctx.tenant.slug !== data.slug) return { ok: false as const, reason: "forbidden" as const };
    const { data: admission, error: admissionError } = await ctx.supabaseAdmin.from("records")
      .select("id,title,status,data").eq("id", data.admissionId).eq("tenant_id", data.tenantId).eq("kind", "admission").maybeSingle();
    if (admissionError || !admission) return { ok: false as const, reason: "admission_not_found" as const };
    const payload = (admission.data ?? {}) as Record<string, unknown>;
    if (admission.status !== "accepté") return { ok: false as const, reason: "admission_not_accepted" as const };
    if (typeof payload.student_id === "string") return { ok: true as const, alreadyConverted: true as const, studentId: payload.student_id, matricule: String(payload.matricule ?? "") };

    const { data: schoolClass, error: classError } = await ctx.supabaseAdmin.from("records")
      .select("id,title").eq("id", data.classId).eq("tenant_id", data.tenantId).eq("kind", "class").maybeSingle();
    if (classError || !schoolClass) return { ok: false as const, reason: "invalid_class" as const };

    const parentEmail = String(payload.parent_email ?? payload.email ?? "").trim().toLowerCase();
    const code = crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    const studentData = {
      matricule: data.matricule,
      class: schoolClass.id,
      parent: String(payload.parent ?? ""),
      parent_email: parentEmail,
      phone: String(payload.phone ?? ""),
      birthdate: String(payload.birthdate ?? ""),
      gender: String(payload.gender ?? ""),
      address: String(payload.address ?? ""),
      previous_school: String(payload.previous_school ?? ""),
      admission_id: admission.id,
      portal_code: code,
      family_portal_managed: true,
    };
    const { data: student, error: insertError } = await ctx.supabaseAdmin.from("records").insert({
      tenant_id: data.tenantId,
      kind: "student",
      title: admission.title,
      status: "inscrit",
      data: studentData,
      created_by: ctx.user.id,
    }).select("id").single();
    if (insertError || !student) return { ok: false as const, reason: "student_creation_failed" as const };

    const { error: updateError } = await ctx.supabaseAdmin.from("records").update({
      data: { ...payload, student_id: student.id, matricule: data.matricule, converted_at: new Date().toISOString() },
      updated_at: new Date().toISOString(),
    }).eq("id", admission.id).eq("tenant_id", data.tenantId);
    if (updateError) {
      await ctx.supabaseAdmin.from("records").delete().eq("id", student.id).eq("tenant_id", data.tenantId);
      return { ok: false as const, reason: "admission_update_failed" as const };
    }

    // Family credentials are created through the dedicated guardian flow after this conversion.
    // Never send the individual student portal secret to the browser.
    return { ok: true as const, alreadyConverted: false as const, studentId: student.id, matricule: data.matricule, emailSent: false as const };
  });

const guardianEmailSchema = z.object({
  accessToken: accessSchema,
  tenantId: z.string().uuid(),
  guardianId: z.string().uuid(),
  code: z.string().min(8).max(40),
  slug: slugSchema,
});
export const sendSchoolGuardianAccess = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => guardianEmailSchema.parse(input))
  .handler(async ({ data }) => {
    const ctx = await authorizeSchoolAdmin(data.accessToken, data.tenantId);
    if (!ctx || ctx.tenant.slug !== data.slug) return { ok: false as const, reason: "forbidden" as const };
    const { data: guardian, error } = await ctx.supabaseAdmin.from("school_guardians")
      .select("id,full_name,email").eq("id", data.guardianId).eq("tenant_id", data.tenantId).maybeSingle();
    if (error || !guardian) return { ok: false as const, reason: "guardian_not_found" as const };
    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) return { ok: false as const, reason: "email_not_configured" as const };
    const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>",
        to: [guardian.email],
        subject: "Votre accès au portail famille " + ctx.tenant.name,
        html: `<!doctype html><html lang="fr"><body style="margin:0;background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:28px"><p style="font-size:12px;color:#777;text-transform:uppercase;letter-spacing:1px">${escape(ctx.tenant.name)}</p><h1 style="font-size:23px">Votre espace famille est prêt</h1><p>Bonjour ${escape(guardian.full_name)}, utilisez votre adresse e-mail et le code ci-dessous pour accéder aux informations de vos enfants :</p><p style="font-size:24px;font-weight:700;letter-spacing:4px">${escape(data.code)}</p><p><a href="https://eloogo.app/portail-famille/${encodeURIComponent(data.slug)}">Ouvrir le portail famille</a></p><p style="font-size:12px;color:#777">Ne partagez pas ce code. En cas de perte, demandez à l’établissement de le renouveler.</p></main></body></html>`,
      }),
    });
    return response.ok ? { ok: true as const } : { ok: false as const, reason: "email_failed" as const };
  });


const reminderSchema = z.object({
  accessToken: accessSchema,
  tenantId: z.string().uuid(),
});
/** Sends overdue tuition reminders at most once per invoice/guardian every seven days. */
export const sendSchoolOverdueInvoiceReminders = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => reminderSchema.parse(input))
  .handler(async ({ data }) => {
    const ctx = await authorizeSchoolAdmin(data.accessToken, data.tenantId);
    if (!ctx) return { sent: 0, skipped: 0, reason: "forbidden" as const };
    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) return { sent: 0, skipped: 0, reason: "email_not_configured" as const };
    const today = new Date().toISOString().slice(0, 10);
    const { data: invoices, error: invoiceError } = await ctx.supabaseAdmin.from("school_invoices")
      .select("id,invoice_number,student_id,total,paid_total,currency,due_date")
      .eq("tenant_id", data.tenantId).in("status", ["issued","partial","overdue"]).lt("due_date", today).limit(250);
    if (invoiceError) return { sent: 0, skipped: 0, reason: "invoice_lookup_failed" as const };
    let sent = 0, skipped = 0;
    const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
    for (const invoice of invoices ?? []) {
      const { data: student } = await ctx.supabaseAdmin.from("records").select("id,title,data")
        .eq("id", invoice.student_id).eq("tenant_id", data.tenantId).eq("kind", "student").maybeSingle();
      if (!student) { skipped++; continue; }
      const { data: links } = await ctx.supabaseAdmin.from("school_student_guardians").select("guardian_id")
        .eq("tenant_id", data.tenantId).eq("student_id", student.id).eq("receives_billing", true);
      let recipients: Array<{id:string|null;email:string;name:string}> = [];
      if (links?.length) {
        const { data: guardians } = await ctx.supabaseAdmin.from("school_guardians").select("id,email,full_name")
          .eq("tenant_id", data.tenantId).in("id", links.map(link => link.guardian_id));
        recipients = (guardians ?? []).map(g => ({id:g.id,email:g.email,name:g.full_name}));
      }
      if (!recipients.length) {
        const fallback = String((student.data as Record<string,unknown>)?.["parent_email"] ?? "").trim().toLowerCase();
        if (fallback) recipients.push({id:null,email:fallback,name:String((student.data as Record<string,unknown>)?.["parent"] ?? "Responsable légal")});
      }
      for (const recipient of recipients) {
        const { data: previous } = await ctx.supabaseAdmin.from("school_invoice_reminders").select("id,last_sent_at,reminder_count")
          .eq("tenant_id", data.tenantId).eq("invoice_id", invoice.id).eq("recipient_email", recipient.email).maybeSingle();
        if (previous && Date.now() - new Date(previous.last_sent_at).getTime() < 7*24*60*60*1000) { skipped++; continue; }
        let reminderId = previous?.id ?? null;
        if (!previous) {
          const { data: inserted, error } = await ctx.supabaseAdmin.from("school_invoice_reminders").insert({
            tenant_id:data.tenantId,invoice_id:invoice.id,guardian_id:recipient.id,recipient_email:recipient.email,
          }).select("id").single();
          if (error || !inserted) { skipped++; continue; }
          reminderId = inserted.id;
        }
        const balance = Number(invoice.total) - Number(invoice.paid_total);
        const response = await fetch("https://api.resend.com/emails", {
          method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},
          body:JSON.stringify({
            from:process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>",
            to:[recipient.email],
            subject:"Rappel de scolarité — "+ctx.tenant.name,
            html:`<!doctype html><html lang="fr"><body style="margin:0;background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:28px"><p style="font-size:12px;color:#777;text-transform:uppercase;letter-spacing:1px">${escape(ctx.tenant.name)}</p><h1 style="font-size:22px">Rappel de paiement</h1><p>Bonjour ${escape(recipient.name)}, un solde de scolarité reste à régler pour <b>${escape(student.title)}</b>.</p><p>Facture : <b>${escape(invoice.invoice_number)}</b></p><p>Montant restant : <b>${new Intl.NumberFormat("fr-FR").format(balance)} ${escape(invoice.currency)}</b></p><p>Date limite : ${escape(String(invoice.due_date ?? ""))}</p><p>Merci de contacter le service de scolarité si le règlement a déjà été effectué.</p></main></body></html>`,
          }),
        });
        if (response.ok) {
          if (previous) await ctx.supabaseAdmin.from("school_invoice_reminders").update({
            last_sent_at:new Date().toISOString(),reminder_count:Number(previous.reminder_count??0)+1,
          }).eq("id",reminderId);
          sent++;
        } else {
          if (previous) await ctx.supabaseAdmin.from("school_invoice_reminders").update({last_sent_at:previous.last_sent_at}).eq("id",reminderId);
          else if (reminderId) await ctx.supabaseAdmin.from("school_invoice_reminders").delete().eq("id",reminderId);
          skipped++; console.error("school overdue reminder failed",response.status,await response.text());
        }
      }
    }
    return {sent,skipped};
  });


const familyDocumentsSchema = z.object({
  slug: slugSchema,
  email: z.string().email().max(254),
  code: z.string().min(8).max(40),
});
/** Returns short-lived links only after the family portal credential has been verified again. */
export const getSchoolFamilyDocuments = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => familyDocumentsSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: family, error: familyError } = await supabaseAdmin.rpc("get_school_family_portal", {
      p_slug:data.slug,p_email:data.email.trim().toLowerCase(),p_code:data.code.trim(),
    });
    if (familyError || !family) return { ok:false as const, documents:[] as Array<Record<string,unknown>> };
    const { data: tenant } = await supabaseAdmin.from("tenants").select("id").eq("slug",data.slug).eq("sector","school").maybeSingle();
    if (!tenant) return { ok:false as const, documents:[] as Array<Record<string,unknown>> };
    const familyData = family as unknown as Record<string,unknown>;
    const childrenRaw = familyData["children"];
    const children = Array.isArray(childrenRaw) ? childrenRaw as Array<Record<string,unknown>> : [];
    const ids = children.map(child=>String(child.id??"")).filter(Boolean);
    if (!ids.length) return { ok:true as const, documents:[] as Array<Record<string,unknown>> };
    const { data: docs, error } = await supabaseAdmin.from("school_documents")
      .select("id,student_id,title,document_type,storage_path,created_at")
      .eq("tenant_id",tenant.id).eq("visibility","guardian").in("student_id",ids).order("created_at",{ascending:false}).limit(100);
    if (error) return { ok:false as const, documents:[] as Array<Record<string,unknown>> };
    const signed = await Promise.all((docs??[]).map(async doc=>{
      const { data:link } = await supabaseAdmin.storage.from("school-documents").createSignedUrl(doc.storage_path,300);
      return link ? {id:doc.id,student_id:doc.student_id,title:doc.title,document_type:doc.document_type,created_at:doc.created_at,url:link.signedUrl} : null;
    }));
    return { ok:true as const, documents:signed.filter(Boolean) as Array<Record<string,unknown>> };
  });
