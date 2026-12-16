import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {resolveFedaPayBase} from "@/lib/fedapay-environment";
import {resolveFedaPayPhone} from "@/lib/fedapay-customer";
import {trustedAppOrigin} from "@/lib/trusted-origin.server";
import {visibleMethods} from "@/lib/payment-visibility.server";
import {evaluateSecureAuthorization,evaluateSecureIdempotency} from "@/lib/server/secure-core";
import {recordSecureAuditEvent} from "@/lib/server/security-audit";
import {prepareDistributedJob} from "@/lib/server/distributed-jobs";
import {assessMarketplaceFraud,attachFraudAssessmentToOrder} from "@/lib/server/fraud-assessment.server";
function admin(){return import("@/integrations/supabase/client.server").then(({supabaseAdmin})=>supabaseAdmin as unknown as SupabaseClient<any>);}
async function identity(request:Request,db:SupabaseClient<any>){
 const token=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(token){
  const [{data:userData,error:userError},{data:claimData,error:claimError}]=await Promise.all([
   db.auth.getUser(token),db.auth.getClaims(token)
  ]);
  if(userError||claimError||!userData.user?.id||claimData?.claims?.sub!==userData.user.id)throw new Error("MARKETPLACE_AUTH_INVALID");
  const aal=claimData.claims.aal==="aal2"?2:claimData.claims.aal==="aal1"?1:0;
  const decision=evaluateSecureAuthorization({
   actor_id:userData.user.id,actor_tenant_id:"platform",resource_tenant_id:"platform",
   membership_active:true,granted_permissions:["auth.session"],required_permission:"auth.session",
   aal,require_aal2:false
  });
  if(!decision.allow){
   try{await recordSecureAuditEvent({actor_id:userData.user.id,action:"marketplace.checkout.session_denied",target_type:"session",target_id:typeof claimData.claims.session_id==="string"?claimData.claims.session_id:userData.user.id,outcome:"denied",policy_code:decision.code});}
   catch(auditError){console.error("[Secure Core] Marketplace session audit failed",auditError);}
   throw new Error("MARKETPLACE_AUTH_INVALID");
  }
  return {buyerId:userData.user.id,email:userData.user.email??null,guestHash:null as string|null};
 }
 const guestToken=request.headers.get("x-marketplace-guest-token")??"";
 if(!/^[A-Za-z0-9_-]{32,160}$/.test(guestToken))throw new Error("MARKETPLACE_GUEST_TOKEN_REQUIRED");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(guestToken));
 const guestHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
 return {buyerId:null,email:null,guestHash};
}
const checkoutSchema=z.object({
 currency:z.literal("XOF"),buyerEmail:z.string().email().max(254),idempotencyKey:z.string().min(16).max(128).regex(/^[A-Za-z0-9_.-]+$/),
 shippingAddress:z.object({fullName:z.string().trim().min(2).max(120),phone:z.string().trim().min(8).max(40),line1:z.string().trim().min(3).max(180).optional(),line2:z.string().trim().max(180).optional(),city:z.string().trim().min(2).max(100).optional(),region:z.string().trim().max(100).optional(),postalCode:z.string().trim().max(30).optional(),countryCode:z.enum(["BJ","BF","CI","ML","NE","SN","TG"]),latitude:z.number().min(-90).max(90).optional(),longitude:z.number().min(-180).max(180).optional()}),
 paymentMethod:z.literal("fedapay")
});
function transactionObject(payload:any){return payload?.["v1/transaction"]??payload?.transaction??payload;}
function tokenObject(payload:any){return payload?.["v1/token"]??payload?.token??payload;}
async function resolveMarketplaceShippingDistances(db:SupabaseClient<any>,cartId:string,destination:{latitude:number;longitude:number}){
 const {data:lines,error:linesError}=await db.from("mp_cart_items").select("variant_id").eq("cart_id",cartId);
 if(linesError||!lines?.length)throw new Error("MARKETPLACE_CART_ITEMS_LOOKUP_FAILED");
 const variantIds=[...new Set(lines.map((line:any)=>line.variant_id).filter(Boolean))];
 const {data:variants,error:variantsError}=await db.from("mp_product_variants").select("id,product_id").in("id",variantIds);
 if(variantsError||!variants?.length)throw new Error("MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE");
 const productIds=[...new Set(variants.map((v:any)=>v.product_id))];
 const {data:products,error:productsError}=await db.from("mp_products").select("id,store_id,product_type").in("id",productIds);
 if(productsError||!products?.length)throw new Error("MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE");
 const physicalProducts=products.filter((p:any)=>p.product_type!=="digital");
 if(!physicalProducts.length)return {};
 const storeIds=[...new Set(physicalProducts.map((p:any)=>p.store_id))];
 const {data:stores,error:storesError}=await db.from("mp_stores").select("id,seller_account_id").in("id",storeIds);
 if(storesError||!stores?.length)throw new Error("MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE");
 const sellerIds=[...new Set(stores.map((s:any)=>s.seller_account_id))];
 const {data:sellers,error:sellersError}=await db.from("mp_seller_accounts").select("id,tenant_id").in("id",sellerIds);
 if(sellersError||!sellers?.length)throw new Error("MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE");
 const tenantIds=[...new Set(sellers.map((s:any)=>s.tenant_id).filter(Boolean))];
 const {data:profiles,error:profilesError}=await db.from("delivery_profiles").select("tenant_id,origin_lat,origin_lng").in("tenant_id",tenantIds);
 if(profilesError)throw new Error("MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE");
 const distances:Record<string,number>={};
 for(const store of stores){
  const seller=sellers.find((s:any)=>s.id===store.seller_account_id);
  const origin=profiles?.find((p:any)=>p.tenant_id===seller?.tenant_id&&Number.isFinite(Number(p.origin_lat))&&Number.isFinite(Number(p.origin_lng)));
  if(!origin)throw new Error("MARKETPLACE_SHIPPING_ORIGIN_MISSING");
  const coordinates=[Number(origin.origin_lng)+","+Number(origin.origin_lat),destination.longitude+","+destination.latitude].join(";");
  const response=await fetch("https://router.project-osrm.org/route/v1/driving/"+coordinates+"?overview=false",{headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
  const route=await response.json().catch(()=>null);
  const meters=route?.routes?.[0]?.distance;
  if(!response.ok||!Number.isFinite(meters)||meters<=0)throw new Error("MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE");
  distances[store.id]=meters/1000;
 }
 return distances;
}
export async function createMarketplaceCheckout(request:Request,input:unknown){
 const v=checkoutSchema.parse(input),db=await admin(),buyer=await identity(request,db);
 const requestDigestBytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(v)));
 const requestDigest=Array.from(new Uint8Array(requestDigestBytes),b=>b.toString(16).padStart(2,"0")).join("");
 const idempotencyDecision=evaluateSecureIdempotency({key:v.idempotencyKey,request_digest:requestDigest,existing_digest:null});
 if(!idempotencyDecision.accept)throw new Error("MARKETPLACE_IDEMPOTENCY_INVALID");

 if(buyer.buyerId&&buyer.email?.toLowerCase()!==v.buyerEmail.toLowerCase())throw new Error("MARKETPLACE_BUYER_EMAIL_MISMATCH");
 const key=process.env["FEDAPAY_SECRET_KEY"],webhookSecret=process.env["FEDAPAY_WEBHOOK_SECRET"];
 const methods=await visibleMethods();
 if(!methods.fedapay||!key||!webhookSecret)throw new Error("MARKETPLACE_PAYMENT_PROVIDER_NOT_CONFIGURED");
 const base=resolveFedaPayBase(process.env["FEDAPAY_ENV"],key);
 const phone=resolveFedaPayPhone(v.shippingAddress.phone,v.shippingAddress.countryCode);
 if(!phone||phone.country!==v.shippingAddress.countryCode.toLowerCase())throw new Error("MARKETPLACE_PHONE_INVALID");

 let cartQuery=db.from("mp_carts").select("id,currency").eq("status","active");
 cartQuery=buyer.buyerId?cartQuery.eq("buyer_user_id",buyer.buyerId):cartQuery.eq("guest_session_hash",buyer.guestHash);
 const {data:cart,error:cartError}=await cartQuery.maybeSingle();
 if(cartError)throw new Error("MARKETPLACE_CART_LOOKUP_FAILED");if(!cart)throw new Error("MARKETPLACE_CART_EMPTY");if(cart.currency!==v.currency)throw new Error("MARKETPLACE_CART_CURRENCY_MISMATCH");
 const {data:items,error:itemError}=await db.from("mp_cart_items").select("id,quantity,variant_id").eq("cart_id",cart.id);
 if(itemError)throw new Error("MARKETPLACE_CART_ITEMS_LOOKUP_FAILED");if(!items?.length)throw new Error("MARKETPLACE_CART_EMPTY");
 const {data:cartVariants,error:cartVariantsError}=await db.from("mp_product_variants").select("id,product:mp_products!inner(product_type)").in("id",items.map((line:any)=>line.variant_id));
 if(cartVariantsError||!cartVariants?.length)throw new Error("MARKETPLACE_CART_PRICING_LOOKUP_FAILED");
 const productTypeByVariant=new Map(cartVariants.map((v:any)=>{const p=Array.isArray(v.product)?v.product[0]:v.product;return [v.id,p?.product_type??"physical"];}));
 const hasPhysical=items.some((line:any)=>productTypeByVariant.get(line.variant_id)!=="digital");
 const hasDigital=items.some((line:any)=>productTypeByVariant.get(line.variant_id)==="digital");
 const {data:country,error:ce}=await db.from("mp_countries").select("enabled,payments_ready,seller_payouts_ready,shipping_ready,compliance_reviewed,default_currency").eq("country_code",v.shippingAddress.countryCode).maybeSingle();
 if(ce)throw new Error("MARKETPLACE_COUNTRY_LOOKUP_FAILED");
 if(!country?.enabled||!country.payments_ready||!country.seller_payouts_ready||(hasPhysical&&!country.shipping_ready)||!country.compliance_reviewed||country.default_currency!=="XOF")throw new Error("MARKETPLACE_CHECKOUT_COUNTRY_CLOSED");
 if(hasPhysical&&(!v.shippingAddress.line1||!v.shippingAddress.city||v.shippingAddress.latitude===undefined||v.shippingAddress.longitude===undefined))throw new Error("MARKETPLACE_SHIPPING_ADDRESS_INVALID");
 if(hasDigital&&!hasPhysical&&v.paymentMethod!=="fedapay")throw new Error("MARKETPLACE_DIGITAL_PAYMENT_REQUIRED");
 const shippingDistancesKm=hasPhysical?await resolveMarketplaceShippingDistances(db,cart.id,{latitude:v.shippingAddress.latitude!,longitude:v.shippingAddress.longitude!}):{};
 const variantIds=[...new Set(items.map((line:any)=>line.variant_id).filter(Boolean))];
 const {data:variants,error:variantError}=await db.from("mp_product_variants").select("id,product_id,price_minor").in("id",variantIds);
 if(variantError||!variants?.length)throw new Error("MARKETPLACE_CART_PRICING_LOOKUP_FAILED");
 const productIds=[...new Set(variants.map((variant:any)=>variant.product_id))];
 const {data:productPrices,error:productPriceError}=await db.from("mp_products").select("id,price_minor").in("id",productIds);
 if(productPriceError||!productPrices?.length)throw new Error("MARKETPLACE_CART_PRICING_LOOKUP_FAILED");
 const basePrices=new Map(productPrices.map((product:any)=>[product.id,Number(product.price_minor)]));
 const prices=new Map(variants.map((variant:any)=>[variant.id,Number(variant.price_minor??basePrices.get(variant.product_id))]));
 let amountMinor=0;
 let itemQuantity=0;
 for(const line of items){
  const unitPrice=prices.get(line.variant_id);
  if(typeof unitPrice!=="number"||!Number.isSafeInteger(unitPrice)||unitPrice<0||!Number.isSafeInteger(line.quantity)||line.quantity<1)throw new Error("MARKETPLACE_CART_PRICING_INVALID");
  const lineTotal=unitPrice*line.quantity;
  if(!Number.isSafeInteger(lineTotal)||!Number.isSafeInteger(amountMinor+lineTotal))throw new Error("MARKETPLACE_CART_TOTAL_UNSAFE");
  amountMinor+=lineTotal;
  if(!Number.isSafeInteger(itemQuantity+line.quantity))throw new Error("MARKETPLACE_CART_QUANTITY_UNSAFE");
  itemQuantity+=line.quantity;
 }
 const cartSnapshot=items.map((line:any)=>({
  variant_id:String(line.variant_id),
  quantity:line.quantity,
  unit_price_minor:prices.get(line.variant_id)
 })).sort((a:any,b:any)=>a.variant_id.localeCompare(b.variant_id));
 const stableShippingDistances=Object.fromEntries(Object.entries(shippingDistancesKm).sort(([a],[b])=>a.localeCompare(b)));
 const fraudDigestBytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify({
  request_digest:requestDigest,
  actor_scope:buyer.buyerId??("guest:"+buyer.guestHash),
  cart_id:cart.id,
  lines:cartSnapshot,
  shipping_distances_km:stableShippingDistances
 })));
 const fraudDigest=Array.from(new Uint8Array(fraudDigestBytes),b=>b.toString(16).padStart(2,"0")).join("");
 const velocitySince=new Date(Date.now()-24*60*60*1000).toISOString();
 let velocityQuery=db.from("mp_orders").select("id",{count:"exact",head:true}).gte("created_at",velocitySince);
 velocityQuery=buyer.buyerId?velocityQuery.eq("buyer_user_id",buyer.buyerId):velocityQuery.eq("guest_access_token_hash",buyer.guestHash);
 const {count:orders24h,error:velocityError}=await velocityQuery;
 if(velocityError)throw new Error("MARKETPLACE_FRAUD_VELOCITY_LOOKUP_FAILED");
 const distributedJob=await prepareDistributedJob({
  taskType:"marketplace.checkout",
  actorScope:buyer.buyerId??("guest:"+buyer.guestHash),
  idempotencyKey:v.idempotencyKey,
  payloadDigest:fraudDigest
 });
 const fraudAssessment=await assessMarketplaceFraud(db,buyer,fraudDigest,{
  amount_minor:amountMinor,
  quantity:itemQuantity,
  seller_count:Object.keys(shippingDistancesKm).length,
  orders_24h:orders24h??0,
  is_guest:!buyer.buyerId,
  country_code:v.shippingAddress.countryCode
 });
 const address=buyer.guestHash?{...v.shippingAddress,guestTokenHash:buyer.guestHash,shippingDistancesKm,secureRequestDigest:requestDigest,distributedJobId:distributedJob.jobId}:{...v.shippingAddress,shippingDistancesKm,secureRequestDigest:requestDigest,distributedJobId:distributedJob.jobId};
 const {data:order,error:rpcError}=await db.rpc("mp_create_checkout_order",{p_buyer_user_id:buyer.buyerId,p_buyer_email:v.buyerEmail,p_cart_id:cart.id,p_currency:v.currency,p_idempotency_key:v.idempotencyKey,p_shipping_address:address,p_payment_provider:"fedapay"});
 if(rpcError||!order){const message=rpcError?.message||"";if(message.includes("guest_access"))throw new Error("MARKETPLACE_GUEST_TOKEN_REQUIRED");if(message.includes("commission"))throw new Error("MARKETPLACE_COMMISSION_NOT_CONFIGURED");if(message.includes("shipping_rate"))throw new Error("MARKETPLACE_SHIPPING_RATE_MISSING");if(message.includes("shipping_origin"))throw new Error("MARKETPLACE_SHIPPING_ORIGIN_MISSING");if(message.includes("shipping_destination"))throw new Error("MARKETPLACE_SHIPPING_DESTINATION_INVALID");if(message.includes("shipping_route"))throw new Error("MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE");if(message.includes("stock"))throw new Error("MARKETPLACE_INSUFFICIENT_STOCK");if(message.includes("country"))throw new Error("MARKETPLACE_CHECKOUT_COUNTRY_CLOSED");if(message.includes("currency"))throw new Error("MARKETPLACE_CART_CURRENCY_MISMATCH");console.error("[marketplace/checkout] order transaction failed",rpcError);throw new Error("MARKETPLACE_CHECKOUT_FAILED");}
 await attachFraudAssessmentToOrder(db,fraudAssessment.id,order.order_id);
 if(order.status==="paid")return {order_id:order.order_id,order_number:order.order_number,status:order.status,grand_total_minor:order.grand_total_minor,currency:order.currency,payment_provider:"fedapay",checkout_url:null};
 if(order.status!=="pending_payment")throw new Error("MARKETPLACE_ORDER_NOT_PAYABLE");
 if(!Number.isSafeInteger(Number(order.grand_total_minor)))throw new Error("MARKETPLACE_ORDER_TOTAL_UNSAFE");
 const paymentKey=v.idempotencyKey+":payment";
 const {data:attempt,error:attemptError}=await db.from("mp_payment_attempts").select("id,provider_reference,status,provider_payload").eq("order_id",order.order_id).eq("idempotency_key",paymentKey).maybeSingle();
 if(attemptError||!attempt)throw new Error("MARKETPLACE_PAYMENT_ATTEMPT_MISSING");
 let paymentUrl=typeof attempt.provider_payload?.payment_url==="string"?attempt.provider_payload.payment_url:"";
 let transactionId=attempt.provider_reference;
 try{
  if(!transactionId){
   const [firstName,...lastParts]=v.shippingAddress.fullName.split(/\s+/);
   const lastName=lastParts.join(" ")||"Client";
   const callbackUrl=new URL("/api/public/fedapay-return",trustedAppOrigin());callbackUrl.searchParams.set("mp_order",order.order_number);
   const createResponse=await fetch(base+"/v1/transactions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({description:"ElooGo Marketplace - "+order.order_number,amount:Number(order.grand_total_minor),currency:{iso:"XOF"},callback_url:callbackUrl.toString(),customer:{firstname:firstName,lastname:lastName,email:v.buyerEmail,phone_number:{number:phone.number,country:phone.country}},custom_metadata:{type:"mp_marketplace_order",mp_order_id:order.order_id,mp_payment_attempt_id:attempt.id,buyer_user_id:buyer.buyerId??"",guest_token_hash:buyer.guestHash??"",currency:"XOF",idempotency_key:v.idempotencyKey}}),signal:AbortSignal.timeout(15000)});
   const createPayload=await createResponse.json().catch(()=>({}));
   const tx=transactionObject(createPayload);
   if(!createResponse.ok||!tx?.id)throw new Error("FEDAPAY_TRANSACTION_CREATE_FAILED");
   transactionId=String(tx.id);
   const {error:updateError}=await db.from("mp_payment_attempts").update({provider_reference:transactionId,provider_payload:{transaction_id:transactionId,provider_status:tx.status??"pending"}}).eq("id",attempt.id);
   if(updateError)throw new Error("MARKETPLACE_PAYMENT_REFERENCE_SAVE_FAILED");
  }
  if(!paymentUrl){
   const tokenResponse=await fetch(base+"/v1/transactions/"+encodeURIComponent(transactionId)+"/token",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000)});
   const tokenPayload=await tokenResponse.json().catch(()=>({}));const paymentToken=tokenObject(tokenPayload);
   if(!tokenResponse.ok||typeof paymentToken?.url!=="string"||!/^https:\/\//i.test(paymentToken.url))throw new Error("FEDAPAY_PAYMENT_LINK_FAILED");
   paymentUrl=paymentToken.url;
   const {error:updateError}=await db.from("mp_payment_attempts").update({provider_payload:{transaction_id:transactionId,payment_url:paymentUrl}}).eq("id",attempt.id);
   if(updateError)throw new Error("MARKETPLACE_PAYMENT_LINK_SAVE_FAILED");
  }
 }catch(error){
  console.error("[marketplace/payment] FedaPay initiation failed",error instanceof Error?error.message:"unknown");
  return {order_id:order.order_id,order_number:order.order_number,status:order.status,grand_total_minor:order.grand_total_minor,currency:order.currency,payment_provider:"fedapay",checkout_url:null,payment_error:"PAYMENT_RETRY_AVAILABLE"};
 }
 return {order_id:order.order_id,order_number:order.order_number,status:order.status,grand_total_minor:order.grand_total_minor,currency:order.currency,payment_provider:"fedapay",checkout_url:paymentUrl};
}

export async function retryMarketplacePayment(request:Request,orderNumber:string){
 const db=await admin(),buyer=await identity(request,db);
 const {data:order,error:orderError}=await db.from("mp_orders").select("id,order_number,buyer_user_id,guest_access_token_hash,buyer_email,currency,grand_total_minor,status,shipping_address,billing_details").eq("order_number",orderNumber).maybeSingle();
 if(orderError)throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");
 if(!order)throw new Error("MARKETPLACE_ORDER_NOT_FOUND");
 const matches=buyer.buyerId?order.buyer_user_id===buyer.buyerId:order.buyer_user_id===null&&order.guest_access_token_hash===buyer.guestHash;
 if(!matches)throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
 if(order.status==="paid")return {order_number:order.order_number,status:"paid",checkout_url:null};
 if(order.status!=="pending_payment"||order.currency!=="XOF")throw new Error("MARKETPLACE_ORDER_NOT_PAYABLE");
 const key=process.env["FEDAPAY_SECRET_KEY"],webhookSecret=process.env["FEDAPAY_WEBHOOK_SECRET"];
 const methods=await visibleMethods();
 if(!methods.fedapay||!key||!webhookSecret)throw new Error("MARKETPLACE_PAYMENT_PROVIDER_NOT_CONFIGURED");
 const base=resolveFedaPayBase(process.env["FEDAPAY_ENV"],key);
 const address=(order.shipping_address??{}) as any;
 const billing=(order.billing_details??{}) as any;
 const contact={...billing,...address};
 const phone=resolveFedaPayPhone(String(contact.phone??""),String(contact.countryCode??""));
 if(!phone)throw new Error("MARKETPLACE_PHONE_INVALID");
 const {data:country,error:countryError}=await db.from("mp_countries").select("enabled,payments_ready,seller_payouts_ready,shipping_ready,compliance_reviewed").eq("country_code",contact.countryCode).maybeSingle();
 if(countryError||!country?.enabled||!country.payments_ready||!country.seller_payouts_ready||(order.shipping_address!==null&&!country.shipping_ready)||!country.compliance_reviewed)throw new Error("MARKETPLACE_CHECKOUT_COUNTRY_CLOSED");
 const {data:attempt,error:attemptError}=await db.from("mp_payment_attempts").select("id,provider,provider_reference,status,provider_payload").eq("order_id",order.id).eq("provider","fedapay").order("created_at",{ascending:false}).limit(1).maybeSingle();
 if(attemptError||!attempt)throw new Error("MARKETPLACE_PAYMENT_ATTEMPT_MISSING");
 let paymentUrl=typeof attempt.provider_payload?.payment_url==="string"?attempt.provider_payload.payment_url:"";
 let transactionId=attempt.provider_reference;
 try{
  if(!transactionId){
   const [firstName,...lastParts]=String(contact.fullName??"Client").split(/\s+/);
   const callbackUrl=new URL("/api/public/fedapay-return",trustedAppOrigin());callbackUrl.searchParams.set("mp_order",order.order_number);
   const response=await fetch(base+"/v1/transactions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({description:"ElooGo Marketplace - "+order.order_number,amount:Number(order.grand_total_minor),currency:{iso:"XOF"},callback_url:callbackUrl.toString(),customer:{firstname:firstName,lastname:lastParts.join(" ")||"Client",email:order.buyer_email,phone_number:{number:phone.number,country:phone.country}},custom_metadata:{type:"mp_marketplace_order",mp_order_id:order.id,mp_payment_attempt_id:attempt.id,buyer_user_id:buyer.buyerId??"",guest_token_hash:buyer.guestHash??"",currency:"XOF"}}),signal:AbortSignal.timeout(15000)});
   const payload=await response.json().catch(()=>({})),tx=transactionObject(payload);
   if(!response.ok||!tx?.id)throw new Error("FEDAPAY_TRANSACTION_CREATE_FAILED");
   transactionId=String(tx.id);
   const {error}=await db.from("mp_payment_attempts").update({provider_reference:transactionId,status:"pending",provider_payload:{transaction_id:transactionId,provider_status:tx.status??"pending"}}).eq("id",attempt.id);
   if(error)throw new Error("MARKETPLACE_PAYMENT_REFERENCE_SAVE_FAILED");
  }
  if(!paymentUrl){
   const response=await fetch(base+"/v1/transactions/"+encodeURIComponent(transactionId)+"/token",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(15000)});
   const payload=await response.json().catch(()=>({})),token=tokenObject(payload);
   if(!response.ok||typeof token?.url!=="string"||!/^https:\/\//i.test(token.url))throw new Error("FEDAPAY_PAYMENT_LINK_FAILED");
   paymentUrl=token.url;
   const {error}=await db.from("mp_payment_attempts").update({status:"pending",provider_payload:{transaction_id:transactionId,payment_url:paymentUrl}}).eq("id",attempt.id);
   if(error)throw new Error("MARKETPLACE_PAYMENT_LINK_SAVE_FAILED");
  }
 }catch(error){console.error("[marketplace/payment-retry] failed",error instanceof Error?error.message:"unknown");throw error instanceof Error&&error.message.startsWith("FEDAPAY_")?error:new Error("MARKETPLACE_PAYMENT_RETRY_FAILED");}
 return {order_number:order.order_number,status:order.status,checkout_url:paymentUrl};
}
