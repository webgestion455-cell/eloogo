import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const schema = z.object({ conversationId: z.string().uuid(), bodyHtml: z.string().min(1).max(18000) });
function sanitizeHtml(input: string) {
  return input.replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\\s\\S]*?<\\/\\1\\s*>/gi, "")
    .replace(/<!--([\\s\\S]*?)-->/g, "")
    .replace(/\\s+on[a-z]+\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)/gi, "")
    .replace(/\\s+(href|src)\\s*=\\s*(['"])\\s*javascript:[\\s\\S]*?\\2/gi, "")
    .replace(/<(?!\\/?(?:p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div)\\b)[^>]*>/gi, "")
    .slice(0, 18000);
}
function plainText(html: string) { return html.replace(/<br\\s*\\/?\\s*>/gi,"\\n").replace(/<\\/(p|div|li|blockquote|h[1-6])\\s*>/gi,"\\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").trim(); }
function esc(v: string) { return v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); }

export const Route = createFileRoute("/api/internal/support-conversation-email")({
  server: { handlers: { POST: async ({ request }) => {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i,"").trim();
    if (!token || token.length > 4096) return Response.json({ error: "Authentification requise." }, { status: 401 });
    const { data: authData, error: authError } = await db.auth.getUser(token);
    const user = authData.user;
    if (authError || !user) return Response.json({ error: "Session invalide." }, { status: 401 });
    const [roles, staffResult] = await Promise.all([
      db.from("user_roles").select("role").eq("user_id", user.id).in("role", ["admin","support"]).limit(1),
      db.from("platform_staff").select("department,departments,permissions,active").eq("user_id", user.id).eq("active", true).maybeSingle()
    ]);
    const staff = staffResult.data as {department?:string;departments?:string[];permissions?:string[];active?:boolean}|null;
    if (!(roles.data?.length || (staff?.active && (staff.department==="support" || staff.departments?.includes("support") || staff.permissions?.includes("support.manage")))))
      return Response.json({ error: "Accès réservé au support ElooGo." }, { status: 403 });
    const parsed = schema.safeParse(await request.json().catch(()=>null));
    if (!parsed.success) return Response.json({ error: "Contenu du message invalide." }, { status: 400 });
    const { data: conversation, error: convError } = await db.from("eloogo_support_conversations")
      .select("id,tenant_id,subject,created_at").eq("id", parsed.data.conversationId).maybeSingle();
    if (convError || !conversation) return Response.json({ error: "Conversation introuvable." }, { status: 404 });
    const { data: tenant, error: tenantError } = await db.from("tenants").select("id,name,email,created_by").eq("id", conversation.tenant_id).maybeSingle();
    if (tenantError || !tenant) return Response.json({ error: "Entreprise introuvable." }, { status: 404 });
    let recipient = String(tenant.email || "").trim().toLowerCase();
    if (!recipient && tenant.created_by) {
      const { data } = await db.auth.admin.getUserById(tenant.created_by);
      recipient = String(data.user?.email || "").trim().toLowerCase();
    }
    if (!recipient) {
      const { data: members } = await db.from("tenant_members").select("user_id,role").eq("tenant_id", tenant.id).in("role", ["owner","admin","proprietaire","administrateur"]).limit(10);
      for (const member of members || []) {
        const { data } = await db.auth.admin.getUserById(member.user_id);
        if (data.user?.email) { recipient = data.user.email.trim().toLowerCase(); break; }
      }
    }
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(recipient) || recipient.length > 320)
      return Response.json({ error: "Aucune adresse e-mail valide n’est configurée pour cette entreprise." }, { status: 422 });
    const html = sanitizeHtml(parsed.data.bodyHtml);
    const textBody = plainText(html).slice(0,18000);
    if (!textBody.replace(/[\\s\\u00a0\\u200B-\\u200D\\uFEFF]/g,"")) return Response.json({error:"Le message est vide."},{status:400});
    const apiKey = process.env.RESEND_API_KEY;
    const from = (process.env.EMAIL_FROM || "support@eloogo.app").trim();
    if (!apiKey || !/^[^\\s<>@]+@[^\\s<>@]+\\.[^\\s<>@]+$/.test(from)) return Response.json({error:"L’envoi d’e-mails n’est pas configuré sur le serveur."},{status:503});
    const { data: profile } = await db.from("profiles").select("full_name").eq("id",user.id).maybeSingle();
    const name = String(profile?.full_name || user.email?.split("@")[0] || "Équipe support ElooGo").replace(/[<>\\r\\n"]/g," ").slice(0,100);
    const subject = "ElooGo | " + String(conversation.subject || "Message du support").replace(/[\\r\\n]/g," ").slice(0,160);
    const replyTo = "business-support+" + conversation.id + "@eloogo.app";
    const emailHtml = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f5f7fa;padding:28px 12px;color:#202124;font-family:Georgia,Times New Roman,serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;margin:auto;background:#fff;border:1px solid #e4e7ec;border-radius:14px"><tr><td style="padding:26px 28px;border-bottom:1px solid #e4e7ec;font-family:Verdana,sans-serif"><div style="font-weight:700;letter-spacing:2px;font-size:17px;color:#172554">ELOOGO</div><div style="font-size:12px;color:#667085;margin-top:6px">Assistance aux entreprises</div></td></tr><tr><td style="padding:28px"><div style="font-size:12px;color:#667085;text-transform:uppercase;letter-spacing:1px;margin-bottom:18px">Conversation de support · '+esc(String(tenant.name))+'</div><table role="presentation" cellspacing="0" cellpadding="0"><tr><td valign="top" style="padding-right:13px"><div style="width:42px;height:42px;border-radius:12px;background:#eef2f7;text-align:center;line-height:42px;font-family:Verdana,sans-serif;font-weight:bold;color:#475467">'+esc(name.trim().charAt(0).toUpperCase()||"E")+'</div></td><td valign="top"><div style="font-size:14px;font-weight:bold">'+esc(name)+' <span style="font:11px Verdana,sans-serif;color:#667085">· ÉQUIPE ELOOGO</span></div><div style="font:11px Verdana,sans-serif;color:#667085;margin:4px 0 12px">'+new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Porto-Novo"}).format(new Date())+' GMT+1</div><div style="font-size:15px;line-height:1.75;overflow-wrap:anywhere">'+html+'</div><div style="border-top:1px solid #e4e7ec;margin-top:24px;padding-top:18px;font-size:13px;line-height:1.6">Cordialement,<br><strong>'+esc(name)+'</strong><br>Équipe support ElooGo</div></td></tr></table></td></tr><tr><td style="padding:18px 28px;border-top:1px solid #e4e7ec;font:11px Verdana,sans-serif;color:#667085">Répondez directement à cet e-mail pour poursuivre cette conversation avec notre équipe.</td></tr></table></body></html>';
    const response = await fetch("https://api.resend.com/emails", { method:"POST", headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"}, body:JSON.stringify({from:"ElooGo Support <"+from+">",to:[recipient],reply_to:replyTo,subject,html:emailHtml,text:textBody,headers:{"X-ElooGo-Conversation-ID":conversation.id}}) });
    const result = await response.json().catch(()=>({}));
    if (!response.ok) return Response.json({error:"Resend a refusé l’envoi de l’e-mail."},{status:502});
    return Response.json({ok:true,sent:true,to:recipient,emailId:result.id||null});
  }}}
});