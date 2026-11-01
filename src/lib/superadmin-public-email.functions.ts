import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";

const schema = z.discriminatedUnion("action", [
 z.object({action:z.literal("start"),name:z.string().trim().min(2).max(100),email:z.string().trim().email().max(254),subject:z.string().trim().min(2).max(160),body:z.string().trim().min(1).max(3500)}),
 z.object({action:z.literal("notify"),conversationId:z.string().uuid(),body:z.string().trim().min(1).max(3500)})
]);
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");}
async function hash(value:string){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");}
async function tokenKey(){const secret=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.RESEND_API_KEY;if(!secret)throw new Error("token_encryption_unavailable");const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);}
async function encryptToken(value:string){const iv=crypto.getRandomValues(new Uint8Array(12));const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},await tokenKey(),new TextEncoder().encode(value));const to64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/g,"");return to64(iv)+"."+to64(new Uint8Array(encrypted));}
async function decryptToken(value:string){const [ivPart,dataPart]=value.split(".");const from64=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(ivPart)},await tokenKey(),from64(dataPart));return new TextDecoder().decode(plain);}
function esc(s:string){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));}
async function deliver(to:string,subject:string,name:string,body:string,url:string){
 const key=process.env.RESEND_API_KEY, from=(process.env.EMAIL_FROM||"no-reply@eloogo.app").trim();
 if(!key||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from))return false;
 const html='<!doctype html><html lang="fr"><body style="margin:0;background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#17202a"><table role="presentation" width="100%"><tr><td align="center"><table role="presentation" width="100%" style="max-width:560px;background:#fff;border:1px solid #e5e7eb;border-radius:18px"><tr><td style="background:#111827;padding:24px 28px;color:#fff;font-size:22px;font-weight:800">ELOOGO</td></tr><tr><td style="padding:28px"><p style="color:#ec4899;font-size:11px;font-weight:700;letter-spacing:1.5px">SERVICE CLIENT</p><h1 style="font-size:22px">'+esc(subject)+'</h1><p>Bonjour '+esc(name)+',</p><div style="font-size:14px;line-height:1.7;color:#344054">'+esc(body).replace(/\r?\n/g,"<br>")+'</div><p style="margin:24px 0"><a href="'+esc(url)+'" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px;font-weight:700">Continuer la conversation</a></p><p style="font-size:12px;color:#667085">Poursuivez votre échange dans une discussion sécurisée, sans créer de compte ElooGo.</p></td></tr><tr><td style="border-top:1px solid #eee;padding:18px 28px;color:#98a2b3;font-size:11px">Message officiel du support ElooGo</td></tr></table></td></tr></table></body></html>';
 const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from:"ElooGo <"+from+">",to:[to],subject:"ElooGo — "+subject,html}),signal:AbortSignal.timeout(15000)});
 return res.ok;
}
export const sendSuperadminPublicEmail=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>schema.parse(v)).handler(async({data,context})=>{
 const {data:role}=await context.supabase.from("user_roles").select("role").eq("user_id",context.userId).in("role",["admin","support"]).limit(1).maybeSingle();
 let allowed=Boolean(role);
 if(!allowed){const {data:staff}=await context.supabase.from("platform_staff").select("department,departments,permissions,active").eq("user_id",context.userId).eq("active",true).maybeSingle();allowed=Boolean(staff&&(staff.department==="support"||staff.departments?.includes("support")||staff.permissions?.includes("support.manage")));}
 if(!allowed)throw new Error("forbidden");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");const admin=supabaseAdmin as any;
 if(data.action==="start"){
  const secret=token(),now=new Date().toISOString();
  const {data:conv,error}=await admin.from("eloogo_public_support_conversations").insert({visitor_token_hash:await hash(secret),visitor_token_ciphertext:await encryptToken(secret),visitor_name:data.name,visitor_email:data.email,subject:data.subject,status:"open",last_message_at:now,last_message_preview:data.body.slice(0,180)}).select("id").single();
  if(error||!conv)throw new Error("conversation_create_failed");
  const {error:msgError}=await admin.from("eloogo_public_support_messages").insert({conversation_id:conv.id,sender_type:"eloogo",sender_id:context.userId,body:data.body});
  if(msgError){await admin.from("eloogo_public_support_conversations").delete().eq("id",conv.id);throw new Error("message_create_failed");}
  const link=trustedAppOrigin()+"/?supportChat=1&supportToken="+encodeURIComponent(secret);
  const sent=await deliver(data.email,data.subject,data.name,data.body,link);
  await admin.from("platform_audit_logs").insert({actor_id:context.userId,action:"support.public_email_started",details:{conversation_id:conv.id,recipient:data.email}});
  return {ok:true,sent,conversationId:conv.id};
 }
 const {data:conv,error}=await admin.from("eloogo_public_support_conversations").select("visitor_name,visitor_email,subject,visitor_token_ciphertext").eq("id",data.conversationId).maybeSingle();
 if(error||!conv?.visitor_email)throw new Error("recipient_not_found");
 const link=trustedAppOrigin()+"/?supportChat=1";
 const sent=await deliver(conv.visitor_email,conv.subject,conv.visitor_name,data.body,link);
 if(!sent)throw new Error("email_delivery_failed");
 await admin.from("platform_audit_logs").insert({actor_id:context.userId,action:"support.public_email_reply",details:{conversation_id:data.conversationId,recipient:conv.visitor_email}});
 return {ok:true,sent:true};
});
