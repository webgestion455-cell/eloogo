import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
function admin(){return import("@/integrations/supabase/client.server").then(({supabaseAdmin})=>supabaseAdmin as unknown as SupabaseClient<any>);}
async function identity(request:Request,db:SupabaseClient<any>){
 const token=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(token){const {data,error}=await db.auth.getUser(token);if(error||!data.user?.id)throw new Error("MARKETPLACE_AUTH_INVALID");return {buyerId:data.user.id,email:data.user.email??null,guestHash:null as string|null};}
 const guestToken=request.headers.get("x-marketplace-guest-token")??"";
 if(!/^[A-Za-z0-9_-]{32,160}$/.test(guestToken))throw new Error("MARKETPLACE_GUEST_TOKEN_REQUIRED");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(guestToken));
 const guestHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
 return {buyerId:null,email:null,guestHash};
}
const checkoutSchema=z.object({
 currency:z.string().regex(/^[A-Z]{3}$/),buyerEmail:z.string().email().max(254),idempotencyKey:z.string().min(16).max(160),
 shippingAddress:z.object({fullName:z.string().trim().min(2).max(120),phone:z.string().trim().min(6).max(40),line1:z.string().trim().min(3).max(180),line2:z.string().trim().max(180).optional(),city:z.string().trim().min(2).max(100),region:z.string().trim().max(100).optional(),postalCode:z.string().trim().max(30).optional(),countryCode:z.string().regex(/^[A-Z]{2}$/)}),
 paymentMethod:z.enum(["cash_on_delivery"])
});
export async function createMarketplaceCheckout(request:Request,input:unknown){
 const v=checkoutSchema.parse(input),db=await admin(),buyer=await identity(request,db);
 if(buyer.buyerId&&buyer.email?.toLowerCase()!==v.buyerEmail.toLowerCase())throw new Error("MARKETPLACE_BUYER_EMAIL_MISMATCH");
 const {data:country,error:ce}=await db.from("mp_countries").select("enabled,payments_ready,shipping_ready,compliance_reviewed").eq("country_code",v.shippingAddress.countryCode).maybeSingle();
 if(ce)throw new Error("MARKETPLACE_COUNTRY_LOOKUP_FAILED");
 if(!country?.enabled||!country.payments_ready||!country.shipping_ready||!country.compliance_reviewed)throw new Error("MARKETPLACE_CHECKOUT_COUNTRY_CLOSED");
 if(v.paymentMethod!=="cash_on_delivery")throw new Error("MARKETPLACE_PAYMENT_METHOD_UNAVAILABLE");
 let cartQuery=db.from("mp_carts").select("id,currency").eq("status","active");
 cartQuery=buyer.buyerId?cartQuery.eq("buyer_user_id",buyer.buyerId):cartQuery.eq("guest_session_hash",buyer.guestHash);
 const {data:cart,error:cartError}=await cartQuery.maybeSingle();
 if(cartError)throw new Error("MARKETPLACE_CART_LOOKUP_FAILED");if(!cart)throw new Error("MARKETPLACE_CART_EMPTY");if(cart.currency!==v.currency)throw new Error("MARKETPLACE_CART_CURRENCY_MISMATCH");
 const {data:items,error:itemError}=await db.from("mp_cart_items").select("id,quantity").eq("cart_id",cart.id);
 if(itemError)throw new Error("MARKETPLACE_CART_ITEMS_LOOKUP_FAILED");if(!items?.length)throw new Error("MARKETPLACE_CART_EMPTY");
 const address=buyer.guestHash?{...v.shippingAddress,guestTokenHash:buyer.guestHash}:v.shippingAddress;
 const {data,error:rpcError}=await db.rpc("mp_create_checkout_order",{p_buyer_user_id:buyer.buyerId,p_buyer_email:v.buyerEmail,p_cart_id:cart.id,p_currency:v.currency,p_idempotency_key:v.idempotencyKey,p_shipping_address:address,p_payment_provider:"cash_on_delivery"});
 if(rpcError||!data){const message=rpcError?.message||"";if(message.includes("guest_access"))throw new Error("MARKETPLACE_GUEST_TOKEN_REQUIRED");if(message.includes("commission"))throw new Error("MARKETPLACE_COMMISSION_NOT_CONFIGURED");if(message.includes("shipping_rate"))throw new Error("MARKETPLACE_SHIPPING_RATE_MISSING");if(message.includes("stock"))throw new Error("MARKETPLACE_INSUFFICIENT_STOCK");if(message.includes("country"))throw new Error("MARKETPLACE_CHECKOUT_COUNTRY_CLOSED");if(message.includes("currency"))throw new Error("MARKETPLACE_CART_CURRENCY_MISMATCH");console.error("[marketplace/checkout] order transaction failed",rpcError);throw new Error("MARKETPLACE_CHECKOUT_FAILED");}
 return data;
}
