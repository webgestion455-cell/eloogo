import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const adminDb=db as any;
const schema=z.object({token:z.string().min(32).max(128),rating:z.number().int().min(1).max(5),comment:z.string().max(2000).optional().nullable()});
async function tokenHash(value:string){const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");}
export const Route=createFileRoute("/api/public/support-satisfaction")({
 server:{handlers:{POST:async({request})=>{
  const parsed=schema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return Response.json({error:"Évaluation invalide."},{status:400});
  const {token,rating,comment}=parsed.data,hash=await tokenHash(token);
  const {data,error}=await adminDb.from("eloogo_support_satisfaction_surveys").update({rating,comment:comment?.trim()||null,submitted_at:new Date().toISOString()})
   .eq("token_hash",hash).is("submitted_at",null).gt("expires_at",new Date().toISOString()).select("id").maybeSingle();
  if(error)return Response.json({error:"Impossible d’enregistrer votre avis."},{status:500});
  if(!data)return Response.json({error:"Ce lien a déjà été utilisé ou n’est plus valide."},{status:410});
  return Response.json({ok:true});
 }}}
});
