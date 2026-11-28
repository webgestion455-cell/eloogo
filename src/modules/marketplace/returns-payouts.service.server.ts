import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
function admin(){return import("@/integrations/supabase/client.server").then(({supabaseAdmin})=>supabaseAdmin as unknown as SupabaseClient<any>);}
async function identity(request:Request,db:SupabaseClient<any>){const token=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];if(!token)throw new Error("MARKETPLACE_AUTH_REQUIRED");const {data,error}=await db.auth.getUser(token);if(error||!data.user?.id)throw new Error("MARKETPLACE_AUTH_INVALID");return data.user.id;}
async function sellerFor(userId:string,db:SupabaseClient<any>){const {data,error}=await db.from("mp_seller_accounts").select("id,status,verification_status").eq("owner_user_id",userId).maybeSingle();if(error)throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");if(!data)throw new Error("MARKETPLACE_SELLER_NOT_FOUND");return data;}
const payoutSchema=z.object({amountMinor:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),currency:z.string().regex(/^[A-Z]{3}$/),payoutMethod:z.string().trim().min(2).max(40),idempotencyKey:z.string().min(16).max(160)});
export async function requestMarketplacePayout(request:Request,input:unknown){const v=payoutSchema.parse(input),db=await admin(),userId=await identity(request,db),seller=await sellerFor(userId,db);if(seller.status!=="active"||seller.verification_status!=="verified")throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
 const {data:orders,error:oe}=await db.from("mp_seller_orders").select("id,currency,seller_net_minor,status").eq("seller_account_id",seller.id).eq("currency",v.currency).in("status",["delivered"]);
 if(oe)throw new Error("MARKETPLACE_BALANCE_LOOKUP_FAILED");
 const orderIds=(orders??[]).map((o:any)=>o.id);if(!orderIds.length)throw new Error("MARKETPLACE_NO_AVAILABLE_BALANCE");
 const {data:ledger,error:le}=await db.from("mp_ledger_entries").select("seller_order_id,account_kind,direction,amount_minor").in("seller_order_id",orderIds);
 if(le)throw new Error("MARKETPLACE_BALANCE_LOOKUP_FAILED");
 const credits=(ledger??[]).filter((x:any)=>x.account_kind==="seller_payable"&&x.direction==="credit").reduce((n:number,x:any)=>n+Number(x.amount_minor),0);
 const debits=(ledger??[]).filter((x:any)=>x.account_kind==="seller_payable"&&x.direction==="debit").reduce((n:number,x:any)=>n+Number(x.amount_minor),0);
 const {data:pending,error:pe}=await db.from("mp_seller_payouts").select("amount_minor").eq("seller_account_id",seller.id).eq("currency",v.currency).in("status",["requested","approved","processing"]);
 if(pe)throw new Error("MARKETPLACE_PAYOUT_LOOKUP_FAILED");
 const available=credits-debits-(pending??[]).reduce((n:number,x:any)=>n+Number(x.amount_minor),0);
 if(v.amountMinor>available)throw new Error("MARKETPLACE_PAYOUT_AMOUNT_EXCEEDS_BALANCE");
 const {data,error:insertError}=await db.from("mp_seller_payouts").insert({seller_account_id:seller.id,currency:v.currency,amount_minor:v.amountMinor,payout_method:v.payoutMethod,idempotency_key:v.idempotencyKey,status:"requested"}).select("id,status,amount_minor,currency,requested_at").single();
 if(insertError){if(insertError.code==="23505")throw new Error("MARKETPLACE_PAYOUT_DUPLICATE");throw new Error("MARKETPLACE_PAYOUT_CREATE_FAILED");}return data;
}
const returnSchema=z.object({sellerOrderId:z.string().uuid(),orderItemId:z.string().uuid().optional(),reasonCode:z.enum(["damaged","wrong_item","not_as_described","not_received","changed_mind","other"]),message:z.string().trim().max(2000).default(""),quantity:z.number().int().min(1).max(1000).default(1)});
export async function requestMarketplaceReturn(request:Request,input:unknown){const v=returnSchema.parse(input),db=await admin();
 const bearer=/^Bearer\\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];
 let userId:string|null=null,guestHash:string|null=null;
 if(bearer){const {data,error}=await db.auth.getUser(bearer);if(error||!data.user?.id)throw new Error("MARKETPLACE_AUTH_INVALID");userId=data.user.id;}
 else{const guest=request.headers.get("x-marketplace-guest-token")??"";if(!/^[A-Za-z0-9_-]{32,160}$/.test(guest))throw new Error("MARKETPLACE_ORDER_ACCESS_REQUIRED");const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(guest));guestHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");}
 const {data:so,error}=await db.from("mp_seller_orders").select("id,order_id,status,items:mp_order_items(id,quantity)").eq("id",v.sellerOrderId).maybeSingle();
 if(error)throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");if(!so)throw new Error("MARKETPLACE_ORDER_NOT_FOUND");
 const {data:order,error:oe}=await db.from("mp_orders").select("id,buyer_user_id,guest_access_token_hash,status").eq("id",so.order_id).maybeSingle();if(oe)throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");if(!order||!(userId?order.buyer_user_id===userId:order.buyer_user_id===null&&order.guest_access_token_hash===guestHash))throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
 if(!["paid","partially_fulfilled","fulfilled","partially_refunded"].includes(order.status))throw new Error("MARKETPLACE_RETURN_WINDOW_CLOSED");
 const items=Array.isArray(so.items)?so.items:[];const selected=v.orderItemId?items.find((x:any)=>x.id===v.orderItemId):items[0];if(!selected)throw new Error("MARKETPLACE_ORDER_ITEM_NOT_FOUND");if(v.quantity>selected.quantity)throw new Error("MARKETPLACE_RETURN_QUANTITY_INVALID");
 const {data,error:insertError}=await db.from("mp_return_requests").insert({order_id:order.id,seller_order_id:so.id,order_item_id:selected.id,buyer_user_id:userId,reason_code:v.reasonCode,buyer_message:v.message,requested_quantity:v.quantity}).select("id,status,created_at").single();if(insertError)throw new Error("MARKETPLACE_RETURN_CREATE_FAILED");return data;
}
