import type { SupabaseClient } from "@supabase/supabase-js";
const BUCKET="marketplace-digital-assets";
const MAX_BYTES=100*1024*1024;
const MIME_BY_EXTENSION:Record<string,string>={
 pdf:"application/pdf",epub:"application/epub+zip",doc:"application/msword",
 docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
 txt:"text/plain",rtf:"application/rtf",odt:"application/vnd.oasis.opendocument.text",zip:"application/zip"
};
function admin(){return import("@/integrations/supabase/client.server").then(({supabaseAdmin})=>supabaseAdmin as unknown as SupabaseClient<any>);}
async function buyerIdentity(request:Request,db:SupabaseClient<any>){
 const bearer=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(bearer){const {data,error}=await db.auth.getUser(bearer);if(error||!data.user?.id)throw new Error("MARKETPLACE_AUTH_INVALID");return {userId:data.user.id,guestHash:null as string|null};}
 const guest=request.headers.get("x-marketplace-guest-token")??"";
 if(!/^[A-Za-z0-9_-]{32,160}$/.test(guest))throw new Error("MARKETPLACE_ORDER_ACCESS_REQUIRED");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(guest));
 return {userId:null,guestHash:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")};
}
export async function uploadMarketplaceDigitalAsset(request:Request,productId:string,file:File){
 if(!/^[0-9a-f-]{36}$/i.test(productId))throw new Error("MARKETPLACE_PRODUCT_INVALID");
 if(!(file instanceof File)||file.size<1||file.size>MAX_BYTES)throw new Error("MARKETPLACE_DIGITAL_FILE_SIZE_INVALID");
 const filename=file.name.normalize("NFKC").replace(/[^\p{L}\p{N}._ -]/gu,"_").slice(0,180);
 const extension=filename.split(".").pop()?.toLowerCase()??"";
 const expected=MIME_BY_EXTENSION[extension];
 if(!expected||(file.type&&file.type!==expected&&file.type!=="application/octet-stream"))throw new Error("MARKETPLACE_DIGITAL_FILE_TYPE_INVALID");
 const header=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const starts=(bytes:number[])=>bytes.every((value,index)=>header[index]===value);
 const validSignature=extension==="pdf"?new TextDecoder().decode(header.slice(0,5))==="%PDF-"
  :extension==="doc"?starts([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1])
  :["epub","docx","odt","zip"].includes(extension)?starts([0x50,0x4b,0x03,0x04])
  :extension==="rtf"?new TextDecoder().decode(header.slice(0,5)).toLowerCase()==="{\\rtf"
  :extension==="txt"?!header.includes(0):false;
 if(!validSignature)throw new Error("MARKETPLACE_DIGITAL_FILE_INVALID");
 const db=await admin(),bearer=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];
 if(!bearer)throw new Error("MARKETPLACE_AUTH_REQUIRED");
 const {data:user,error:userError}=await db.auth.getUser(bearer);
 if(userError||!user.user?.id)throw new Error("MARKETPLACE_AUTH_INVALID");
 const {data:product,error:productError}=await db.from("mp_products")
  .select("id,product_status,store:mp_stores!inner(seller:mp_seller_accounts!inner(owner_user_id,status,verification_status))")
  .eq("id",productId).maybeSingle();
 const store=Array.isArray(product?.store)?product.store[0]:product?.store;
 const seller=Array.isArray(store?.seller)?store.seller[0]:store?.seller;
 if(productError||!product||seller?.owner_user_id!==user.user.id||seller.status!=="active"||seller.verification_status!=="verified")throw new Error("MARKETPLACE_PRODUCT_FORBIDDEN");
 if(["suspended","archived"].includes(product.product_status))throw new Error("MARKETPLACE_PRODUCT_NOT_EDITABLE");
 const {data:previous,error:previousError}=await db.from("mp_digital_assets").select("version").eq("product_id",productId).order("version",{ascending:false}).limit(1).maybeSingle();
 if(previousError)throw new Error("MARKETPLACE_DIGITAL_ASSET_LOOKUP_FAILED");
 const version=Number(previous?.version??0)+1;
 const path=productId+"/"+crypto.randomUUID()+"-"+filename;
 const {error:uploadError}=await db.storage.from(BUCKET).upload(path,file,{contentType:expected,upsert:false});
 if(uploadError)throw new Error("MARKETPLACE_DIGITAL_UPLOAD_FAILED");
 const bytes=await file.arrayBuffer();
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 const sha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
 const {data:asset,error:assetError}=await db.from("mp_digital_assets").insert({
  product_id:productId,storage_bucket:BUCKET,storage_path:path,original_filename:filename,
  mime_type:expected,size_bytes:file.size,sha256,version,active:true
 }).select("id,original_filename,mime_type,size_bytes,version").single();
 if(assetError||!asset){await db.storage.from(BUCKET).remove([path]);throw new Error("MARKETPLACE_DIGITAL_ASSET_SAVE_FAILED");}
 const {error:productUpdateError}=await db.from("mp_products").update({product_type:"digital",product_status:product.product_status==="published"?"pending_review":product.product_status,updated_at:new Date().toISOString()}).eq("id",productId);
 if(productUpdateError)throw new Error("MARKETPLACE_DIGITAL_PRODUCT_UPDATE_FAILED");
 return asset;
}
export async function createMarketplaceDigitalDownload(request:Request,entitlementId:string){
 if(!/^[0-9a-f-]{36}$/i.test(entitlementId))throw new Error("MARKETPLACE_ENTITLEMENT_INVALID");
 const db=await admin(),identity=await buyerIdentity(request,db);
 let query=db.from("mp_digital_entitlements").select("id,order_id,order_item_id,buyer_user_id,guest_access_token_hash,revoked_at,download_count,asset:mp_digital_assets!inner(storage_bucket,storage_path,original_filename,mime_type,active),order:mp_orders!inner(status,buyer_email)").eq("id",entitlementId).is("revoked_at",null);
 query=identity.userId?query.eq("buyer_user_id",identity.userId):query.eq("guest_access_token_hash",identity.guestHash);
 const {data:entitlement,error}=await query.maybeSingle();
 const asset=Array.isArray(entitlement?.asset)?entitlement.asset[0]:entitlement?.asset;
 const order=Array.isArray(entitlement?.order)?entitlement.order[0]:entitlement?.order;
 if(error||!entitlement||order?.status!=="paid"||!asset?.active)throw new Error("MARKETPLACE_DIGITAL_DOWNLOAD_FORBIDDEN");
 const {data:signed,error:signedError}=await db.storage.from(asset.storage_bucket).createSignedUrl(asset.storage_path,60,{download:asset.original_filename});
 if(signedError||!signed?.signedUrl)throw new Error("MARKETPLACE_DIGITAL_DOWNLOAD_UNAVAILABLE");
 const {error:countError}=await db.from("mp_digital_entitlements").update({download_count:Number(entitlement.download_count??0)+1,last_downloaded_at:new Date().toISOString()}).eq("id",entitlement.id).eq("download_count",Number(entitlement.download_count??0));
 if(countError)console.error("[marketplace/digital] download audit update failed",countError.message);
 return {url:signed.signedUrl,expires_in:60,filename:asset.original_filename,mime_type:asset.mime_type};
}
