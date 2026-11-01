import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Save, Image as ImageIcon, Upload, X } from "lucide-react";

const EMAIL_LOGO_BUCKET = "eloogo-email-brand-assets";
const EMAIL_LOGO_MAX_BYTES = 2 * 1024 * 1024;
const EMAIL_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function PlatformEmailBrandSettings() {
 const qc=useQueryClient();
 const fileRef=useRef<HTMLInputElement|null>(null);
 const [uploading,setUploading]=useState(false);
 const settings=useQuery({queryKey:["platform-email-brand"],queryFn:async()=>{
  const {data,error}=await db.from("platform_settings").select("email_brand_logo_url,email_default_signoff,email_default_title").eq("id",1).single();
  if(error)throw error;return data;
 }});
 const [logo,setLogo]=useState("");const [signoff,setSignoff]=useState("Cordialement,");const [title,setTitle]=useState("Équipe ElooGo");const [saving,setSaving]=useState(false);
 useEffect(()=>{if(settings.data){setLogo(settings.data.email_brand_logo_url||"");setSignoff(settings.data.email_default_signoff||"Cordialement,");setTitle(settings.data.email_default_title||"Équipe ElooGo");}},[settings.data]);
 async function uploadLogo(file:File){
  if(!EMAIL_LOGO_TYPES.includes(file.type)){toast.error("Format accepté : PNG, JPG ou WebP.");return;}
  if(file.size<1||file.size>EMAIL_LOGO_MAX_BYTES){toast.error("Le logo doit peser 2 Mo maximum.");return;}
  setUploading(true);
  try{
   const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
   const path="platform/email-logo-"+crypto.randomUUID()+"."+ext;
   const {error:uploadError}=await supabase.storage.from(EMAIL_LOGO_BUCKET).upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
   if(uploadError)throw uploadError;
   const {data}=supabase.storage.from(EMAIL_LOGO_BUCKET).getPublicUrl(path);
   setLogo(data.publicUrl);
   toast.success("Logo téléversé. Enregistrez l’identité pour l’activer.");
  }catch(e){toast.error(friendlyError(e));}
  finally{setUploading(false);}
 }
 async function save(){setSaving(true);try{
  const {data,error}=await db.rpc("admin_update_platform_email_brand",{p_logo_url:logo.trim()||null,p_default_signoff:signoff.trim(),p_default_title:title.trim()});
  if(error)throw error;if(!data)throw new Error("Paramètres ElooGo introuvables.");
  toast.success("Identité des e-mails ElooGo enregistrée.");await qc.invalidateQueries({queryKey:["platform-email-brand"]});
 }catch(e){toast.error(friendlyError(e));}finally{setSaving(false);}}
 return <section className="mb-5 rounded-2xl border bg-background p-4 shadow-soft sm:p-6">
  <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><ImageIcon className="h-5 w-5"/></div><div><h2 className="font-semibold">Identité officielle des e-mails ElooGo</h2><p className="mt-1 text-sm text-muted-foreground">Ces valeurs s’appliquent aux messages envoyés par la plateforme. Elles ne modifient pas les e-mails des entreprises.</p></div></div>
  {settings.isError?<p role="alert" className="mt-4 text-sm text-destructive">Impossible de charger les paramètres d’identité.</p>:<div className="mt-4 grid gap-3 md:grid-cols-2">
   <div className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Logo officiel</span><div className="flex flex-wrap items-center gap-3 rounded-xl border p-3"><div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted">{logo?<img src={logo} alt="Logo ElooGo pour les e-mails" className="h-full w-full object-contain p-1"/>:<ImageIcon className="h-7 w-7 text-muted-foreground"/>}</div><div className="min-w-0 flex-1"><p className="text-sm font-medium">Importer le logo depuis votre appareil</p><p className="text-xs text-muted-foreground">PNG, JPG ou WebP · 2 Mo maximum</p></div><input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e=>{const file=e.target.files?.[0];if(file)void uploadLogo(file);e.currentTarget.value="";}}/><Button type="button" variant="outline" disabled={uploading} onClick={()=>fileRef.current?.click()}><Upload className="mr-2 h-4 w-4"/>{uploading?"Importation…":"Importer un logo"}</Button>{logo&&<Button type="button" variant="ghost" size="icon" aria-label="Retirer le logo" onClick={()=>setLogo("")}><X className="h-4 w-4"/></Button>}</div><label className="block space-y-1.5 text-xs text-muted-foreground">Ou utiliser une URL HTTPS existante<Input value={logo} onChange={e=>setLogo(e.target.value)} placeholder="https://…" maxLength={2048}/></label></div>
   <label className="space-y-1.5 text-sm font-medium">Titre professionnel par défaut<Input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="Équipe ElooGo"/></label>
   <label className="space-y-1.5 text-sm font-medium">Salutation / formule de clôture<Input value={signoff} onChange={e=>setSignoff(e.target.value)} maxLength={160} placeholder="Cordialement,"/></label>
  </div>}
  <div className="mt-4 flex justify-end"><Button onClick={()=>void save()} disabled={saving||uploading||settings.isLoading||!title.trim()||!signoff.trim()}><Save className="mr-2 h-4 w-4"/>{saving?"Enregistrement…":"Enregistrer l’identité"}</Button></div>
 </section>;
}
