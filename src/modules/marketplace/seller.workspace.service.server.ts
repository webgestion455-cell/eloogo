import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAuthenticatedSession } from "@/lib/server/authorization";

function adminClient(){return import("@/integrations/supabase/client.server").then(({supabaseAdmin})=>supabaseAdmin as unknown as SupabaseClient<any>);}
async function authenticate(request:Request,db:SupabaseClient<any>){
 const token=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!token)throw new Error("MARKETPLACE_AUTH_REQUIRED");
 const session=await authorizeAuthenticatedSession(db,token);
 if(!session)throw new Error("MARKETPLACE_AUTH_INVALID");
 return session.userId;
}
export async function getMarketplaceSellerWorkspace(request:Request){
 const db=await adminClient(),userId=await authenticate(request,db);
 const {data:seller,error}=await db.from("mp_seller_accounts").select("id,display_name,legal_name,seller_kind,country_code,status,verification_status,tenant_id,created_at").eq("owner_user_id",userId).maybeSingle();
 if(error)throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");
 if(!seller){const {data:application,error:applicationError}=await db.from("mp_seller_applications").select("id,seller_kind,country_code,display_name,store_name,store_slug,status,review_notes,created_at").eq("user_id",userId).maybeSingle();if(applicationError)throw new Error("MARKETPLACE_APPLICATION_LOOKUP_FAILED");return {seller:null,application,stores:[],products:[],orders:[],payouts:[],summary:{products:0,orders:0,pendingOrders:0,availableBalanceMinor:0,pendingPayoutMinor:0}};}
 const {data:stores,error:storeError}=await db.from("mp_stores").select("id,name,slug,status,country_code,description").eq("seller_account_id",seller.id).order("created_at",{ascending:true});
 if(storeError)throw new Error("MARKETPLACE_SELLER_STORES_FAILED");
 const storeIds=(stores??[]).map((s:any)=>s.id);
 let products:any[]=[];let orders:any[]=[];
 if(storeIds.length){
  const {data:p,error:pe}=await db.from("mp_products").select("id,store_id,category_id,slug,title,short_description,description,brand,compare_at_price_minor,product_status,product_type,currency,price_minor,condition,created_at,digital_assets:mp_digital_assets(id,original_filename,mime_type,size_bytes,version,active),variants:mp_product_variants(id,sku,title,active,inventory:mp_inventory(quantity_available,quantity_reserved))").in("store_id",storeIds).order("created_at",{ascending:false}).limit(100);
  if(pe)throw new Error("MARKETPLACE_SELLER_PRODUCTS_FAILED");products=p??[];
 }
 const {data:so,error:oe}=await db.from("mp_seller_orders").select("id,order_id,store_id,currency,subtotal_minor,shipping_minor,commission_minor,seller_net_minor,status,created_at,items:mp_order_items(id,product_title_snapshot,sku_snapshot,quantity,unit_price_minor,line_total_minor,commission_minor,seller_net_minor,product:mp_products(product_type)),shipment:mp_shipments(id,status,carrier_code,tracking_number,tracking_url,shipped_at,delivered_at)").eq("seller_account_id",seller.id).order("created_at",{ascending:false}).limit(100);
 if(oe)throw new Error("MARKETPLACE_SELLER_ORDERS_FAILED");orders=so??[];
 const {data:payouts,error:payoutError}=await db.from("mp_seller_payouts").select("id,currency,amount_minor,status,payout_method,payout_reference,requested_at,processed_at,saas_payout_request_id").eq("seller_account_id",seller.id).order("requested_at",{ascending:false}).limit(50);
 if(payoutError)throw new Error("MARKETPLACE_SELLER_PAYOUTS_FAILED");
 const deliveredIds=orders.filter((o:any)=>o.status==="delivered").map((o:any)=>o.id);
 let ledger:any[]=[];
 if(deliveredIds.length){const {data:l,error:le}=await db.from("mp_ledger_entries").select("seller_order_id,account_kind,direction,amount_minor").in("seller_order_id",deliveredIds);if(le)throw new Error("MARKETPLACE_SELLER_BALANCE_FAILED");ledger=l??[];}
 const credits=ledger.filter((x:any)=>x.account_kind==="seller_payable"&&x.direction==="credit").reduce((n:number,x:any)=>n+Number(x.amount_minor),0);
 const debits=ledger.filter((x:any)=>x.account_kind==="seller_payable"&&x.direction==="debit").reduce((n:number,x:any)=>n+Number(x.amount_minor),0);
 const pendingPayoutMinor=(payouts??[]).filter((x:any)=>["requested","approved","processing"].includes(x.status)).reduce((n:number,x:any)=>n+Number(x.amount_minor),0);
 const availableBalanceMinor=Math.max(0,credits-debits-pendingPayoutMinor);
 return {seller,stores:stores??[],products,orders,payouts:payouts??[],summary:{products:products.length,orders:orders.length,pendingOrders:orders.filter((o:any)=>["paid","confirmed","preparing"].includes(o.status)).length,availableBalanceMinor,pendingPayoutMinor}};
}
const shipmentSchema=z.object({sellerOrderId:z.string().uuid(),carrierCode:z.string().trim().min(2).max(40),trackingNumber:z.string().trim().min(3).max(100),trackingUrl:z.string().url().max(500).optional()});
export async function updateMarketplaceShipment(request:Request,input:unknown){
 const parsed=shipmentSchema.parse(input),db=await adminClient(),userId=await authenticate(request,db);
 const {data:seller,error}=await db.from("mp_seller_accounts").select("id,status,verification_status").eq("owner_user_id",userId).maybeSingle();
 if(error)throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");
 if(!seller||seller.status!=="active"||seller.verification_status!=="verified")throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
 const {data:order,error:orderError}=await db.from("mp_seller_orders").select("id,status").eq("id",parsed.sellerOrderId).eq("seller_account_id",seller.id).maybeSingle();
 if(orderError)throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");if(!order)throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
 if(!["paid","confirmed","preparing"].includes(order.status))throw new Error("MARKETPLACE_ORDER_STATUS_INVALID");
 const {data:existingShipment,error:existingError}=await db.from("mp_shipments").select("id").eq("seller_order_id",order.id).maybeSingle();
 if(existingError)throw new Error("MARKETPLACE_SHIPMENT_LOOKUP_FAILED");
 const shipmentPayload={management_mode:"seller",carrier_code:parsed.carrierCode,tracking_number:parsed.trackingNumber,tracking_url:parsed.trackingUrl??null,status:"in_transit",shipped_at:new Date().toISOString(),updated_at:new Date().toISOString()};
 const shipmentQuery=existingShipment
  ? db.from("mp_shipments").update(shipmentPayload).eq("id",existingShipment.id)
  : db.from("mp_shipments").insert({...shipmentPayload,seller_order_id:order.id});
 const {data:shipment,error:shipmentError}=await shipmentQuery.select("id,status,carrier_code,tracking_number,tracking_url,shipped_at").single();
 if(shipmentError)throw new Error("MARKETPLACE_SHIPMENT_UPDATE_FAILED");
 const {error:eventError}=await db.from("mp_shipment_events").insert({shipment_id:shipment.id,event_code:"seller_shipped",event_label:"Colis expédié par le vendeur",event_at:new Date().toISOString(),source:"seller"});
 if(eventError)throw new Error("MARKETPLACE_SHIPMENT_EVENT_FAILED");
 const {error:updateError}=await db.from("mp_seller_orders").update({status:"shipped",updated_at:new Date().toISOString()}).eq("id",order.id).eq("seller_account_id",seller.id);
 if(updateError)throw new Error("MARKETPLACE_ORDER_STATUS_UPDATE_FAILED");
 return shipment;
}

const orderActionSchema=z.object({sellerOrderId:z.string().uuid(),action:z.enum(["confirm","prepare","mark_delivered"])});
export async function updateMarketplaceSellerOrder(request:Request,input:unknown){
 const v=orderActionSchema.parse(input),db=await adminClient(),userId=await authenticate(request,db);
 const {data:seller,error:sellerError}=await db.from("mp_seller_accounts").select("id,status,verification_status").eq("owner_user_id",userId).maybeSingle();
 if(sellerError)throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");
 if(!seller||seller.status!=="active"||seller.verification_status!=="verified")throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
 const {data:order,error:orderError}=await db.from("mp_seller_orders").select("id,status").eq("id",v.sellerOrderId).eq("seller_account_id",seller.id).maybeSingle();
 if(orderError)throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");if(!order)throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
 if(v.action==="confirm"||v.action==="prepare"){
  const allowed=v.action==="confirm"?order.status==="paid":order.status==="confirmed";
  if(!allowed)throw new Error("MARKETPLACE_ORDER_STATUS_INVALID");
  const status=v.action==="confirm"?"confirmed":"preparing";
  const {data:updatedOrder,error:statusUpdateError}=await db.from("mp_seller_orders").update({status,updated_at:new Date().toISOString()}).eq("id",order.id).eq("seller_account_id",seller.id).select("id,status").single();
  if(statusUpdateError)throw new Error("MARKETPLACE_ORDER_STATUS_UPDATE_FAILED");return updatedOrder;
 }
 const {data:shipment,error:shipmentError}=await db.from("mp_shipments").select("id,status").eq("seller_order_id",order.id).maybeSingle();
 if(shipmentError)throw new Error("MARKETPLACE_SHIPMENT_LOOKUP_FAILED");
 if(!shipment||!["in_transit","out_for_delivery"].includes(shipment.status))throw new Error("MARKETPLACE_SHIPMENT_NOT_DELIVERABLE");
 const now=new Date().toISOString();
 const {error:updateShipment}=await db.from("mp_shipments").update({status:"delivered",delivered_at:now,updated_at:now}).eq("id",shipment.id);
 if(updateShipment)throw new Error("MARKETPLACE_SHIPMENT_STATUS_UPDATE_FAILED");
 const {error:eventError}=await db.from("mp_shipment_events").insert({shipment_id:shipment.id,event_code:"delivered",event_label:"Commande livrée",event_at:now,source:"seller"});
 if(eventError)throw new Error("MARKETPLACE_SHIPMENT_EVENT_FAILED");
 const {data:deliveredOrder,error:deliveryUpdateError}=await db.from("mp_seller_orders").update({status:"delivered",updated_at:now}).eq("id",order.id).eq("seller_account_id",seller.id).select("id,status").single();
 if(deliveryUpdateError)throw new Error("MARKETPLACE_ORDER_STATUS_UPDATE_FAILED");return deliveredOrder;
}

const inventorySchema=z.object({variantId:z.string().uuid(),quantityAvailable:z.number().int().min(0).max(10000000)});
export async function updateMarketplaceSellerInventory(request:Request,input:unknown){
 const v=inventorySchema.parse(input),db=await adminClient(),userId=await authenticate(request,db);
 const {data:seller,error}=await db.from("mp_seller_accounts").select("id,status,verification_status").eq("owner_user_id",userId).maybeSingle();
 if(error)throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");if(!seller||seller.status!=="active"||seller.verification_status!=="verified")throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
 const {data:variant,error:variantError}=await db.from("mp_product_variants").select("id,product:mp_products!inner(store:mp_stores!inner(seller_account_id))").eq("id",v.variantId).maybeSingle();
 if(variantError)throw new Error("MARKETPLACE_VARIANT_LOOKUP_FAILED");const product=Array.isArray(variant?.product)?variant.product[0]:variant?.product;const store=Array.isArray(product?.store)?product.store[0]:product?.store;if(!variant||store?.seller_account_id!==seller.id)throw new Error("MARKETPLACE_VARIANT_FORBIDDEN");
 const {data:inventory,error:inventoryError}=await db.from("mp_inventory").select("quantity_reserved").eq("variant_id",v.variantId).maybeSingle();if(inventoryError||!inventory)throw new Error("MARKETPLACE_INVENTORY_LOOKUP_FAILED");if(v.quantityAvailable<inventory.quantity_reserved)throw new Error("MARKETPLACE_STOCK_BELOW_RESERVED");
 const {data,error:updateError}=await db.from("mp_inventory").update({quantity_available:v.quantityAvailable,updated_at:new Date().toISOString()}).eq("variant_id",v.variantId).select("variant_id,quantity_available,quantity_reserved").single();if(updateError)throw new Error("MARKETPLACE_INVENTORY_UPDATE_FAILED");return data;
}
