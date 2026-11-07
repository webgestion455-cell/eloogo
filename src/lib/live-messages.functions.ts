import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone, resolveFedaPayPhone } from "@/lib/fedapay-customer";
import { createQosPayTransactionReference, getQosPayContinuationUrl, getQosPayFailureMessage, requestQosPayCollection, resolveQosPayCollectionOperator } from "@/lib/qospay.server";

export const getLiveMessageWallet = createServerFn({ method: "GET" })
.middleware([requireSupabaseAuth])
.inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
.handler(async ({ data, context }) => {
 const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
 if (!allowed) throw new Error("forbidden");
 const { data: tenant } = await context.supabase.from("tenants").select("sector").eq("id", data.tenantId).maybeSingle();
 if (tenant?.sector !== "live_chat") throw new Error("wrong_sector");
 const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
 const [w,p,settings] = await Promise.all([
  supabaseAdmin.from("tenant_live_message_wallets").select("free_sent_used,free_received_used,paid_message_balance").eq("tenant_id",data.tenantId).maybeSingle(),
  supabaseAdmin.from("tenant_live_message_purchases").select("id,message_quantity,total_fcfa,status,created_at,paid_at").eq("tenant_id",data.tenantId).order("created_at",{ascending:false}).limit(25),
  supabaseAdmin.from("platform_live_message_settings").select("unit_price_fcfa,free_sent_quota,free_received_quota").eq("id",true).maybeSingle()
 ]);
 if(w.error||p.error||settings.error) throw new Error("wallet_unavailable");
 // Wallet data is independent from payment-provider availability. Keep QOSPAY
 // operator discovery out of this critical page-load request.
 return {wallet:w.data??{free_sent_used:0,free_received_used:0,paid_message_balance:0},purchases:p.data??[],pricing:settings.data??{unit_price_fcfa:25,free_sent_quota:5,free_received_quota:5}};
});

export const createLiveMessageCheckout = createServerFn({ method: "POST" })
.middleware([requireSupabaseAuth])
.inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), quantity: z.number().int().min(1).max(1000000), provider: z.enum(["fedapay", "qospay"]).optional(), qosOperatorId: z.string().trim().min(1).max(80).optional(), qosPhone: z.string().trim().min(8).max(20).optional() }).parse(d))
.handler(async ({ data, context }) => {
 const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
 if (!allowed) throw new Error("forbidden");
 const { data: tenant } = await context.supabase.from("tenants").select("id,slug,sector,phone,country").eq("id",data.tenantId).maybeSingle();
 if(!tenant||tenant.sector!=="live_chat") throw new Error("wrong_sector");
 if (data.provider === "fedapay") return { status: "not_configured" as const };
 const useQosPay = data.provider ? data.provider === "qospay" : Boolean(process.env["QOSPAY_CLIENT_KEY"] && process.env["QOSPAY_CLIENT_SECRET"]);
 if (useQosPay) {
  if (!process.env["QOSPAY_CLIENT_KEY"] || !process.env["QOSPAY_CLIENT_SECRET"]) return { status: "not_configured" as const };
  const claimPhone=(context.claims as typeof context.claims & {phone?:string})?.phone;
  const phone=data.qosPhone ? resolveFedaPayPhone(data.qosPhone,tenant.country) : resolveFedaPayCustomerPhone(tenant.phone,tenant.country,claimPhone);
  if (!phone) throw new Error("payment_phone_required");
  const route = await resolveQosPayCollectionOperator(tenant.country, data.qosOperatorId);
  if (!route) throw new Error("qospay_operator_unavailable");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {data:pricing,error:pricingError}=await supabaseAdmin.from("platform_live_message_settings").select("unit_price_fcfa").eq("id",true).maybeSingle();
  if(pricingError) throw new Error("pricing_unavailable");
  const unitPrice=pricing?.unit_price_fcfa??25;
  const total=data.quantity*unitPrice;
  if(!Number.isSafeInteger(total)||total<25||total>25000000) throw new Error("invalid_message_quantity");
  const {data:purchase,error}=await supabaseAdmin.from("tenant_live_message_purchases").insert({tenant_id:tenant.id,message_quantity:data.quantity,unit_price_fcfa:unitPrice,provider:"qospay",status:"pending"}).select("id,message_quantity,total_fcfa").single();
  if(error||!purchase) throw new Error("purchase_create_failed");
  if (Number(purchase.message_quantity) !== data.quantity || Number(purchase.total_fcfa) !== total) {
   await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id).eq("status","pending");
   throw new Error("purchase_amount_mismatch");
  }
  // QOSPAY Merchant API rejects references longer than 18 characters.
  // Keep the full purchase UUID in our database and use a compact provider ref.
  const transRef=createQosPayTransactionReference();
  const {error:referenceError}=await supabaseAdmin.from("tenant_live_message_purchases").update({provider_reference:transRef}).eq("id",purchase.id);
  if(referenceError) throw new Error("purchase_reference_save_failed");
  const origin=trustedAppOrigin();
  try {
   const collection=await requestQosPayCollection({
    amount:String(total),
    transRef,
    msisdn:phone.number.replace(/\D/g,""),
    operatorId:route.operatorId,
    countryCode:route.countryCode,
    currencyCode:route.currencyCode,
    firstName:"Client",
    lastName:"ElooGo",
    customerEmail:context.claims?.email??undefined
   });
   const continuationUrl=getQosPayContinuationUrl(collection);
   return {
    status:"pending" as const,
    ...(continuationUrl?{continuationUrl}:{}),
    reference:transRef,
    total_fcfa:total,
    quantity:data.quantity,
    message:collection.userMessage??"Demande de paiement envoyée.",
    instructions:collection.responseData??null
   };
  } catch(error) {
   if(error&&typeof error==="object"&&"responseCode" in error&&error.responseCode==="PERSISTENCE_FAILED") {
    await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id).eq("status","pending");
    throw new Error("qospay_intent_persistence_failed");
   }
   if(error&&typeof error==="object"&&"httpStatus" in error&&[401, 403].includes(Number(error.httpStatus))) {
    await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id).eq("status","pending");
    throw new Error("qospay_authentication_failed");
   }
   // A structured business rejection returned with HTTP 200 means the provider
   // did not accept the collection. Mark it failed and show the network-specific
   // reason (e.g. insufficient balance) instead of leaving a false pending state.
   if(error&&typeof error==="object"&&"responseCode" in error&&"httpStatus" in error&&Number(error.httpStatus)===200&&String(error.responseCode??"")==="33") {
    return {status:"pending" as const,reference:transRef,total_fcfa:total,quantity:data.quantity,message:getQosPayFailureMessage(error)};
   }
   if(error&&typeof error==="object"&&"responseCode" in error&&"httpStatus" in error&&Number(error.httpStatus)===200&&["400","529","527","849","515","682","100","-1","401","8","10","7","30","4","95"].includes(String(error.responseCode??""))) {
    await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id).eq("status","pending");
    console.error("QOSPAY Live collection rejected by provider",{transRef,httpStatus:200,responseCode:String(error.responseCode)});
    return {status:"failed" as const,reference:transRef,total_fcfa:total,quantity:data.quantity,message:getQosPayFailureMessage(error)};
   }
   // The provider may have received the request even if the response was lost.
   // Keep the persisted reference pending so the status endpoint can reconcile it.
   console.error("QOSPAY Live collection outcome requires reconciliation",{
    transRef,
    errorName:error instanceof Error?error.name:"unknown",
    httpStatus:error&&typeof error==="object"&&"httpStatus" in error?error.httpStatus:undefined
   });
   return {status:"pending" as const,reference:transRef,total_fcfa:total,quantity:data.quantity,message:"Demande transmise. Vérification du statut en cours."};
  }
 }
 const key=process.env["FEDAPAY_SECRET_KEY"];
 if(!key||!process.env["FEDAPAY_WEBHOOK_SECRET"]) return {status:"not_configured" as const};
 const {visibleMethods}=await import("@/lib/payment-visibility.server");
 if(!(await visibleMethods()).mobile_money) return {status:"not_configured" as const};
 const email=context.claims?.email??"";
 const claimPhone=(context.claims as typeof context.claims & {phone?:string})?.phone;
 const phone=resolveFedaPayCustomerPhone(tenant.phone,tenant.country,claimPhone);
 if(!email) throw new Error("payment_email_required");
 if(!phone) throw new Error("payment_phone_required");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const {data:pricing,error:pricingError}=await supabaseAdmin.from("platform_live_message_settings").select("unit_price_fcfa").eq("id",true).maybeSingle();
 if(pricingError) throw new Error("pricing_unavailable");
 const unitPrice=pricing?.unit_price_fcfa??25;
 const total=data.quantity*unitPrice;
 if(!Number.isSafeInteger(total)||total<25||total>25000000) throw new Error("invalid_message_quantity");
 const {data:purchase,error}=await supabaseAdmin.from("tenant_live_message_purchases").insert({tenant_id:tenant.id,message_quantity:data.quantity,unit_price_fcfa:unitPrice,provider:"fedapay",status:"pending"}).select("id").single();
 if(error||!purchase) throw new Error("purchase_create_failed");
 const base=resolveFedaPayBase(process.env["FEDAPAY_ENV"],key);
 const origin=trustedAppOrigin();
 const response=await fetch(`${base}/v1/transactions`,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000),body:JSON.stringify({
  description:`ElooGo Live — ${data.quantity} messages`,items:1,amount:total,currency:{iso:"XOF"},
  callback_url:`${origin}/app/${tenant.slug}/billing?live_messages=return`,
  customer:{email,firstname:"Client",lastname:"ElooGo",phone_number:phone},
  custom_metadata:{type:"live_chat_messages",tenant_id:tenant.id,purchase_id:purchase.id,quantity:data.quantity,amount:total,currency:"XOF"}
 })});
 const json=await response.json().catch(()=>null) as Record<string,any>|null;
 const tx=json?.["v1/transaction"]??json?.transaction??json?.data?.transaction??json?.data??json;
 if(!response.ok||!tx?.id){await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id);throw new Error("payment_provider_error");}
 const tokenResponse=await fetch(`${base}/v1/transactions/${tx.id}/token`,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000)});
 const tokenJson=await tokenResponse.json().catch(()=>null) as Record<string,any>|null;
 const url=tokenJson?.["v1/transaction"]?.payment_url??tokenJson?.transaction?.payment_url??tokenJson?.payment_url??tokenJson?.url;
 if(!tokenResponse.ok||typeof url!=="string"||!url.startsWith("https://")){await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed",provider_reference:String(tx.id)}).eq("id",purchase.id);throw new Error("payment_provider_error");}
 await supabaseAdmin.from("tenant_live_message_purchases").update({provider_reference:String(tx.id)}).eq("id",purchase.id);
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
  supabaseAdmin.from("tenant_members").select("id", { count: "exact", head: true }).eq("tenant_id", data.tenantId).eq("status", "active"),
  supabaseAdmin.from("tenant_customer_email_conversations").select("id", { count: "exact", head: true }).eq("tenant_id", data.tenantId),
  supabaseAdmin.from("tenant_live_message_wallets").select("paid_message_balance").eq("tenant_id", data.tenantId).maybeSingle(),
 ]);
 for (const result of [customerChats, teamChats, members, customerEmails, wallet]) if (result.error) throw new Error("live_dashboard_unavailable");
 return { customerChats: customerChats.count ?? 0, teamChats: teamChats.count ?? 0, members: members.count ?? 0, customerEmails: customerEmails.count ?? 0, paidCredits: wallet.data?.paid_message_balance ?? 0 };
});
