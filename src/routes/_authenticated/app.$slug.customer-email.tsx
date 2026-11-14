import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Mail, Send, Plus, Search, Loader2, ArrowLeft, RefreshCw, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SupportRichComposer } from "@/components/support/SupportRichComposer";
import { EmailAttachmentList, type EmailAttachment } from "@/components/messaging/EmailAttachmentList";
import { formatMessageDate } from "@/lib/message-date";

export const Route = createFileRoute("/_authenticated/app/$slug/customer-email")({
  validateSearch: (search: Record<string, unknown>) => ({
    conversation: typeof search.conversation === "string" ? search.conversation : undefined,
  }),
  head: () => ({ meta: [{ title: "E-mails clients — ElooGo" }, { name: "description", content: "Conversations e-mail professionnelles avec les clients de votre entreprise." }] }),
  component: TenantCustomerEmail,
});

type Conversation = { id: string; tenant_id: string; customer_name: string; customer_email: string; subject: string; status: "open" | "closed"; last_message_at: string; last_message_preview: string | null; created_at: string };
type Message = { id: string; conversation_id: string; tenant_id: string; sender_id: string | null; sender_type: "business" | "customer"; sender_name: string; sender_avatar_url: string | null; body_html: string; body_text: string; attachments?: EmailAttachment[]; delivery_status: string; created_at: string };
type MessageResponse = { messages: Message[]; emailHtml: string };
const fallbackBusiness = "https://eloogo.app/avatars/business.svg";
const fallbackCustomer = "https://eloogo.app/avatars/eloogo-support.svg";
type EmailProfile = { display_name: string; avatar_url: string | null; signature: string; signoff: string };
const imageFileUrl = async (file: File, tenantId: string) => {
  if (!file.type.startsWith("image/")) throw new Error("Choisissez un fichier image.");
  if (file.size > 4 * 1024 * 1024) throw new Error("L’image doit faire 4 Mo maximum.");
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Session expirée. Reconnectez-vous.");
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
  const path = `${auth.user.id}/tenant-email/${tenantId}-${Date.now()}.${extension}`;
  const { error } = await supabase.storage.from("eloogo-agent-avatars").upload(path, file, { upsert: false, contentType: file.type, cacheControl: "3600" });
  if (error) throw new Error("Impossible de téléverser l’image. Vérifiez les droits de stockage.");
  return supabase.storage.from("eloogo-agent-avatars").getPublicUrl(path).data.publicUrl;
};

function TenantCustomerEmail() {
  const { conversation: initialConversationId } = Route.useSearch();
  const { tenant, role, can } = useTenant();
  const qc = useQueryClient();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    initialConversationId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(initialConversationId)
      ? initialConversationId : null
  );
  const [search, setSearch] = useState("");
  const [compose, setCompose] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (initialConversationId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(initialConversationId)) {
      setSelectedId(initialConversationId);
      setCompose(false);
    }
  }, [initialConversationId]);
  async function fileToBase64(file:File){const bytes=new Uint8Array(await file.arrayBuffer());let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(binary);}
  function chooseEmailImages(files:FileList|null){if(!files)return;const next=[...imageFiles];for(const file of Array.from(files)){if(!["image/jpeg","image/png","image/webp"].includes(file.type)){toast.error("Images acceptées : JPG, PNG ou WebP.");continue;}if(file.size<1||file.size>5*1024*1024){toast.error("Chaque image doit peser 5 Mo maximum.");continue;}if(next.length>=3){toast.error("Vous pouvez joindre 3 images maximum par e-mail.");break;}if(!next.some(item=>item.name===file.name&&item.size===file.size))next.push(file);}if(next.reduce((sum,file)=>sum+file.size,0)>8*1024*1024){toast.error("Le poids total des images ne peut pas dépasser 8 Mo.");return;}setImageFiles(next);}
  const [profileName, setProfileName] = useState("");
  const [profileAvatar, setProfileAvatar] = useState("");
  const [profileSignature, setProfileSignature] = useState("");
  const [profileSignoff, setProfileSignoff] = useState("Cordialement,");
  const [companyLogo, setCompanyLogo] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const conversationMode = Boolean(selectedId || compose);
  const isWorkspaceOwner = role === "owner";

  async function request(path: string, init?: RequestInit) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Session expirée. Reconnectez-vous.");
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...(init?.headers || {}) } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "La demande a échoué.");
    return result;
  }

  const conversations = useQuery({
    queryKey: ["tenant-customer-email-conversations", tenant.id],
    refetchInterval: 3000,
    queryFn: async () => (await request("/api/internal/tenant-customer-email?tenantId=" + encodeURIComponent(tenant.id))).conversations as Conversation[],
  });
  const selected = (conversations.data ?? []).find((item) => item.id === selectedId) ?? null;
  const emailSettings = useQuery({ queryKey: ["tenant-customer-email-profile", tenant.id], queryFn: async () => request("/api/internal/tenant-customer-email?tenantId=" + encodeURIComponent(tenant.id)) });
  useEffect(() => {
    const profile = emailSettings.data?.emailProfile as EmailProfile | null | undefined;
    setProfileName(profile?.display_name || ""); setProfileAvatar(profile?.avatar_url || ""); setProfileSignature(profile?.signature || ""); setProfileSignoff(profile?.signoff ?? "Cordialement,"); setCompanyLogo(emailSettings.data?.companyLogoUrl || "");
  }, [emailSettings.data, tenant.id]);
  const messages = useQuery({
    queryKey: ["tenant-customer-email-messages", tenant.id, selectedId],
    enabled: Boolean(selectedId),
    refetchInterval: 1500,
    queryFn: async () => (await request("/api/internal/tenant-customer-email?tenantId=" + encodeURIComponent(tenant.id) + "&conversationId=" + encodeURIComponent(selectedId!))) as MessageResponse,
  });
  useEffect(() => {
    if (!selectedId || !messages.data || !iframeRef.current) return;
    const frame = iframeRef.current;
    const scrollToLatest = () => { try { const doc = frame.contentDocument; if (doc) frame.contentWindow?.scrollTo(0, Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0)); } catch { /* sandboxed preview */ } };
    scrollToLatest();
  }, [selectedId, messages.data?.messages?.length, messages.data?.emailHtml]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: conversationMode } }));
    return () => window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: false } }));
  }, [conversationMode]);
  useEffect(() => {
    if (!conversationMode) return;
    const previous = { htmlOverflow: document.documentElement.style.overflow, bodyOverflow: document.body.style.overflow };
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = previous.htmlOverflow; document.body.style.overflow = previous.bodyOverflow; };
  }, [conversationMode]);
  if (!can("messages.manage")) return <Forbidden />;

  const filtered = (conversations.data ?? []).filter((item) => !search || [item.customer_name, item.customer_email, item.subject, item.last_message_preview].some((value) => (value || "").toLowerCase().includes(search.toLowerCase())));

  async function updateConversationStatus(status: "open" | "closed") {
    if (!selected) return;
    const { error } = await supabase.from("tenant_customer_email_conversations").update({ status, updated_at: new Date().toISOString() }).eq("tenant_id", tenant.id).eq("id", selected.id);
    if (error) { toast.error("Impossible de modifier le statut de la conversation."); return; }
    await qc.invalidateQueries({ queryKey: ["tenant-customer-email-conversations", tenant.id] });
    toast.success(status === "closed" ? "Conversation clôturée." : "Conversation rouverte.");
  }
  function startNewWithSameContact() {
    if (!selected) return;
    setCustomerName(selected.customer_name || "");
    setCustomerEmail(selected.customer_email);
    setSubject("Re: " + selected.subject);
    setSelectedId(null); setCompose(true); setBody(""); setImageFiles([]);
  }

  async function saveEmailProfile(event: React.FormEvent) {
    event.preventDefault(); setSavingProfile(true);
    try {
      await request("/api/internal/tenant-customer-email", { method: "POST", body: JSON.stringify({ action: "save-profile", tenantId: tenant.id, displayName: profileName, avatarUrl: profileAvatar || null, signature: profileSignature, signoff: profileSignoff, ...(isWorkspaceOwner ? { companyLogoUrl: companyLogo || null } : {}) }) });
      await qc.invalidateQueries({ queryKey: ["tenant-customer-email-profile", tenant.id] });
      toast.success("Profil et signature e-mail enregistrés.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Impossible d’enregistrer le profil."); }
    finally { setSavingProfile(false); }
  }
  async function chooseImage(file: File | undefined, kind: "avatar" | "logo") {
    if (!file) return;
    if (kind === "logo" && !isWorkspaceOwner) { toast.error("Seul le propriétaire de l’entreprise peut modifier le logo des e-mails."); return; }
    const setBusy = kind === "avatar" ? setUploadingAvatar : setUploadingLogo;
    setBusy(true);
    try { const url = await imageFileUrl(file, tenant.id); if (kind === "avatar") setProfileAvatar(url); else setCompanyLogo(url); toast.success(kind === "avatar" ? "Photo ajoutée. Enregistrez le profil pour l’utiliser." : "Logo ajouté. Enregistrez le profil pour l’utiliser."); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Téléversement impossible."); }
    finally { setBusy(false); }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if ((!body.replace(/<[^>]*>/g, "").trim() && !imageFiles.length) || sending) return;
    setSending(true);
    try {
      const attachments=await Promise.all(imageFiles.map(async file=>({filename:file.name,contentType:file.type,content:await fileToBase64(file)})));
      if (compose) {
        await request("/api/internal/tenant-customer-email", { method: "POST", body: JSON.stringify({ action: "start", tenantId: tenant.id, customerName, customerEmail, subject, bodyHtml: body || "<p>Image jointe</p>", attachments }) });
        setCompose(false); setCustomerName(""); setCustomerEmail(""); setSubject(""); setBody(""); setImageFiles([]); setResetKey((value) => value + 1);
        if(imageInputRef.current)imageInputRef.current.value="";
        await qc.invalidateQueries({ queryKey: ["tenant-customer-email-conversations", tenant.id] });
        toast.success("E-mail et images envoyés au client.");
      } else if (selected) {
        await request("/api/internal/tenant-customer-email", { method: "POST", body: JSON.stringify({ action: "reply", tenantId: tenant.id, conversationId: selected.id, bodyHtml: body || "<p>Image jointe</p>", attachments }) });
        setBody(""); setImageFiles([]); setResetKey((value) => value + 1);
        if(imageInputRef.current)imageInputRef.current.value="";
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["tenant-customer-email-conversations", tenant.id] }),
          qc.invalidateQueries({ queryKey: ["tenant-customer-email-messages", tenant.id, selected.id] }),
        ]);
        toast.success("Réponse envoyée par e-mail.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’envoyer le message.");
      await qc.invalidateQueries({ queryKey: ["tenant-customer-email-messages", tenant.id, selectedId] });
      await qc.invalidateQueries({ queryKey: ["tenant-customer-email-conversations", tenant.id] });
    } finally { setSending(false); }
  }

  return <div className={conversationMode ? "fixed inset-0 z-[100] flex min-h-0 flex-col overflow-hidden bg-background p-0" : "animate-rise max-w-full min-w-0"}>
    {!conversationMode && <PageHeader title="E-mails clients" desc="Écrivez à vos clients depuis ElooGo. Vos e-mails utilisent un format professionnel avec le nom, la photo de profil et la signature de l’agent connecté." actions={<Button onClick={() => { setSelectedId(null); setCompose(true); setBody(""); setSubject(""); setImageFiles([]); }}><Plus className="mr-2 h-4 w-4"/>Nouveau message</Button>} /> }
    {!conversationMode && <form onSubmit={saveEmailProfile} className="mb-5 grid gap-4 rounded-2xl border bg-background p-4 shadow-sm sm:p-5">
      <div><h2 className="font-semibold">Identité e-mail de l’agent</h2><p className="mt-1 text-sm text-muted-foreground">Ces informations apparaissent dans les messages envoyés aux clients. Chaque membre dispose de son propre profil.</p></div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2"><label className="text-sm font-medium">Photo de profil de l’agent</label><div className="flex items-center gap-3"><img src={profileAvatar || fallbackBusiness} alt="" className="h-12 w-12 rounded-xl border object-cover"/><label className="inline-flex cursor-pointer items-center rounded-lg border px-3 py-2 text-sm hover:bg-muted">{uploadingAvatar ? "Envoi…" : "Choisir une image"}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={uploadingAvatar} onChange={(e)=>{void chooseImage(e.target.files?.[0],"avatar");e.currentTarget.value="";}}/></label></div><p className="text-xs text-muted-foreground">PNG, JPG ou WebP · 4 Mo maximum.</p></div>
        <label className="grid content-start gap-1.5 text-sm font-medium">Nom affiché à côté de la photo<Input value={profileName} onChange={(e)=>setProfileName(e.target.value)} maxLength={120} placeholder="Bella Koné"/></label>
        <label className="grid gap-1.5 text-sm font-medium md:col-span-2">Fonction ou signature courte<Input value={profileSignature} onChange={(e)=>setProfileSignature(e.target.value)} maxLength={300} placeholder="Spécialiste senior du service client"/><span className="text-xs font-normal text-muted-foreground">Affichée après le nom : « Bella Koné | Spécialiste senior du service client ».</span></label>
        <label className="grid gap-1.5 text-sm font-medium md:col-span-2">Formule de politesse de fin d’e-mail<Input value={profileSignoff} onChange={(e)=>setProfileSignoff(e.target.value)} maxLength={80} placeholder="Cordialement,"/><span className="text-xs font-normal text-muted-foreground">Personnalisez cette formule : « Cordialement », « Warm regards », « Bien à vous »… Laissez le champ vide pour ne mettre aucune formule.</span></label>
        <div className="space-y-2 md:col-span-2"><label className="text-sm font-medium">Logo de l’entreprise dans l’en-tête</label><div className="flex flex-wrap items-center gap-3">{companyLogo && <img src={companyLogo} alt="Aperçu du logo" className="max-h-12 max-w-40 rounded-lg border object-contain p-1"/>}{isWorkspaceOwner ? <><label className="inline-flex cursor-pointer items-center rounded-lg border px-3 py-2 text-sm hover:bg-muted">{uploadingLogo ? "Envoi…" : "Choisir le logo"}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={uploadingLogo} onChange={(e)=>{void chooseImage(e.target.files?.[0],"logo");e.currentTarget.value="";}}/></label><Button type="button" variant="ghost" size="sm" onClick={()=>setCompanyLogo("")}>Retirer le logo personnalisé</Button></> : <span className="text-xs text-muted-foreground">Logo défini par le propriétaire de l’entreprise · Modification réservée au propriétaire</span>}</div><p className="text-xs text-muted-foreground">{isWorkspaceOwner ? "Le logo sera centré et adapté à la largeur de l’e-mail." : "Vous pouvez personnaliser votre nom, votre photo, votre fonction et votre formule de politesse. Le logo commun reste géré par le propriétaire."}</p></div>
      </div>
      <div className="flex justify-end border-t pt-3"><Button type="submit" disabled={savingProfile || uploadingAvatar || uploadingLogo}>{savingProfile ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null}{savingProfile ? "Enregistrement…" : "Enregistrer mon identité e-mail"}</Button></div>
    </form>}
    <section className={conversationMode ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background" : "flex min-h-[min(72dvh,760px)] min-w-0 flex-col overflow-hidden rounded-2xl border bg-background shadow-sm md:flex-row"}>
      <aside className={(conversationMode ? "hidden" : selected && !compose ? "hidden md:flex" : "flex") + " w-full min-w-0 flex-col border-b md:w-[310px] md:shrink-0 md:border-b-0 md:border-r"}>
        <div className="flex items-center gap-2 border-b p-3"><Search className="h-4 w-4 text-muted-foreground"/><Input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Rechercher une conversation…" aria-label="Rechercher une conversation"/></div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {conversations.isLoading && <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin"/></div>}
          {conversations.isError && <div className="p-4 text-sm text-destructive"><p>Impossible de charger les conversations.</p><Button className="mt-2" variant="outline" size="sm" onClick={()=>void conversations.refetch()}><RefreshCw className="mr-2 h-3.5 w-3.5"/>Réessayer</Button></div>}
          {filtered.map((item)=><button key={item.id} onClick={()=>{setSelectedId(item.id);setCompose(false);setBody("");setImageFiles([]);}} className={"w-full border-b p-3 text-left hover:bg-muted/50 "+(selectedId===item.id&&!compose?"bg-muted":"")}>
            <div className="flex items-center gap-2"><span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted"><img src={fallbackCustomer} alt="" className="h-full w-full object-cover"/></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{item.customer_name || item.customer_email}</p><p className="truncate text-xs text-muted-foreground">{item.customer_email}</p></div></div>
            <p className="mt-2 truncate text-xs font-medium">{item.subject}</p><p className="mt-1 truncate text-xs text-muted-foreground">{item.last_message_preview || "Aucun aperçu"}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatMessageDate(item.last_message_at)}</p>
          </button>)}
          {!conversations.isLoading && !filtered.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune conversation. Cliquez sur « Nouveau message » pour écrire à un client.</p>}
        </div>
      </aside>
      <div className={(conversationMode ? "flex" : selected || compose ? "flex" : "hidden md:flex") + " min-h-0 min-w-0 flex-1 flex-col overflow-hidden"}>
        {compose ? <>
          <header className="flex shrink-0 items-center gap-3 border-b p-4"><Button variant="ghost" size="icon" onClick={()=>{setCompose(false);setBody("");}} aria-label="Retour"><ArrowLeft className="h-4 w-4"/></Button><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Mail className="h-5 w-5"/></span><div><h2 className="font-semibold">Nouveau message</h2><p className="text-xs text-muted-foreground">Le client pourra répondre directement à l’e-mail reçu.</p></div></header>
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <label className="grid gap-1 text-sm font-medium">Adresse e-mail du client<Input type="email" required maxLength={320} value={customerEmail} onChange={(e)=>setCustomerEmail(e.target.value)} placeholder="client@exemple.com"/></label>
            <label className="grid gap-1 text-sm font-medium">Nom du client (facultatif)<Input maxLength={120} value={customerName} onChange={(e)=>setCustomerName(e.target.value)} placeholder="Nom et prénom"/></label>
            <label className="grid gap-1 text-sm font-medium">Objet<Input required maxLength={180} value={subject} onChange={(e)=>setSubject(e.target.value)} placeholder="Objet du message"/></label>
            <div className="min-h-[180px]"><p className="mb-2 text-sm font-medium">Message</p><SupportRichComposer onChange={setBody} resetKey={resetKey} disabled={sending}/></div>
            <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" disabled={sending} onChange={event=>chooseEmailImages(event.currentTarget.files)}/>
            <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={sending||imageFiles.length>=3} onClick={()=>imageInputRef.current?.click()}><Paperclip className="mr-2 h-4 w-4"/>Joindre des images</Button><span className="text-xs text-muted-foreground">JPG, PNG ou WebP · 3 images · 5 Mo chacune</span></div>
            {imageFiles.length>0&&<div className="flex flex-wrap gap-2">{imageFiles.map((file,index)=><div key={file.name+file.size} className="flex max-w-full items-center gap-2 rounded-lg border bg-muted/30 px-2 py-1.5 text-xs"><span className="max-w-[180px] truncate">{file.name}</span><button type="button" disabled={sending} onClick={()=>setImageFiles(current=>current.filter((_,i)=>i!==index))} aria-label={"Retirer "+file.name}><X className="h-3.5 w-3.5"/></button></div>)}</div>}
            <div className="mt-auto flex justify-end border-t pt-3"><Button type="submit" disabled={sending || (!body.replace(/<[^>]*>/g, "").trim()&&!imageFiles.length)}>{sending?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Send className="mr-2 h-4 w-4"/>}{sending?"Envoi…":"Envoyer l’e-mail"}</Button></div>
          </form>
        </> : selected ? <>
          <header className="flex shrink-0 flex-wrap items-center gap-2 border-b p-3 sm:gap-3 sm:p-4"><Button variant="ghost" size="icon" onClick={()=>{setSelectedId(null);setBody("");}} aria-label="Retour"><ArrowLeft className="h-4 w-4"/></Button><span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted"><img src={fallbackCustomer} alt="" className="h-full w-full object-cover"/></span><div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{selected.customer_name || selected.customer_email}</h2><p className="truncate text-xs text-muted-foreground">{selected.customer_email} · {selected.subject}</p></div><details className="relative ml-auto shrink-0"><summary className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-lg border text-lg font-semibold text-muted-foreground hover:bg-muted" aria-label="Actions de la conversation">···</summary><div className="absolute right-0 top-11 z-50 grid w-64 max-w-[calc(100vw-2rem)] gap-1 rounded-xl border bg-background p-1.5 shadow-2xl"><button type="button" className="w-full whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm leading-5 hover:bg-muted" onClick={startNewWithSameContact}>Nouvelle conversation</button><button type="button" className="w-full whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm leading-5 hover:bg-muted" onClick={()=>void updateConversationStatus(selected.status === "open" ? "closed" : "open")}>{selected.status === "open" ? "Clôturer la conversation" : "Rouvrir la conversation"}</button></div></details></header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {messages.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin"/></div>}
            {messages.isError && <p className="p-4 text-sm text-destructive">Impossible de charger les messages. Réessayez.</p>}
            {messages.data?.emailHtml ? <iframe ref={iframeRef} title="Aperçu fidèle de l’e-mail reçu" srcDoc={messages.data.emailHtml} sandbox="allow-same-origin" onLoad={() => { try { const doc = iframeRef.current?.contentDocument; if (doc) iframeRef.current?.contentWindow?.scrollTo(0, Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0)); } catch { /* sandboxed preview */ } }} className="h-[min(68dvh,720px)] min-h-[420px] w-full bg-white" /> : messages.isLoading ? <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin"/></div> : null}{(messages.data?.messages || []).some(message=>message.attachments?.length) && <div className="border-t p-3"><p className="mb-2 text-xs font-semibold text-muted-foreground">PIÈCES JOINTES</p>{(messages.data?.messages || []).map(message=><EmailAttachmentList key={message.id} attachments={message.attachments}/>)}</div>}{messages.isError && <p className="p-4 text-sm text-destructive">Impossible de charger les messages. Réessayez.</p>}
          </div>
                    {selected.status==="open" ? <form onSubmit={submit} className="shrink-0 space-y-2 border-t p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:p-3"><SupportRichComposer onChange={setBody} resetKey={resetKey} disabled={sending}/><input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" disabled={sending} onChange={event=>chooseEmailImages(event.currentTarget.files)}/>{imageFiles.length>0&&<div className="flex flex-wrap gap-2">{imageFiles.map((file,index)=><div key={file.name+file.size} className="flex max-w-full items-center gap-2 rounded-lg border bg-muted/30 px-2 py-1.5 text-xs"><span className="max-w-[180px] truncate">{file.name}</span><button type="button" disabled={sending} onClick={()=>setImageFiles(current=>current.filter((_,i)=>i!==index))} aria-label={"Retirer "+file.name}><X className="h-3.5 w-3.5"/></button></div>)}</div>}<div className="flex min-w-0 items-center gap-2"><Button type="button" variant="outline" size="sm" className="shrink-0" disabled={sending||imageFiles.length>=3} onClick={()=>imageInputRef.current?.click()}><Paperclip className="mr-1.5 h-4 w-4"/>Joindre</Button><span className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground sm:block">Images JPG, PNG ou WebP · 3 maximum</span><Button type="submit" className="ml-auto shrink-0" disabled={sending||(!body.replace(/<[^>]*>/g,"").trim()&&!imageFiles.length)}>{sending?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Send className="mr-2 h-4 w-4"/>}{sending?"Envoi…":"Envoyer"}</Button></div></form> : <p className="border-t p-4 text-center text-xs text-muted-foreground">Conversation clôturée.</p>}
        </> : <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><Mail className="h-9 w-9"/><p className="mt-3 text-sm">Sélectionnez une conversation ou démarrez un nouveau message.</p></div>}
      </div>
    </section>
  </div>;
}
