import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Save, Image as ImageIcon } from "lucide-react";

export function PlatformEmailBrandSettings() {
 const qc=useQueryClient();
 const settings=useQuery({queryKey:["platform-email-brand"],queryFn:async()=>{
  const {data,error}=await db.from("platform_settings").select("email_brand_logo_url,email_default_signoff,email_default_title").eq("id",1).single();
  if(error)throw error;return data;
 }});
 const [logo,setLogo]=useState("");const [signoff,setSignoff]=useState("Cordialement,");const [title,setTitle]=useState("Équipe ElooGo");const [saving,setSaving]=useState(false);
 useEffect(()=>{if(settings.data){setLogo(settings.data.email_brand_logo_url||"");setSignoff(settings.data.email_default_signoff||"Cordialement,");setTitle(settings.data.email_default_title||"Équipe ElooGo");}},[settings.data]);
 async function save(){setSaving(true);try{
  const {data,error}=await db.rpc("admin_update_platform_email_brand",{p_logo_url:logo.trim()||null,p_default_signoff:signoff.trim(),p_default_title:title.trim()});
  if(error)throw error;if(!data)throw new Error("Paramètres ElooGo introuvables.");
  toast.success("Identité des e-mails ElooGo enregistrée.");await qc.invalidateQueries({queryKey:["platform-email-brand"]});
 }catch(e){toast.error(friendlyError(e));}finally{setSaving(false);}}
 return <section className="mb-5 rounded-2xl border bg-background p-4 shadow-soft sm:p-6">
  <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><ImageIcon className="h-5 w-5"/></div><div><h2 className="font-semibold">Identité officielle des e-mails ElooGo</h2><p className="mt-1 text-sm text-muted-foreground">Ces valeurs s’appliquent aux messages envoyés par la plateforme. Elles ne modifient pas les e-mails des entreprises.</p></div></div>
  {settings.isError?<p role="alert" className="mt-4 text-sm text-destructive">Impossible de charger les paramètres d’identité.</p>:<div className="mt-4 grid gap-3 md:grid-cols-2">
   <label className="space-y-1.5 text-sm font-medium md:col-span-2">URL HTTPS du logo<Input value={logo} onChange={e=>setLogo(e.target.value)} placeholder="https://eloogo.app/logo-email.png" maxLength={2048}/></label>
   {logo&&/^https:\/\//i.test(logo)&&<div className="flex items-center gap-3 rounded-xl border p-3 md:col-span-2"><img src={logo} alt="Aperçu du logo ElooGo" className="h-12 w-12 rounded-lg object-contain" /><span className="text-xs text-muted-foreground">Aperçu du logo configuré</span></div>}
   <label className="space-y-1.5 text-sm font-medium">Titre professionnel par défaut<Input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="Équipe ElooGo"/></label>
   <label className="space-y-1.5 text-sm font-medium">Salutation / formule de clôture<Input value={signoff} onChange={e=>setSignoff(e.target.value)} maxLength={160} placeholder="Cordialement,"/></label>
  </div>}
  <div className="mt-4 flex justify-end"><Button onClick={()=>void save()} disabled={saving||settings.isLoading||!title.trim()||!signoff.trim()}><Save className="mr-2 h-4 w-4"/>{saving?"Enregistrement…":"Enregistrer l’identité"}</Button></div>
 </section>;
}