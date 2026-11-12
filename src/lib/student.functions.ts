import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Sends a student's portal credentials to the legal guardian.
 * The server revalidates the caller, school membership, permission and the
 * student's current portal code before any email is sent.
 */
export const sendStudentPortalAccess = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    accessToken: z.string().min(20).max(4096),
    tenantId: z.string().uuid(),
    studentId: z.string().uuid(),
    slug: z.string().min(3).max(40).regex(/^[a-z0-9](-?[a-z0-9])*$/),
    code: z.string().min(6).max(40),
  }).parse(input))
  .handler(async ({ data }) => {
    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) return { ok: false as const, reason: "email_not_configured" as const };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(data.accessToken);
    if (authError || !auth.user) return { ok: false as const, reason: "unauthorized" as const };

    const [{ data: tenant, error: tenantError }, { data: member, error: memberError }, { data: student, error: studentError }] = await Promise.all([
      supabaseAdmin.from("tenants").select("id,slug,name,sector,status").eq("id", data.tenantId).maybeSingle(),
      supabaseAdmin.from("tenant_members").select("role").eq("tenant_id", data.tenantId).eq("user_id", auth.user.id).maybeSingle(),
      supabaseAdmin.from("records").select("id,title,status,data").eq("id", data.studentId).eq("tenant_id", data.tenantId).eq("kind", "student").maybeSingle(),
    ]);
    if (tenantError || memberError || studentError || !tenant || !member || !student ||
        tenant.sector !== "school" || tenant.status !== "active" || tenant.slug !== data.slug ||
        student.status !== "inscrit") {
      return { ok: false as const, reason: "forbidden" as const };
    }

    let permitted = member.role === "owner";
    if (!permitted) {
      const { data: permissions, error } = await supabaseAdmin.from("role_permissions")
        .select("permission")
        .eq("sector", "school")
        .eq("role", member.role)
        .in("permission", ["rec.student", "team.manage"]);
      if (error) return { ok: false as const, reason: "forbidden" as const };
      permitted = (permissions ?? []).length > 0;
    }
    if (!permitted) return { ok: false as const, reason: "forbidden" as const };

    const parentEmail = String((student.data as Record<string, unknown>)?.["parent_email"] ?? "").trim().toLowerCase();
    const matricule = String((student.data as Record<string, unknown>)?.["matricule"] ?? "").trim();
    if (!parentEmail || !matricule) return { ok: false as const, reason: "missing_parent_email" as const };

    // Confirm the submitted initial code is the code currently stored for this student.
    const { data: portal, error: portalError } = await supabaseAdmin.rpc("get_student_portal", {
      p_slug: data.slug,
      p_matricule: matricule,
      p_code: data.code,
    });
    if (portalError || !portal) return { ok: false as const, reason: "invalid_portal_code" as const };

    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]!);
    const schoolName = escapeHtml(tenant.name);
    const studentName = escapeHtml(student.title);
    const safeMatricule = escapeHtml(matricule);
    const safeCode = escapeHtml(data.code);
    const portalUrl = "https://eloogo.app/portail/" + encodeURIComponent(data.slug);
    const from = process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>";
    const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f7f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e8e8eb;border-radius:18px;overflow:hidden">
      <tr><td style="background:#111;padding:24px 28px;color:#fff;font-size:20px;font-weight:700">ElooGo · Portail scolaire</td></tr>
      <tr><td style="padding:30px 28px">
      <p style="margin:0 0 8px;color:#777;font-size:12px;text-transform:uppercase;letter-spacing:1.5px">Accès parent / élève</p>
      <h1 style="margin:0 0 14px;font-size:24px">Vos identifiants sont prêts</h1>
      <p style="font-size:15px;line-height:1.6;color:#555">Bonjour, l’établissement <b>${schoolName}</b> vous transmet les accès au suivi scolaire de <b>${studentName}</b>.</p>
      <table role="presentation" width="100%" style="background:#f7f7f8;border-radius:12px;padding:16px">
      <tr><td style="padding:7px 0;color:#777;font-size:12px">Matricule</td></tr><tr><td style="padding:0 0 12px;font-size:18px;font-weight:700;letter-spacing:1px">${safeMatricule}</td></tr>
      <tr><td style="padding:7px 0;color:#777;font-size:12px">Code d’accès</td></tr><tr><td style="font-size:20px;font-weight:700;letter-spacing:2px">${safeCode}</td></tr>
      </table>
      <p style="margin:22px 0 14px"><a href="${portalUrl}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px;font-weight:700">Accéder au portail scolaire</a></p>
      <p style="font-size:12px;line-height:1.6;color:#777">Conservez ces informations de manière confidentielle. Si vous n’êtes pas le responsable légal de cet élève, contactez directement l’établissement et ne partagez pas ce message.</p>
      </td></tr><tr><td style="padding:18px 28px;border-top:1px solid #eee;color:#999;font-size:11px">Message automatique envoyé par ElooGo pour le compte de ${schoolName}.</td></tr>
      </table></td></tr></table></body></html>`;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [parentEmail], subject: "Accès au portail scolaire — " + tenant.name, html }),
    });
    if (!response.ok) {
      console.error("school portal credential email failed", response.status, await response.text());
      return { ok: false as const, reason: "email_delivery_failed" as const };
    }
    return { ok: true as const };
  });


const attendanceNotificationSchema = z.object({
  accessToken: z.string().min(20).max(4096),
  tenantId: z.string().uuid(),
  classId: z.string().uuid(),
  date: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/),
  entries: z.array(z.object({
    student_id: z.string().uuid(),
    status: z.enum(["présent", "absent", "retard", "absence justifiée"]),
    reason: z.string().max(500).optional(),
  })).max(500),
});

/** Notify legal guardians once when an absence or lateness is recorded. */
export const notifySchoolAttendanceParents = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => attendanceNotificationSchema.parse(input))
  .handler(async ({ data }) => {
    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) return { sent: 0, skipped: data.entries.length, reason: "email_not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(data.accessToken);
    if (authError || !auth.user) return { sent: 0, skipped: data.entries.length, reason: "unauthorized" as const };

    const [{ data: tenant, error: tenantError }, { data: member, error: memberError }, { data: classRecord, error: classError }] = await Promise.all([
      supabaseAdmin.from("tenants").select("id,name,sector,status,currency").eq("id", data.tenantId).maybeSingle(),
      supabaseAdmin.from("tenant_members").select("role").eq("tenant_id", data.tenantId).eq("user_id", auth.user.id).maybeSingle(),
      supabaseAdmin.from("records").select("id,title").eq("id", data.classId).eq("tenant_id", data.tenantId).eq("kind", "class").maybeSingle(),
    ]);
    if (tenantError || memberError || classError || !tenant || !member || !classRecord || tenant.sector !== "school" || tenant.status !== "active") {
      return { sent: 0, skipped: data.entries.length, reason: "forbidden" as const };
    }
    let permitted = member.role === "owner";
    if (!permitted) {
      const { data: permission, error } = await supabaseAdmin.from("role_permissions").select("permission")
        .eq("sector", "school").eq("role", member.role).eq("permission", "rec.attendance").maybeSingle();
      if (error) return { sent: 0, skipped: data.entries.length, reason: "forbidden" as const };
      permitted = Boolean(permission);
    }
    if (!permitted) return { sent: 0, skipped: data.entries.length, reason: "forbidden" as const };

    const targets = data.entries.filter((entry) => entry.status === "absent" || entry.status === "retard");
    if (!targets.length) return { sent: 0, skipped: data.entries.length };
    const ids = [...new Set(targets.map((entry) => entry.student_id))];
    const { data: students, error: studentsError } = await supabaseAdmin.from("records")
      .select("id,title,data,status").eq("tenant_id", data.tenantId).eq("kind", "student").in("id", ids);
    if (studentsError) return { sent: 0, skipped: targets.length, reason: "lookup_failed" as const };
    const byId = new Map((students ?? []).map((student) => [student.id, student]));
    const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]!);
    const from = process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>";
    let sent = 0;
    let skipped = data.entries.length - targets.length;

    for (const entry of targets) {
      const student = byId.get(entry.student_id);
      const parentEmail = String((student?.data as Record<string, unknown> | undefined)?.["parent_email"] ?? "").trim().toLowerCase();
      if (!student || student.status === "sorti" || !parentEmail) { skipped++; continue; }

      const { data: existing } = await supabaseAdmin.from("school_parent_notification_log").select("id,status")
        .eq("tenant_id", data.tenantId).eq("student_id", entry.student_id)
        .eq("attendance_date", data.date).eq("attendance_status", entry.status).maybeSingle();
      if (existing?.status === "sent") { skipped++; continue; }

      let logId = existing?.id;
      if (existing?.id) {
        const { error } = await supabaseAdmin.from("school_parent_notification_log")
          .update({ status: "pending", recipient_email: parentEmail }).eq("id", existing.id);
        if (error) { skipped++; continue; }
      } else {
        const { data: inserted, error } = await supabaseAdmin.from("school_parent_notification_log").insert({
          tenant_id: data.tenantId, student_id: entry.student_id, attendance_date: data.date,
          attendance_status: entry.status, recipient_email: parentEmail, status: "pending",
        }).select("id").maybeSingle();
        if (error || !inserted) { skipped++; continue; }
        logId = inserted.id;
      }

      const statusLabel = entry.status === "absent" ? "absent(e)" : "en retard";
      const safeSchool = escape(tenant.name);
      const safeStudent = escape(student.title);
      const safeClass = escape(classRecord.title);
      const safeReason = escape(entry.reason ?? "");
      const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f7f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><table role="presentation" width="100%"><tr><td align="center"><table role="presentation" width="100%" style="max-width:520px;background:#fff;border:1px solid #e8e8eb;border-radius:18px;overflow:hidden"><tr><td style="background:#111;padding:22px 26px;color:#fff;font-size:19px;font-weight:700">${safeSchool}</td></tr><tr><td style="padding:28px 26px"><p style="font-size:12px;color:#777;text-transform:uppercase;letter-spacing:1px">Information de vie scolaire</p><h1 style="font-size:22px">Signalement de présence</h1><p style="font-size:15px;line-height:1.6;color:#555">Bonjour, nous vous informons que <b>${safeStudent}</b>, en classe de <b>${safeClass}</b>, a été enregistré(e) comme <b>${statusLabel}</b> le ${data.date}.</p>${safeReason ? `<p style="font-size:14px;color:#555">Précision : ${safeReason}</p>` : ""}<p style="font-size:12px;color:#888">Pour toute question, veuillez contacter directement l’établissement.</p></td></tr><tr><td style="padding:16px 26px;border-top:1px solid #eee;color:#999;font-size:11px">Notification automatique envoyée par ElooGo pour ${safeSchool}.</td></tr></table></td></tr></table></body></html>`;
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [parentEmail], subject: `Information scolaire — ${student.title}`, html }),
      });
      if (response.ok) {
        await supabaseAdmin.from("school_parent_notification_log").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", logId!);
        sent++;
      } else {
        console.error("school attendance parent email failed", response.status, await response.text());
        await supabaseAdmin.from("school_parent_notification_log").update({ status: "failed" }).eq("id", logId!);
        skipped++;
      }
    }
    return { sent, skipped };
  });
