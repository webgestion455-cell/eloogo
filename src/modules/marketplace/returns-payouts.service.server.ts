import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAuthenticatedSession } from "@/lib/server/authorization";
function admin(){return import("@/integrations/supabase/client.server").then(({supabaseAdmin})=>supabaseAdmin as unknown as SupabaseClient<any>);}
async function identity(request:Request,db:SupabaseClient<any>){const token=/^Bearer\\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];if(!token)throw new Error("MARKETPLACE_AUTH_REQUIRED");const session=await authorizeAuthenticatedSession(db,token);if(!session)throw new Error("MARKETPLACE_AUTH_INVALID");return session.userId;}
async function sellerFor(userId:string,db:SupabaseClient<any>){const {data,error}=await db.from("mp_seller_accounts").select("id,status,verification_status,tenant_id").eq("owner_user_id",userId).maybeSingle();if(error)throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");if(!data)throw new Error("MARKETPLACE_SELLER_NOT_FOUND");return data;}
const payoutSchema=z.object({
 amountMinor:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
 currency:z.literal("XOF"),
 payoutMethod:z.enum(["mobile_money","bank_transfer"]),
 recipientName:z.string().trim().min(2).max(120),
 recipientPhone:z.string().trim().min(6).max(30).optional(),
 recipientOperator:z.string().trim().min(2).max(40).optional(),
 bankName:z.string().trim().min(2).max(120).optional(),
 bankIban:z.string().trim().min(8).max(80).optional(),
 idempotencyKey:z.string().min(16).max(160)
}).superRefine((v,ctx)=>{
 if(v.payoutMethod==="mobile_money"&&(!v.recipientPhone||!v.recipientOperator))ctx.addIssue({code:"custom",message:"MARKETPLACE_PAYOUT_MOBILE_DESTINATION_REQUIRED"});
 if(v.payoutMethod==="bank_transfer"&&(!v.bankName||!v.bankIban))ctx.addIssue({code:"custom",message:"MARKETPLACE_PAYOUT_BANK_DESTINATION_REQUIRED"});
});
export async function requestMarketplacePayout(request:Request,input:unknown){
 const v=payoutSchema.parse(input),db=await admin(),userId=await identity(request,db),seller=await sellerFor(userId,db);
 if(seller.status!=="active"||seller.verification_status!=="verified")throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
 if(!seller.tenant_id)throw new Error("MARKETPLACE_SELLER_TENANT_LINK_REQUIRED");
 const {data,error}=await db.rpc("mp_request_seller_payout",{
  p_seller_account_id:seller.id,p_owner_user_id:userId,p_amount_minor:v.amountMinor,p_currency:v.currency,
  p_payout_method:v.payoutMethod,p_recipient_name:v.recipientName,p_recipient_phone:v.recipientPhone??null,
  p_recipient_operator:v.recipientOperator??null,p_bank_name:v.bankName??null,p_bank_iban:v.bankIban??null,
  p_idempotency_key:v.idempotencyKey
 });
 if(error){const message=error.message??"";if(message.includes("amount_exceeds_balance"))throw new Error("MARKETPLACE_PAYOUT_AMOUNT_EXCEEDS_BALANCE");if(message.includes("tenant_link"))throw new Error("MARKETPLACE_SELLER_TENANT_LINK_REQUIRED");if(message.includes("destination"))throw new Error("MARKETPLACE_PAYOUT_DESTINATION_INVALID");if(message.includes("not_verified"))throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");if(message.includes("currency"))throw new Error("MARKETPLACE_PAYOUT_CURRENCY_UNSUPPORTED");console.error("[marketplace/payout] SaaS payout request failed",message);throw new Error("MARKETPLACE_PAYOUT_CREATE_FAILED");}
 return data;
}
const returnSchema=z.object({sellerOrderId:z.string().uuid(),orderItemId:z.string().uuid().optional(),reasonCode:z.enum(["damaged","wrong_item","not_as_described","not_received","changed_mind","other"]),message:z.string().trim().max(2000).default(""),quantity:z.number().int().min(1).max(1000).default(1)});
export async function requestMarketplaceReturn(request:Request,input:unknown){const v=returnSchema.parse(input),db=await admin();
 const bearer=/^Bearer\\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];
 let userId:string|null=null,guestHash:string|null=null;
 if(bearer){const session=await authorizeAuthenticatedSession(db,bearer);if(!session)throw new Error("MARKETPLACE_AUTH_INVALID");userId=session.userId;}
 else{const guest=request.headers.get("x-marketplace-guest-token")??"";if(!/^[A-Za-z0-9_-]{32,160}$/.test(guest))throw new Error("MARKETPLACE_ORDER_ACCESS_REQUIRED");const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(guest));guestHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");}
 const {data:so,error}=await db.from("mp_seller_orders").select("id,order_id,status,items:mp_order_items(id,quantity)").eq("id",v.sellerOrderId).maybeSingle();
 if(error)throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");if(!so)throw new Error("MARKETPLACE_ORDER_NOT_FOUND");
 const {data:order,error:oe}=await db.from("mp_orders").select("id,buyer_user_id,guest_access_token_hash,status").eq("id",so.order_id).maybeSingle();if(oe)throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");if(!order||!(userId?order.buyer_user_id===userId:order.buyer_user_id===null&&order.guest_access_token_hash===guestHash))throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
 if(!["paid","partially_fulfilled","fulfilled","partially_refunded"].includes(order.status))throw new Error("MARKETPLACE_RETURN_WINDOW_CLOSED");
 const items=Array.isArray(so.items)?so.items:[];const selected=v.orderItemId?items.find((x:any)=>x.id===v.orderItemId):items[0];if(!selected)throw new Error("MARKETPLACE_ORDER_ITEM_NOT_FOUND");if(v.quantity>selected.quantity)throw new Error("MARKETPLACE_RETURN_QUANTITY_INVALID");
 const {data,error:insertError}=await db.from("mp_return_requests").insert({order_id:order.id,seller_order_id:so.id,order_item_id:selected.id,buyer_user_id:userId,reason_code:v.reasonCode,buyer_message:v.message,requested_quantity:v.quantity}).select("id,status,created_at").single();if(insertError)throw new Error("MARKETPLACE_RETURN_CREATE_FAILED");return data;
}
