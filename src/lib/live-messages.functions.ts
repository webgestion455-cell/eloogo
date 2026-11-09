import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePaymentCountry } from "@/lib/payment-routing";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { isFedaPayLiveConfiguration, resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone } from "@/lib/fedapay-customer";
import {
  createQosPayTransactionReference, getQosPayTransactionStatus, normalizeQosPayTransactionStatus,
  normalizeQosPayMsisdn, listQosPayOperators, qosPayCollectionGroups, requestQosPayCollection,
  resolveQosPayCollectionOperator, isQosPayLiveEnabled,
} from "@/lib/qospay.server";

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
 return {wallet:w.data??{free_sent_used:0,free_received_used:0,paid_message_balance:0},purchases:p.data??[],pricing:settings.data??{unit_price_fcfa:25,free_sent_quota:5,free_received_quota:5}};
});

export const createLiveMessageCheckout = createServerFn({ method: "POST" })
.middleware([requireSupabaseAuth])
.inputValidator((d: unknown) => z.object({
 tenantId: z.string().uuid(), quantity: z.number().int().min(1).max(1000000),
 provider: z.enum(["fedapay", "qospay"]).default("fedapay"),
 operatorId: z.string().min(1).max(80).optional(), msisdn: z.string().min(8).max(20).optional(),
 idempotencyKey: z.string().uuid().optional(),
}).parse(d))
.handler(async ({ data, context }) => {
 const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
 if (!allowed) throw new Error("forbidden");
 const { data: tenant } = await context.supabase.from("tenants").select("id,slug,sector,phone,country").eq("id",data.tenantId).maybeSingle();
 if(!tenant||tenant.sector!=="live_chat") throw new Error("wrong_sector");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const {data:pricing,error:pricingError}=await supabaseAdmin.from("platform_live_message_settings").select("unit_price_fcfa").eq("id",true).maybeSingle();
 if(pricingError) throw new Error("pricing_unavailable");
 const unitPrice=pricing?.unit_price_fcfa??25;
 const total=data.quantity*unitPrice;
 if(!Number.isSafeInteger(total)||total<1||total>25000000) throw new Error("invalid_message_quantity");
 const country=normalizePaymentCountry(String(tenant.country??""));
 if(data.provider==="qospay"){
  if(country!=="BJ") throw new Error("invalid_payment_region");
  if(!data.operatorId||!data.msisdn||!data.idempotencyKey) throw new Error("qospay_details_required");
  const {data:provider}=await supabaseAdmin.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id","qospay").maybeSingle();
  if(!isQosPayLiveEnabled()||!provider?.enabled||provider.environment!=="live"||provider.account_status!=="active"||provider.maintenance) return {status:"not_configured" as const};
  const {visibleMethods}=await import("@/lib/payment-visibility.server");
  if(!(await visibleMethods()).mobile_money) return {status:"not_configured" as const};
  const groups=qosPayCollectionGroups(await listQosPayOperators(),"BJ");
  const operator=await resolveQosPayCollectionOperator("BJ",data.operatorId);
  if(!operator||!groups.some((group)=>group.operators.some((item)=>item.operatorId===operator.operatorId))) throw new Error("invalid_payment_operator");
  let msisdn:string;
  try{msisdn=normalizeQosPayMsisdn(data.msisdn,"BJ");}catch{throw new Error("invalid_payment_phone");}
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(msisdn));
  const msisdnFingerprint=Array.from(new Uint8Array(digest)).map((byte)=>byte.toString(16).padStart(2,"0")).join("");
  const requestId="qospay_live_request_"+data.idempotencyKey;
  const {data:previous,error:previousError}=await supabaseAdmin.from("payment_events").select("payload").eq("id",requestId).eq("type","qospay.live.request").maybeSingle();
  if(previousError) throw new Error("payment_intent_lookup_failed");
  if(previous?.payload){
   const old=previous.payload as Record<string,unknown>;
   if(String(old.tenantId)!==tenant.id||Number(old.quantity)!==data.quantity||Number(old.amount)!==total||String(old.operatorId)!==operator.operatorId||String(old.msisdnFingerprint)!==msisdnFingerprint) throw new Error("payment_idempotency_conflict");
   return {status:(old.status==="paid"?"paid":old.status==="failed"?"failed":old.status==="review_required"?"review_required":"pending") as "paid"|"failed"|"review_required"|"pending",transRef:String(old.transRef),reused:true as const};
  }
  const transRef=createQosPayTransactionReference();
  const requestPayload={transRef,tenantId:tenant.id,quantity:data.quantity,amount:total,unitPrice,currency:"XOF",operatorId:operator.operatorId,msisdnFingerprint,idempotencyKey:data.idempotencyKey,status:"pending",createdAt:new Date().toISOString()};
  const {error:requestError}=await supabaseAdmin.from("payment_events").insert({id:requestId,type:"qospay.live.request",payload:requestPayload as never});
  if(requestError){
   if(requestError.code==="23505"){
    const {data:raced}=await supabaseAdmin.from("payment_events").select("payload").eq("id",requestId).eq("type","qospay.live.request").maybeSingle();
    const racedPayload=raced?.payload as Record<string,unknown>|undefined;
    if(racedPayload&&String(racedPayload.tenantId)===tenant.id&&Number(racedPayload.quantity)===data.quantity&&Number(racedPayload.amount)===total&&String(racedPayload.operatorId)===operator.operatorId&&String(racedPayload.msisdnFingerprint)===msisdnFingerprint) return {status:"pending" as const,transRef:String(racedPayload.transRef),reused:true as const};
   }
   throw new Error("payment_intent_persistence_failed");
  }
  const {data:purchase,error:purchaseError}=await supabaseAdmin.from("tenant_live_message_purchases").insert({
   tenant_id:tenant.id,message_quantity:data.quantity,unit_price_fcfa:unitPrice,provider:"qospay",provider_reference:transRef,status:"pending",
  }).select("id").single();
  if(purchaseError||!purchase){
   console.error("QOSPAY Live purchase persistence failed",{transRef,code:purchaseError?.code??null});
   await supabaseAdmin.from("payment_events").update({payload:{...requestPayload,status:"failed",failureStage:"purchase_insert",failureCode:purchaseError?.code??"missing_row"} as never}).eq("id",requestId);
   throw new Error("purchase_create_failed");
  }
  const intentPayload={...requestPayload,purchaseId:purchase.id};
  const {error:intentError}=await supabaseAdmin.from("payment_events").insert({id:"qospay_live_intent_"+transRef,type:"qospay.live.intent",payload:intentPayload as never});
  if(intentError){
   console.error("QOSPAY Live intent persistence failed",{transRef,code:intentError.code});
   await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id);
   await supabaseAdmin.from("payment_events").update({payload:{...requestPayload,status:"failed",failureStage:"intent_insert",failureCode:intentError.code} as never}).eq("id",requestId);
   throw new Error("payment_intent_persistence_failed");
  }
  try{
   const result=await requestQosPayCollection({amount:String(total),transRef,msisdn,operatorId:operator.operatorId,countryCode:operator.countryCode,currencyCode:operator.currencyCode});
   if(String(result.code??"")!=="201") console.warn("QOSPAY Live collection returned non-201 acceptance code",{transRef,code:result.code??null});
  }catch(error){
   console.error("QOSPAY Live collection outcome requires reconciliation",{transRef,errorName:error instanceof Error?error.name:"unknown"});
   return {status:"pending" as const,transRef,reconciliationRequired:true as const,total_fcfa:total,quantity:data.quantity};
  }
  return {status:"pending" as const,transRef,total_fcfa:total,quantity:data.quantity};
 }
 if(normalizePaymentCountry(String(tenant.country??""))==="BJ") return {status:"not_configured" as const};
 const {data:fedapayProvider}=await supabaseAdmin.from("payment_providers")
  .select("enabled,environment,account_status,api_status,maintenance").eq("id","fedapay").maybeSingle();
 if(!fedapayProvider?.enabled||fedapayProvider.environment!=="live"||!isFedaPayLiveConfiguration(process.env["FEDAPAY_ENV"],process.env["FEDAPAY_SECRET_KEY"]??"")||fedapayProvider.account_status!=="active"||fedapayProvider.maintenance) return {status:"not_configured" as const};
 const key=process.env["FEDAPAY_SECRET_KEY"]?.trim();
 if(!key||!process.env["FEDAPAY_WEBHOOK_SECRET"]) return {status:"not_configured" as const};
 const {visibleMethods}=await import("@/lib/payment-visibility.server");
 if(!(await visibleMethods()).mobile_money) return {status:"not_configured" as const};
 const email=context.claims?.email??"";
 const claimPhone=(context.claims as typeof context.claims & {phone?:string})?.phone;
 const phone=resolveFedaPayCustomerPhone(tenant.phone,tenant.country,claimPhone);
 if(!email) throw new Error("payment_email_required");
 if(!phone) throw new Error("payment_phone_required");
 const {data:purchase,error}=await supabaseAdmin.from("tenant_live_message_purchases").insert({tenant_id:tenant.id,message_quantity:data.quantity,unit_price_fcfa:unitPrice,provider:"fedapay",status:"pending"}).select("id").single();
 if(error||!purchase) throw new Error("purchase_create_failed");
 const base=resolveFedaPayBase(process.env["FEDAPAY_ENV"],key);
 const origin=trustedAppOrigin();
 let response: Response;
 try {
  response=await fetch(`${base}/v1/transactions`,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(30000),body:JSON.stringify({
   description:`ElooGo Live — ${data.quantity} messages`,items:1,amount:total,currency:{iso:"XOF"},
   callback_url:`${origin}/app/${tenant.slug}/billing?live_messages=return`,
   customer:{email,firstname:"Client",lastname:"ElooGo",phone_number:phone},
   custom_metadata:{type:"live_chat_messages",tenant_id:tenant.id,purchase_id:purchase.id,quantity:data.quantity,amount:total,currency:"XOF"}
  })});
 } catch(error) {
  console.error("FedaPay Live transaction request timed out",error instanceof Error?error.name:"unknown");
  throw new Error("payment_provider_timeout");
 }
 const json=await response.json().catch(()=>null) as Record<string,any>|null;
 const tx=json?.["v1/transaction"]??json?.transaction??json?.data?.transaction??json?.data??json;
 if(!response.ok||!tx?.id){
  await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",purchase.id);
  throw new Error("payment_provider_error");
 }
 const providerReference=String(tx.id);
 const {error:referenceError}=await supabaseAdmin.from("tenant_live_message_purchases").update({provider_reference:providerReference}).eq("id",purchase.id);
 if(referenceError) console.error("FedaPay Live reference persistence deferred",referenceError.code);
 let tokenResponse: Response;
 try {
  tokenResponse=await fetch(`${base}/v1/transactions/${encodeURIComponent(providerReference)}/token`,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(30000)});
 } catch(error) {
  console.error("FedaPay Live token request timed out",error instanceof Error?error.name:"unknown");
  throw new Error("payment_provider_timeout");
 }
 const tokenJson=await tokenResponse.json().catch(()=>null) as Record<string,any>|null;
 const url=tokenJson?.["v1/transaction"]?.payment_url??tokenJson?.transaction?.payment_url??tokenJson?.payment_url??tokenJson?.url;
 if(!tokenResponse.ok||typeof url!=="string"||!url.startsWith("https://")) throw new Error("payment_provider_error");
 return {status:"redirect" as const,url,total_fcfa:total,quantity:data.quantity};
});

export const getPendingQosPayLivePurchase = createServerFn({method:"GET"})
.middleware([requireSupabaseAuth])
.inputValidator((d:unknown)=>z.object({tenantId:z.string().uuid()}).parse(d))
.handler(async({data,context})=>{
 const {data:allowed}=await context.supabase.rpc("has_tenant_permission",{_tenant:data.tenantId,_perm:"billing.manage"});
 if(!allowed) throw new Error("forbidden");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const {data:rows,error}=await supabaseAdmin.from("payment_events").select("payload").eq("type","qospay.live.intent").contains("payload",{tenantId:data.tenantId}).order("created_at",{ascending:false}).limit(20);
 if(error) throw new Error("payment_intent_lookup_failed");
 for(const row of rows??[]){
  const payload=row.payload as Record<string,unknown>;
  const transRef=String(payload.transRef??""),status=String(payload.status??"pending");
  if(/^ELG[0-9A-F]{15}$/i.test(transRef)&&["pending","review_required"].includes(status)) return {transRef,status:status as "pending"|"review_required"};
 }
 return null;
});

export const checkQosPayLivePurchaseStatus = createServerFn({method:"POST"})
.middleware([requireSupabaseAuth])
.inputValidator((d:unknown)=>z.object({tenantId:z.string().uuid(),transRef:z.string().regex(/^ELG[0-9A-F]{15}$/i)}).parse(d))
.handler(async({data,context})=>{
 const {data:allowed}=await context.supabase.rpc("has_tenant_permission",{_tenant:data.tenantId,_perm:"billing.manage"});
 if(!allowed) throw new Error("forbidden");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const {data:intent,error}=await supabaseAdmin.from("payment_events").select("payload").eq("id","qospay_live_intent_"+data.transRef).eq("type","qospay.live.intent").maybeSingle();
 if(error||!intent?.payload) throw new Error("payment_intent_not_found");
 const payload=intent.payload as Record<string,unknown>;
 if(String(payload.tenantId)!==data.tenantId) throw new Error("forbidden");
 if(payload.status==="paid") return {status:"paid" as const};
 const status=await getQosPayTransactionStatus(data.transRef);
 if(status.transRef&&String(status.transRef)!==data.transRef) throw new Error("payment_reference_mismatch");
 const normalized=normalizeQosPayTransactionStatus(status);
 const now=new Date().toISOString();
 const persist=async(state:string,extra:Record<string,unknown>={})=>{
  const next={...payload,...extra,status:state,lastCheckedAt:now};
  await supabaseAdmin.from("payment_events").update({payload:next as never}).eq("id","qospay_live_intent_"+data.transRef);
  if(typeof payload.idempotencyKey==="string") await supabaseAdmin.from("payment_events").update({payload:next as never}).eq("id","qospay_live_request_"+payload.idempotencyKey);
  return next;
 };
 if(normalized==="PENDING") return {status:"pending" as const};
 if(normalized==="FAILED"){
  await persist("failed");
  await supabaseAdmin.from("tenant_live_message_purchases").update({status:"failed"}).eq("id",String(payload.purchaseId)).eq("tenant_id",data.tenantId);
  return {status:"failed" as const};
 }
 if(normalized!=="SUCCESSFUL"){await persist("review_required");return {status:"review_required" as const};}
 const {data:purchase,error:purchaseError}=await supabaseAdmin.from("tenant_live_message_purchases")
  .select("id,tenant_id,message_quantity,total_fcfa,status,provider,provider_reference").eq("id",String(payload.purchaseId)).maybeSingle();
 if(purchaseError||!purchase||purchase.tenant_id!==data.tenantId||purchase.provider!=="qospay"||purchase.provider_reference!==data.transRef||Number(purchase.message_quantity)!==Number(payload.quantity)||Number(purchase.total_fcfa)!==Number(payload.amount)){
  await persist("review_required",{mismatch:true});return {status:"review_required" as const};
 }
 if(purchase.status==="paid"){await persist("paid");return {status:"paid" as const};}
 if(purchase.status!=="pending"){await persist("review_required",{purchaseStatus:purchase.status});return {status:"review_required" as const};}
 const actual=Number(status.requestedAmount??status.amount);
 if(String(payload.currency).toUpperCase()!=="XOF"||String(status.currencyCode??"").toUpperCase()!=="XOF"||!Number.isSafeInteger(actual)||actual!==Number(payload.amount)){
  await persist("review_required",{mismatch:true});return {status:"review_required" as const};
 }
 const {error:creditError}=await supabaseAdmin.rpc("confirm_live_message_purchase",{p_purchase_id:String(payload.purchaseId),p_provider_reference:"qospay_"+data.transRef,p_paid_amount:actual});
 if(creditError){console.error("QOSPAY Live credit confirmation failed",{transRef:data.transRef,code:creditError.code});await persist("review_required");return {status:"review_required" as const};}
 await persist("paid");
 return {status:"paid" as const};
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
