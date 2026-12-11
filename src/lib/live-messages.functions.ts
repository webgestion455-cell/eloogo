import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone } from "@/lib/fedapay-customer";

export const getLiveMessageWallet = createServerFn({ method: "GET" })
.middleware([requireSupabaseAuth])
.inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
.handler(async ({ data, context }) => {
 const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
 if (!allowed) throw new Error("forbidden");
 const { data: tenant } = await context.supabase.from("tenants").select("sector").eq("id", data.tenantId).maybeSingle();
 if (tenant?.sector !== "live_chat") throw new Error("wrong_sector");
 const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
 const [w,p,settings,quote] = await Promise.all([
  supabaseAdmin.from("tenant_live_message_wallets").select("free_sent_used,free_received_used,paid_message_balance").eq("tenant_id",data.tenantId).maybeSingle(),
  supabaseAdmin.from("tenant_live_message_purchases").select("id,message_quantity,total_fcfa,status,created_at,paid_at").eq("tenant_id",data.tenantId).order("created_at",{ascending:false}).limit(25),
  (supabaseAdmin as any).from("platform_live_message_settings").select("unit_price_fcfa,inactive_unit_price_fcfa,free_sent_quota,free_received_quota").eq("id",true).maybeSingle(),
  (supabaseAdmin as any).rpc("tenant_live_message_quote",{p_tenant_id:data.tenantId,p_quantity:1})
 ]);
 if(w.error||p.error||settings.error||quote.error) throw new Error("wallet_unavailable");
 const liveQuote = (quote.data ?? {}) as {unit_price_fcfa?:number;subscriber_unit_price_fcfa?:number;inactive_unit_price_fcfa?:number;pricing_tier?:string;is_preferential?:boolean;subscription_status?:string|null;grace_ends_at?:string|null};
 return {
  wallet:w.data??{free_sent_used:0,free_received_used:0,paid_message_balance:0},
  purchases:p.data??[],
  pricing:{
   unit_price_fcfa:liveQuote.unit_price_fcfa??25,
   subscriber_unit_price_fcfa:liveQuote.subscriber_unit_price_fcfa??settings.data?.unit_price_fcfa??25,
   inactive_unit_price_fcfa:liveQuote.inactive_unit_price_fcfa??settings.data?.inactive_unit_price_fcfa??75,
   free_sent_quota:settings.data?.free_sent_quota??5,
   free_received_quota:settings.data?.free_received_quota??5,
   pricing_tier:liveQuote.pricing_tier??"subscriber",
   is_preferential:liveQuote.is_preferential??true,
   subscription_status:liveQuote.subscription_status??null,
   grace_ends_at:liveQuote.grace_ends_at??null
  }
 };
});

export const createLiveMessageCheckout = createServerFn({ method: "POST" })
.middleware([requireSupabaseAuth])
.inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), quantity: z.number().int().min(1).max(1000000) }).parse(d))
.handler(async ({ data, context }) => {
 const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
 if (!allowed) throw new Error("forbidden");
 const { data: tenant } = await context.supabase.from("tenants").select("id,slug,sector,phone,country").eq("id",data.tenantId).maybeSingle();
 if(!tenant||tenant.sector!=="live_chat") throw new Error("wrong_sector");
 const key=process.env["FEDAPAY_SECRET_KEY"];
 if(!key||!process.env["FEDAPAY_WEBHOOK_SECRET"]) return {status:"not_configured" as const};
 const {visibleMethods}=await import("@/lib/payment-visibility.server");
 if(!(await visibleMethods()).fedapay) return {status:"not_configured" as const};
 const email=context.claims?.email??"";
 const claimPhone=(context.claims as typeof context.claims & {phone?:string})?.phone;
 const phone=resolveFedaPayCustomerPhone(tenant.phone,tenant.country,claimPhone);
 if(!email) throw new Error("payment_email_required");
 if(!phone) throw new Error("payment_phone_required");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const {data:quote,error:pricingError} = await (supabaseAdmin as any).rpc("tenant_live_message_quote",{p_tenant_id:tenant.id,p_quantity:data.quantity});
 if(pricingError||!quote) throw new Error("pricing_unavailable");
 const unitPrice=Number(quote.unit_price_fcfa);
 const total=Number(quote.total_fcfa);
 if(!Number.isSafeInteger(unitPrice)||unitPrice<1||!Number.isSafeInteger(total)||total<unitPrice||total>1000000000000) throw new Error("invalid_message_quantity");
 const {data:purchase,error}=await supabaseAdmin.from("tenant_live_message_purchases").insert({tenant_id:tenant.id,message_quantity:data.quantity,unit_price_fcfa:unitPrice,provider:"fedapay",status:"pending"}).select("id").single();
 if(error||!purchase) throw new Error("purchase_create_failed");
 const base=resolveFedaPayBase(process.env["FEDAPAY_ENV"],key);
 const origin=trustedAppOrigin();
 let response: Response;
 try {
  response=await fetch(`${base}/v1/transactions`,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000),body:JSON.stringify({
   description:`ElooGo Live — ${data.quantity} messages`,items:1,amount:total,currency:{iso:"XOF"},
   callback_url:`${origin}/api/public/fedapay-return?retry_to=${encodeURIComponent(`/app/${tenant.slug}/live-messages`)}`,
   customer:{email,firstname:"Client",lastname:"ElooGo",phone_number:phone},
   custom_metadata:{type:"live_chat_messages",tenant_id:tenant.id,purchase_id:purchase.id,quantity:data.quantity,amount:total,currency:"XOF"}
  })});
 } catch(error) {
  console.error("ElooGo Live FedaPay transaction request failed",error instanceof Error?error.name:"unknown");
  await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id);
  throw new Error("payment_provider_unavailable");
 }
 const json=await response.json().catch(()=>null) as Record<string,any>|null;
 const tx=json?.["v1/transaction"]??json?.transaction??json?.data?.transaction??json?.data??json;
 if(!response.ok||!tx?.id){
  console.error("ElooGo Live FedaPay transaction rejected",{status:response.status,providerMessage:typeof json?.message==="string"?json.message.slice(0,180):undefined});
  await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id);
  throw new Error("payment_provider_error");
 }
 const transactionId=String(tx.id);
 const {error:referenceError}=await supabaseAdmin.from("tenant_live_message_purchases").update({provider_reference:transactionId}).eq("id",purchase.id);
 if(referenceError) throw new Error("purchase_reference_save_failed");
 let tokenResponse:Response;
 try {
  tokenResponse=await fetch(`${base}/v1/transactions/${encodeURIComponent(transactionId)}/token`,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000)});
 } catch(error) {
  console.error("ElooGo Live FedaPay token request failed",error instanceof Error?error.name:"unknown");
  await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id);
  throw new Error("payment_provider_unavailable");
 }
 const tokenJson=await tokenResponse.json().catch(()=>null) as Record<string,any>|null;
 const tokenRoot=tokenJson?.["v1/token"]??(typeof tokenJson?.token==="object"?tokenJson.token:undefined)??tokenJson?.data?.token;
 const tokenValue=typeof tokenJson?.token==="string"?tokenJson.token:tokenRoot?.token;
 const url=tokenJson?.["v1/transaction"]?.payment_url
  ??tokenJson?.transaction?.payment_url
  ??tokenJson?.data?.transaction?.payment_url
  ??tokenJson?.payment_url
  ??tokenJson?.url
  ??tokenRoot?.payment_url
  ??tokenRoot?.url
  ??tokenJson?.data?.payment_url
  ??tokenJson?.data?.url
  ??(typeof tokenValue==="string"?`https://fpay.li/${tokenValue}`:null);
 if(!tokenResponse.ok||typeof url!=="string"||!/^https:\/\//i.test(url)){
  console.error("ElooGo Live FedaPay checkout URL rejected",{status:tokenResponse.status,providerMessage:typeof tokenJson?.message==="string"?tokenJson.message.slice(0,180):undefined});
  await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id);
  throw new Error("payment_provider_error");
 }
 return {status:"redirect" as const,url,total_fcfa:total,quantity:data.quantity};
});


export const getLiveDashboardStats = createServerFn({ method: "GET" })
.middleware([requireSupabaseAuth])
.inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
.handler(async ({ data, context }) => {
 const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "messages.view" });
 if (!allowed) throw new Error("forbidden");
 const { data: tenant } = await context.supabase.from("tenants").select("sector").eq("id", data.tenantId).maybeSingle();
 if (tenant?.sector !== "live_chat") throw new Error("wrong_sector");
 const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
 const [customerChats, teamChats, members, customerEmails, wallet] = await Promise.all([
  supabaseAdmin.from("tenant_conversations").select("id", { count: "exact", head: true }).eq("tenant_id", data.tenantId).eq("type", "customer_chat"),
  supabaseAdmin.from("tenant_conversations").select("id", { count: "exact", head: true }).eq("tenant_id", data.tenantId).neq("type", "customer_chat"),
  supabaseAdmin.from("tenant_members").select("id", { count: "exact", head: true }).eq("tenant_id", data.tenantId),
  supabaseAdmin.from("tenant_customer_email_conversations").select("id", { count: "exact", head: true }).eq("tenant_id", data.tenantId),
  supabaseAdmin.from("tenant_live_message_wallets").select("paid_message_balance").eq("tenant_id", data.tenantId).maybeSingle(),
 ]);
 for (const result of [customerChats, teamChats, members, customerEmails, wallet]) if (result.error) throw new Error("live_dashboard_unavailable");
 return { customerChats: customerChats.count ?? 0, teamChats: teamChats.count ?? 0, members: members.count ?? 0, customerEmails: customerEmails.count ?? 0, paidCredits: wallet.data?.paid_message_balance ?? 0 };
});
