import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Mail, Plus, Search, Send, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SupportRichComposer } from "@/components/support/SupportRichComposer";
import { EmailAttachmentList, type EmailAttachment } from "@/components/messaging/EmailAttachmentList";
import { formatMessageDate } from "@/lib/message-date";

type Thread={id:string;customer_name:string;customer_email:string;subject:string;status:"open"|"closed";last_message_at:string;last_message_preview:string|null};
type Message={id:string;sender_type:"eloogo"|"customer";sender_name:string;body_html:string;body_text:string;attachments?:EmailAttachment[];delivery_status:string;created_at:string};
type MessageResponse={messages:Message[];emailHtml:string};
export function PlatformCustomerEmailInbox({ initialConversationId }: { initialConversationId?: string }){
 const qc=useQueryClient();const iframeRef=useRef<HTMLIFrameElement|null>(null);const [selectedId,setSelectedId]=useState<string|null>(null);const [compose,setCompose]=useState(false);const [search,setSearch]=useState("");
 const [name,setName]=useState("");const [email,setEmail]=useState("");const [subject,setSubject]=useState("");const [body,setBody]=useState("");const [resetKey,setResetKey]=useState(0);const [busy,setBusy]=useState(false);
 const [imageFiles,setImageFiles]=useState<File[]>([]);const imageInputRef=useRef<HTMLInputElement|null>(null);
 async function fileToBase64(file:File){const bytes=new Uint8Array(await file.arrayBuffer());let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(binary);}
 function chooseImages(files:FileList|null){if(!files)return;const next=[...imageFiles];for(const file of Array.from(files)){if(!["image/jpeg","image/png","image/webp"].includes(file.type)){toast.error("Images acceptées : JPG, PNG ou WebP.");continue;}if(file.size<1||file.size>5*1024*1024){toast.error("Chaque image doit peser 5 Mo maximum.");continue;}if(next.length>=3){toast.error("Vous pouvez joindre 3 images maximum par e-mail.");break;}if(next.some(item=>item.name===file.name&&item.size===file.size)){continue;}next.push(file);}if(next.reduce((sum,file)=>sum+file.size,0)>8*1024*1024){toast.error("Le poids total des images ne peut pas dépasser 8 Mo.");return;}setImageFiles(next);}
 async function request(url:string,init?:RequestInit){const {data}=await supabase.auth.getSession();const token=data.session?.access_token;if(!token)throw new Error("Session expirée. Reconnectez-vous.");const response=await fetch(url,{...init,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,...(init?.headers||{})}});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"La demande a échoué.");return result;}
 const threads=useQuery({queryKey:["platform-customer-email-threads"],meta:{liveUpdates:true},queryFn:async()=>(await request("/api/internal/platform-customer-email")).conversations as Thread[]});
 const messages=useQuery({queryKey:["platform-customer-email-messages",selectedId],enabled:Boolean(selectedId),meta:{liveUpdates:true},queryFn:async()=>(await request("/api/internal/platform-customer-email?conversationId="+encodeURIComponent(selectedId!))) as MessageResponse});
 useEffect(()=>{if(initialConversationId&&threads.data?.some(t=>t.id===initialConversationId))setSelectedId(initialConversationId);},[initialConversationId,threads.data]);
 const selected=threads.data?.find(t=>t.id===selectedId)||null;
 useEffect(()=>{if(!selectedId||!messages.data||!iframeRef.current)return;const frame=iframeRef.current;try{const doc=frame.contentDocument;if(doc)frame.contentWindow?.scrollTo(0,Math.max(doc.documentElement.scrollHeight,doc.body?.scrollHeight||0));}catch{/* sandboxed preview */}},[selectedId,messages.data?.messages?.length,messages.data?.emailHtml]);
 const filtered=(threads.data||[]).filter(t=>!search||[t.customer_name,t.customer_email,t.subject,t.last_message_preview].some(v=>(v||"").toLowerCase().includes(search.toLowerCase())));
 async function submit(event:React.FormEvent){event.preventDefault();if((!body.replace(/<[^>]*>/g,"").trim()&&!imageFiles.length)||busy)return;setBusy(true);try{
  const attachments=await Promise.all(imageFiles.map(async file=>({filename:file.name,contentType:file.type,content:await fileToBase64(file)})));
  if(compose){await request("/api/internal/platform-customer-email",{method:"POST",body:JSON.stringify({action:"start",customerName:name,customerEmail:email,subject,bodyHtml:body||"<p>Image jointe</p>",attachments})});setName("");setEmail("");setSubject("");setBody("");setImageFiles([]);setResetKey(v=>v+1);setCompose(false);toast.success("E-mail et pièces jointes envoyés.");}
  else if(selected){await request("/api/internal/platform-customer-email",{method:"POST",body:JSON.stringify({action:"reply",conversationId:selected.id,bodyHtml:body||"<p>Image jointe</p>",attachments})});setBody("");setImageFiles([]);setResetKey(v=>v+1);toast.success("Réponse et pièces jointes envoyées.");}
  if(imageInputRef.current)imageInputRef.current.value="";
  await Promise.all([qc.invalidateQueries({queryKey:["platform-customer-email-threads"]}),qc.invalidateQueries({queryKey:["platform-customer-email-messages",selectedId]})]);
 }catch(e){toast.error(e instanceof Error?e.message:"Impossible d’envoyer le message.");}finally{setBusy(false);}}
 async function updateStatus(status:"open"|"closed"){
  if(!selected)return;
  const {error}=await supabase.from("platform_customer_email_conversations").update({status,updated_at:new Date().toISOString()}).eq("id",selected.id);
  if(error){toast.error("Impossible de modifier le statut de la conversation.");return;}
  await qc.invalidateQueries({queryKey:["platform-customer-email-threads"]});
  toast.success(status==="closed"?"Conversation clôturée.":"Conversation rouverte.");
 }
 function startNewWithSameContact(){
  if(!selected)return;
  setName(selected.customer_name||"");setEmail(selected.customer_email);setSubject("Re: "+selected.subject);
  setSelectedId(null);setCompose(true);setBody("");setImageFiles([]);
 }
 const conversationOpen=Boolean(selectedId||compose);
 useEffect(()=>{window.dispatchEvent(new CustomEvent("eloogo:conversation-state",{detail:{open:conversationOpen}}));return()=>{window.dispatchEvent(new CustomEvent("eloogo:conversation-state",{detail:{open:false}}));};},[conversationOpen]);
 return <section className={conversationOpen?"fixed inset-0 z-[100] flex h-[100dvh] min-h-0 w-screen max-w-none flex-col overflow-hidden rounded-none border-0 bg-background":"flex min-h-[min(76dvh,820px)] min-w-0 flex-col overflow-hidden rounded-2xl border bg-background"}>
  {!conversationOpen&&  <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Mail className="h-5 w-5"/></span><div><h2 className="font-semibold">E-mails externes ElooGo</h2></div></div><Button onClick={()=>{setSelectedId(null);setCompose(true);setBody("");setImageFiles([]);}}><Plus className="mr-2 h-4 w-4"/>Nouveau message</Button></header>}
  <div className="flex min-h-0 flex-1">
   <aside className={(conversationOpen?"hidden":"flex")+" w-full min-w-0 flex-col border-r md:w-[300px] md:shrink-0"}><div className="border-b p-3"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher un contact…" className="pl-9"/></div></div><div className="min-h-0 flex-1 overflow-y-auto">{threads.isLoading?<div className="p-6 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin"/></div>:filtered.map(t=><button key={t.id} onClick={()=>{setSelectedId(t.id);setCompose(false);setBody("");setImageFiles([]);}} className={"w-full border-b p-3 text-left hover:bg-muted/50 "+(selectedId===t.id?"bg-muted":"")}><p className="truncate text-sm font-semibold">{t.customer_name||t.customer_email}</p><p className="truncate text-xs text-muted-foreground">{t.customer_email}</p><p className="mt-1 truncate text-xs font-medium">{t.subject}</p><p className="mt-1 truncate text-xs text-muted-foreground">{t.last_message_preview}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatMessageDate(t.last_message_at)}</p></button>)}{!filtered.length&&!threads.isLoading&&<p className="p-6 text-center text-sm text-muted-foreground">Aucune conversation.</p>}</div></aside>
   <div className={(conversationOpen?"flex":"hidden md:flex")+" min-h-0 min-w-0 flex-1 flex-col"}>
    {(selected||compose)?<><div className="flex shrink-0 flex-wrap items-center gap-2 border-b p-3 sm:gap-3"><Button size="icon" variant="ghost" onClick={()=>{setSelectedId(null);setCompose(false);}} aria-label="Retour"><ArrowLeft className="h-5 w-5"/></Button><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{compose?"Nouveau message":selected?.customer_name||selected?.customer_email}</p><p className="truncate text-xs text-muted-foreground">{compose?"Démarrer une conversation externe":selected?.customer_email}</p></div>{selected&&!compose&&<div className="flex w-full flex-wrap gap-2 sm:w-auto"><Button size="sm" variant="outline" onClick={startNewWithSameContact}><Plus className="mr-1 h-4 w-4"/>Nouvelle conversation</Button><Button size="sm" variant="outline" onClick={()=>void updateStatus(selected.status==="open"?"closed":"open")}>{selected.status==="open"?"Clôturer":"Rouvrir"}</Button></div>}</div>
    {!compose&&<div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-3 sm:p-4"><iframe ref={iframeRef} title="Aperçu fidèle de l’e-mail reçu" srcDoc={messages.data?.emailHtml || ""} sandbox="allow-same-origin" onLoad={()=>{try{const doc=iframeRef.current?.contentDocument;if(doc)iframeRef.current?.contentWindow?.scrollTo(0,Math.max(doc.documentElement.scrollHeight,doc.body?.scrollHeight||0));}catch{/* sandboxed preview */}}} className="h-full min-h-[55dvh] w-full rounded-xl border-0 bg-white" />{(messages.data?.messages || []).some(m=>m.attachments?.length) && <div className="mt-3 rounded-xl border bg-background p-3"><p className="mb-2 text-xs font-semibold text-muted-foreground">Pièces jointes</p>{(messages.data?.messages || []).map(m=><EmailAttachmentList key={m.id} attachments={m.attachments}/>)}</div>}</div>}
    <form onSubmit={submit} className="shrink-0 space-y-3 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
     {compose&&<div className="grid gap-2 sm:grid-cols-2"><Input value={name} onChange={e=>setName(e.target.value)} placeholder="Nom du destinataire (facultatif)" maxLength={120}/><Input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Adresse e-mail" required/><Input className="sm:col-span-2" value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Objet du message" maxLength={180} required/></div>}
     <div style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}><SupportRichComposer onChange={setBody} resetKey={resetKey} disabled={busy}/></div>
     <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" disabled={busy} onChange={event=>chooseImages(event.currentTarget.files)}/>
     <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 flex-1 items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={busy||imageFiles.length>=3} onClick={()=>imageInputRef.current?.click()}><Paperclip className="mr-2 h-4 w-4"/>Images</Button><span className="hidden truncate text-[11px] text-muted-foreground sm:inline">JPG, PNG, WebP · 3 maximum</span></div><Button type="submit" size="sm" className="shrink-0" disabled={busy||(!body.replace(/<[^>]*>/g,"").trim()&&!imageFiles.length)||(compose&&(!email.trim()||!subject.trim()))}>{busy?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Send className="mr-2 h-4 w-4"/>}Envoyer</Button></div>
     {imageFiles.length>0&&<div className="flex flex-wrap gap-2">{imageFiles.map((file,index)=><div key={file.name+file.size} className="flex max-w-full items-center gap-2 rounded-lg border bg-muted/30 px-2 py-1.5 text-xs"><span className="max-w-[180px] truncate">{file.name}</span><button type="button" disabled={busy} aria-label={"Retirer "+file.name} onClick={()=>setImageFiles(current=>current.filter((_,i)=>i!==index))}><X className="h-3.5 w-3.5"/></button></div>)}</div>}

    </form></>:<div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><Mail className="h-9 w-9"/><p className="mt-3 text-sm">Sélectionnez une conversation ou démarrez un nouvel e-mail.</p></div>}
   </div>
  </div>
 </section>;
}
