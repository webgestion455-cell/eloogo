import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Mail, Plus, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SupportRichComposer } from "@/components/support/SupportRichComposer";
import { EmailAttachmentList, type EmailAttachment } from "@/components/messaging/EmailAttachmentList";

type Thread={id:string;customer_name:string;customer_email:string;subject:string;status:"open"|"closed";last_message_at:string;last_message_preview:string|null};
type Message={id:string;sender_type:"eloogo"|"customer";sender_name:string;body_html:string;body_text:string;attachments?:EmailAttachment[];delivery_status:string;created_at:string};
type MessageResponse={messages:Message[];emailHtml:string};
export function PlatformCustomerEmailInbox(){
 const qc=useQueryClient();const scrollRef=useRef<HTMLDivElement|null>(null);const [selectedId,setSelectedId]=useState<string|null>(null);const [compose,setCompose]=useState(false);const [search,setSearch]=useState("");
 const [name,setName]=useState("");const [email,setEmail]=useState("");const [subject,setSubject]=useState("");const [body,setBody]=useState("");const [resetKey,setResetKey]=useState(0);const [busy,setBusy]=useState(false);
 async function request(url:string,init?:RequestInit){const {data}=await supabase.auth.getSession();const token=data.session?.access_token;if(!token)throw new Error("Session expirée. Reconnectez-vous.");const response=await fetch(url,{...init,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,...(init?.headers||{})}});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"La demande a échoué.");return result;}
 const threads=useQuery({queryKey:["platform-customer-email-threads"],refetchInterval:5000,queryFn:async()=>(await request("/api/internal/platform-customer-email")).conversations as Thread[]});
 const messages=useQuery({queryKey:["platform-customer-email-messages",selectedId],enabled:Boolean(selectedId),refetchInterval:3000,queryFn:async()=>(await request("/api/internal/platform-customer-email?conversationId="+encodeURIComponent(selectedId!))) as MessageResponse});
 const selected=threads.data?.find(t=>t.id===selectedId)||null;
 useEffect(()=>{if(!selectedId||!messages.data||!scrollRef.current)return;scrollRef.current.scrollTop=scrollRef.current.scrollHeight;},[selectedId,messages.data?.messages?.length]);
 const filtered=(threads.data||[]).filter(t=>!search||[t.customer_name,t.customer_email,t.subject,t.last_message_preview].some(v=>(v||"").toLowerCase().includes(search.toLowerCase())));
 async function submit(event:React.FormEvent){event.preventDefault();if(!body.replace(/<[^>]*>/g,"").trim()||busy)return;setBusy(true);try{
  if(compose){await request("/api/internal/platform-customer-email",{method:"POST",body:JSON.stringify({action:"start",customerName:name,customerEmail:email,subject,bodyHtml:body})});setName("");setEmail("");setSubject("");setBody("");setResetKey(v=>v+1);setCompose(false);toast.success("Message envoyé depuis ElooGo.");}
  else if(selected){await request("/api/internal/platform-customer-email",{method:"POST",body:JSON.stringify({action:"reply",conversationId:selected.id,bodyHtml:body})});setBody("");setResetKey(v=>v+1);toast.success("Réponse envoyée par e-mail.");}
  await Promise.all([qc.invalidateQueries({queryKey:["platform-customer-email-threads"]}),qc.invalidateQueries({queryKey:["platform-customer-email-messages",selectedId]})]);
 }catch(e){toast.error(e instanceof Error?e.message:"Impossible d’envoyer le message.");}finally{setBusy(false);}}
 return <section className="flex min-h-[min(76dvh,820px)] min-w-0 flex-col overflow-hidden rounded-2xl border bg-background">
  <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Mail className="h-5 w-5"/></span><div><h2 className="font-semibold">E-mails externes ElooGo</h2><p className="text-xs text-muted-foreground">Contactez n’importe quelle adresse, sans compte ni crédits ElooGo Live.</p></div></div><Button onClick={()=>{setSelectedId(null);setCompose(true);setBody("");}}><Plus className="mr-2 h-4 w-4"/>Nouveau message</Button></header>
  <div className="flex min-h-0 flex-1">
   <aside className={(selectedId||compose?"hidden md:flex":"flex")+" w-full min-w-0 flex-col border-r md:w-[300px] md:shrink-0"}><div className="border-b p-3"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher un contact…" className="pl-9"/></div></div><div className="min-h-0 flex-1 overflow-y-auto">{threads.isLoading?<div className="p-6 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin"/></div>:filtered.map(t=><button key={t.id} onClick={()=>{setSelectedId(t.id);setCompose(false);setBody("");}} className={"w-full border-b p-3 text-left hover:bg-muted/50 "+(selectedId===t.id?"bg-muted":"")}><p className="truncate text-sm font-semibold">{t.customer_name||t.customer_email}</p><p className="truncate text-xs text-muted-foreground">{t.customer_email}</p><p className="mt-1 truncate text-xs font-medium">{t.subject}</p><p className="mt-1 truncate text-xs text-muted-foreground">{t.last_message_preview}</p><p className="mt-1 text-[10px] text-muted-foreground">{new Date(t.last_message_at).toLocaleString("fr-FR")}</p></button>)}{!filtered.length&&!threads.isLoading&&<p className="p-6 text-center text-sm text-muted-foreground">Aucune conversation.</p>}</div></aside>
   <div className={(selectedId||compose?"flex":"hidden md:flex")+" min-w-0 flex-1 flex-col"}>
    {(selected||compose)?<><div className="flex items-center gap-3 border-b p-3"><Button size="icon" variant="ghost" onClick={()=>{setSelectedId(null);setCompose(false);}} aria-label="Retour"><ArrowLeft className="h-5 w-5"/></Button><div className="min-w-0"><p className="truncate text-sm font-semibold">{compose?"Nouveau message":selected?.customer_name||selected?.customer_email}</p><p className="truncate text-xs text-muted-foreground">{compose?"Démarrer une conversation externe":selected?.customer_email}</p></div></div>
    {!compose&&<div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-3 sm:p-4"><iframe title="Aperçu fidèle de l’e-mail reçu" srcDoc={messages.data?.emailHtml || ""} sandbox="" className="h-[min(68dvh,720px)] min-h-[420px] w-full rounded-xl border-0 bg-white" />{(messages.data?.messages || []).some(m=>m.attachments?.length) && <div className="mt-3 rounded-xl border bg-background p-3"><p className="mb-2 text-xs font-semibold text-muted-foreground">PIÈCES JOINTES</p>{(messages.data?.messages || []).map(m=><EmailAttachmentList key={m.id} attachments={m.attachments}/>)}</div>}</div>}
    <form onSubmit={submit} className="shrink-0 space-y-3 border-t p-3 sm:p-4">
     {compose&&<div className="grid gap-2 sm:grid-cols-2"><Input value={name} onChange={e=>setName(e.target.value)} placeholder="Nom du destinataire (facultatif)" maxLength={120}/><Input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Adresse e-mail" required/><Input className="sm:col-span-2" value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Objet du message" maxLength={180} required/></div>}
     <SupportRichComposer onChange={setBody} resetKey={resetKey} disabled={busy}/>
     <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Envoi pris en charge par ElooGo, sans quota de crédits entreprise.</p><Button type="submit" disabled={busy||!body.replace(/<[^>]*>/g,"").trim()||(compose&&(!email.trim()||!subject.trim()))}>{busy?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Send className="mr-2 h-4 w-4"/>}{compose?"Envoyer le message":"Répondre par e-mail"}</Button></div>
    </form></>:<div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><Mail className="h-9 w-9"/><p className="mt-3 text-sm">Sélectionnez une conversation ou démarrez un nouvel e-mail.</p></div>}
   </div>
  </div>
 </section>;
}
