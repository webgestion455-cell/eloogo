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

    let emailSent = false;
    if (parentEmail && process.env["RESEND_API_KEY"]) {
      const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env["RESEND_API_KEY"], "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>",
          to: [parentEmail],
          subject: "Admission confirmée — accès au portail scolaire",
          html: `<!doctype html><html lang="fr"><body style="margin:0;background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><main style="max-width:560px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:28px"><p style="font-size:12px;color:#777;text-transform:uppercase;letter-spacing:1px">${escape(ctx.tenant.name)}</p><h1 style="font-size:23px">Admission confirmée</h1><p>Le dossier de <b>${escape(admission.title)}</b> est maintenant créé.</p><p>Matricule : <b>${escape(data.matricule)}</b></p><p>Code d’accès familial / élève : <b style="letter-spacing:2px">${code}</b></p><p><a href="https://eloogo.app/portail-famille/${encodeURIComponent(data.slug)}">Accéder au portail famille</a></p><p style="font-size:12px;color:#777">Conservez ce code en lieu sûr. Vous pourrez ensuite suivre les informations scolaires depuis votre espace.</p></main></body></html>`,
        }),
      });
      emailSent = response.ok;
      if (!response.ok) console.error("school admission email failed", response.status, await response.text());
    }
    return { ok: true as const, alreadyConverted: false as const, studentId: student.id, matricule: data.matricule, emailSent };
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
