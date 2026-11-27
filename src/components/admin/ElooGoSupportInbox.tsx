import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageCircle, MessageSquareText, Send, Search, CheckCircle2, RotateCcw, ArrowLeft, Plus, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SupportRichComposer } from "@/components/support/SupportRichComposer";
import { SupportImagePicker } from "@/components/support/SupportImagePicker";
import { uploadSupportImage, removeUnattachedSupportImage } from "@/components/support/support-attachments";
import { SupportMessageCard, type SupportAgentIdentity } from "@/components/support/SupportMessageCard";
import { ElooGoPublicSupportInbox } from "@/components/admin/ElooGoPublicSupportInbox";
import { ElooGoContactInbox } from "@/components/admin/ElooGoContactInbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatMessageDate } from "@/lib/message-date";
import { TenantEmailSecuritySupportQueue } from "@/components/admin/TenantEmailSecuritySupportQueue";

const dbAny = db as any;
type Thread = { id: string; tenant_id: string; subject: string; status: "open" | "in_progress" | "waiting" | "resolved"; category: string; priority: string; assigned_to: string | null; last_message_at: string; last_message_preview: string | null; tenant?: { name: string; slug: string; sector: string } | null };
type Message = { id: string; conversation_id: string; tenant_id: string; sender_id: string; sender_type: "business" | "eloogo"; body: string; created_at: string; attachment_path: string | null; attachment_name: string | null; attachment_mime_type: string | null };

export function ElooGoSupportInbox({ initialConversationId, initialTab = "business", fullScreen = false, hideTabs = false, startNewConversation = false }: { initialConversationId?: string; initialTab?: "business" | "public" | "contact"; fullScreen?: boolean; hideTabs?: boolean; startNewConversation?: boolean }) {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [mobileShowConversation, setMobileShowConversation] = useState(false);
  const [composerResetKey, setComposerResetKey] = useState(0);
  const [showNewConversation, setShowNewConversation] = useState(false);
  const [newTenantId, setNewTenantId] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [newBody, setNewBody] = useState("");
  const [creatingConversation, setCreatingConversation] = useState(false);
  const [internalNote, setInternalNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  useEffect(() => { if (startNewConversation) setShowNewConversation(true); }, [startNewConversation]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const threads = useQuery({
    queryKey: ["admin-eloogo-support-threads"],
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_conversations")
        .select("id,tenant_id,subject,status,category,priority,assigned_to,last_message_at,last_message_preview")
        .order("last_message_at", { ascending: false }).limit(300);
      if (error) throw error;

      // Resolve company identities explicitly by tenant_id. The nested PostgREST
      // relation can be null when its FK relationship is not exposed to the API;
      // never display the generic "Entreprise" label for every conversation.
      const tenantIds = [...new Set((data ?? []).map((thread: { tenant_id: string }) => thread.tenant_id).filter(Boolean))];
      const { data: tenantRows, error: tenantError } = tenantIds.length
        ? await dbAny.from("tenants").select("id,name,slug,sector").in("id", tenantIds)
        : { data: [], error: null };
      if (tenantError) throw tenantError;
      const tenantById = new Map((tenantRows ?? []).map((tenant: { id: string; name: string; slug: string; sector: string }) => [tenant.id, tenant]));
      return (data ?? []).map((thread: Omit<Thread, "tenant">) => ({
        ...thread,
        tenant: tenantById.get(thread.tenant_id) ?? null,
      })) as Thread[];
    },
  });
  const tenantChoices = useQuery({
    queryKey: ["support-initiate-tenant-choices"],
    enabled: showNewConversation,
    queryFn: async () => {
      const { data, error } = await db.rpc("list_support_contact_tenants");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; slug: string; sector: string }[];
    },
  });
  const agents = useQuery({
    queryKey: ["platform-support-agents"],
    staleTime: 60_000,
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await db.rpc("list_platform_support_agents");
      if (error) throw error;
      return (data ?? []) as SupportAgentIdentity[];
    },
  });
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: Boolean((selectedId && mobileShowConversation) || showNewConversation) } }));
  }, [selectedId, mobileShowConversation, showNewConversation]);
  useEffect(() => () => window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: false } })), []);

  useEffect(() => {
    if (initialConversationId && threads.data?.some((thread) => thread.id === initialConversationId)) {
      setSelectedId(initialConversationId);
      setMobileShowConversation(true);
    }
  }, [initialConversationId, threads.data]);

  const selected = (threads.data ?? []).find((thread) => thread.id === selectedId) ?? null;
  const messages = useQuery({
    queryKey: ["admin-eloogo-support-messages", selectedId],
    enabled: Boolean(selectedId),
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_messages").select("id,conversation_id,tenant_id,sender_id,sender_type,body,created_at,attachment_path,attachment_name,attachment_mime_type").eq("conversation_id", selectedId).order("created_at", { ascending: true }).limit(300);
      if (error) throw error;
      return (data ?? []) as Message[];
    },
  });
  const notes = useQuery({
    queryKey: ["admin-eloogo-support-notes", selectedId],
    enabled: Boolean(selectedId),
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_notes").select("id,author_id,body,created_at").eq("conversation_id", selectedId).order("created_at", { ascending: true }).limit(200);
      if (error) throw error;
      return (data ?? []) as { id: string; author_id: string; body: string; created_at: string }[];
    },
  });
  async function addInternalNote(event: React.FormEvent) {
    event.preventDefault();
    const value = internalNote.trim();
    if (!selected || !value || savingNote) return;
    setSavingNote(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Session expirée. Reconnectez-vous.");
      const { error } = await dbAny.from("eloogo_support_notes").insert({ conversation_id: selected.id, tenant_id: selected.tenant_id, author_id: userData.user.id, body: value });
      if (error) throw error;
      setInternalNote("");
      await qc.invalidateQueries({ queryKey: ["admin-eloogo-support-notes", selected.id] });
      toast.success("Note interne ajoutée.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’ajouter la note interne.");
    } finally { setSavingNote(false); }
  }
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.data?.length, notes.data?.length, selectedId]);
  useEffect(() => {
    if (!selectedId) return;
    const channel = supabase.channel("eloogo-support-admin-" + selectedId)
      .on("postgres_changes", { event: "*", schema: "public", table: "eloogo_support_messages", filter: "conversation_id=eq." + selectedId }, () => {
        void qc.invalidateQueries({ queryKey: ["admin-eloogo-support-messages", selectedId] });
        void qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "eloogo_support_conversations", filter: "id=eq." + selectedId }, () => { void qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] }); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [selectedId, qc]);

  async function reply(event: React.FormEvent) {
    event.preventDefault();
    const html = body.trim();
    const plainText = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
    if (!selected || (!plainText && !imageFile) || sending) return;
    const content = `[[ELOOGO_HTML_V1]]:${html || "<p>Image jointe</p>"}`;
    if (content.length > 20000) {
      toast.error("Le message est trop long. Raccourcissez-le avant l’envoi.");
      return;
    }
    setSending(true);
    let uploadedPath: string | null = null;
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Session expirée. Reconnectez-vous.");
      const attachment = imageFile ? await uploadSupportImage(imageFile, selected.tenant_id, selected.id, userData.user.id) : null;
      uploadedPath = attachment?.attachment_path ?? null;
      const { error } = await dbAny.from("eloogo_support_messages").insert({
        conversation_id: selected.id, tenant_id: selected.tenant_id,
        sender_id: userData.user.id, sender_type: "eloogo", body: content,
        ...(attachment ?? {}),
      });
      if (error) throw error;

      // Persist the reply first, then notify the business by email using the same
      // delivery pipeline as the initial support conversation message.
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Réponse enregistrée, mais session expirée : l’e-mail n’a pas été envoyé.");

      let emailSent = false;
      let emailError = "erreur d’envoi";
      try {
        const emailResponse = await fetch("/api/internal/support-conversation-email", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
          body: JSON.stringify({ conversationId: selected.id, bodyHtml: html || "<p>Image jointe dans votre espace ElooGo.</p>" }),
        });
        const emailResult = await emailResponse.json().catch(() => ({})) as { error?: string; sent?: boolean };
        emailSent = emailResponse.ok && emailResult.sent === true;
        if (!emailSent) emailError = emailResult.error || "erreur d’envoi";
      } catch (emailFailure) {
        emailError = emailFailure instanceof Error ? emailFailure.message : emailError;
      }

      setBody("");
      setImageFile(null);
      setComposerResetKey((key) => key + 1);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-messages", selected.id] }),
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] }),
      ]);
      if (emailSent) {
        toast.success("Réponse envoyée et e-mail transmis à l’entreprise.");
      } else {
        toast.error("Réponse enregistrée dans ElooGo, mais l’e-mail n’a pas été envoyé : " + emailError);
      }
    } catch (error) {
      if (uploadedPath) await removeUnattachedSupportImage(uploadedPath);
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer la réponse.");
    } finally { setSending(false); }
  }

  async function startConversation(event: React.FormEvent) {
    event.preventDefault();
    const html = newBody.trim();
    const textContent = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
    if (!newTenantId || !newSubject.trim() || !textContent || creatingConversation) return;
    setCreatingConversation(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Session expirée. Reconnectez-vous.");
      const now = new Date().toISOString();
      const { data: conversation, error: conversationError } = await dbAny.from("eloogo_support_conversations").insert({
        tenant_id: newTenantId, subject: newSubject.trim(), status: "open", created_by: userData.user.id,
        category: "general", priority: "normal", assigned_to: userData.user.id,
        last_message_at: now, last_message_preview: textContent.slice(0, 240), updated_at: now,
      }).select("id").single();
      if (conversationError || !conversation) throw new Error(conversationError?.message || "Impossible de créer la conversation.");
      const { error: messageError } = await dbAny.from("eloogo_support_messages").insert({
        conversation_id: conversation.id, tenant_id: newTenantId, sender_id: userData.user.id,
        sender_type: "eloogo", body: "[[ELOOGO_HTML_V1]]:" + html,
      });
      if (messageError) {
        await dbAny.from("eloogo_support_conversations").delete().eq("id", conversation.id);
        throw messageError;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Session expirée. Reconnectez-vous.");
      const emailResponse = await fetch("/api/internal/support-conversation-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ conversationId: conversation.id, bodyHtml: html }),
      });
      const emailResult = await emailResponse.json().catch(() => ({})) as { error?: string; sent?: boolean };
      if (!emailResponse.ok) {
        toast.error("Conversation enregistrée, mais l’e-mail n’a pas été envoyé : " + (emailResult.error || "erreur d’envoi"));
      } else {
        toast.success("Conversation créée et premier e-mail envoyé à l’entreprise.");
      }
      setShowNewConversation(false); setNewTenantId(""); setNewSubject(""); setNewBody(""); setComposerResetKey((key) => key + 1);
      setSelectedId(conversation.id); setMobileShowConversation(true);
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] }), qc.invalidateQueries({ queryKey: ["admin-eloogo-support-messages", conversation.id] })]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : (error && typeof error === "object" && "message" in error ? String(error.message) : "Impossible de démarrer la conversation."));
    } finally { setCreatingConversation(false); }
  }

  async function updateThread(patch: Record<string, unknown>, success: string) {
    if (!selected) return;
    const { data, error } = await dbAny.from("eloogo_support_conversations").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", selected.id).select("id,status").maybeSingle();
    if (error) { toast.error("Impossible de mettre à jour cette demande : " + error.message); return false; }
    if (!data) { toast.error("La demande n’a pas été modifiée. Vérifiez vos droits puis actualisez la page."); return false; }
    toast.success(success);
    await qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] });
    return true;
  }
  async function resolveThread() {
    if (!selected || !(await updateThread({ status: "resolved" }, "Demande résolue."))) return;
    try {
      const { data: session } = await supabase.auth.getSession();
      const response = await fetch("/api/internal/support-satisfaction-email", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (session.session?.access_token || "") },
        body: JSON.stringify({ conversationId: selected.id }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; sent?: boolean };
      if (!response.ok || !result.sent) throw new Error(result.error || "Invitation non envoyée.");
      toast.success("Invitation de satisfaction envoyée au client.");
      await qc.invalidateQueries({ queryKey: ["support-satisfaction-surveys"] });
    } catch (error) {
      toast.message("La demande est bien clôturée. L’invitation de satisfaction n’a pas été envoyée : " + (error instanceof Error ? error.message : "erreur d’envoi"));
    }
  }

  return (
    <Tabs key={initialTab} defaultValue={initialTab} className={fullScreen ? "flex h-full min-h-0 w-full flex-col gap-2 overflow-hidden" : "w-full space-y-4"}>
      <div className={fullScreen ? "flex shrink-0 flex-col gap-2 border-b px-3 pb-2 sm:flex-row sm:items-center sm:justify-end sm:px-4" : "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}>
        {!fullScreen && <div><h2 className="text-lg font-semibold">Centre de support ElooGo</h2><p className="text-sm text-muted-foreground">Conversations entreprises, visiteurs et demandes de contact.</p></div>}
        {initialTab === "business" && <Button size="sm" className={fullScreen ? "w-full sm:w-auto" : ""} onClick={() => setShowNewConversation((v) => !v)}><Plus className="mr-2 h-4 w-4"/>Contacter une entreprise</Button>}
        {!hideTabs && <TabsList className="grid h-auto w-full grid-cols-4 rounded-xl p-1 sm:w-auto">
          <TabsTrigger value="business" className="min-h-10 rounded-lg px-3 text-xs sm:text-sm">Entreprises</TabsTrigger>
          <TabsTrigger value="public" className="min-h-10 rounded-lg px-3 text-xs sm:text-sm">Visiteurs du site</TabsTrigger>
          <TabsTrigger value="contact" className="min-h-10 rounded-lg px-3 text-xs sm:text-sm">Formulaire contact</TabsTrigger>
          <TabsTrigger value="security" className="min-h-10 rounded-lg px-3 text-xs sm:text-sm">Phishing & sécurité</TabsTrigger>
        </TabsList>}
      </div>
      {showNewConversation && <form onSubmit={startConversation} className="fixed inset-0 z-[100] flex h-[100dvh] min-h-0 flex-col overflow-y-auto overscroll-contain bg-background p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
        <div className="mb-2 flex items-start justify-between gap-3 border-b pb-4"><div className="min-w-0"><h3 className="text-xl font-semibold">Contacter une entreprise</h3><p className="mt-1 text-sm text-muted-foreground">Démarrez une conversation privée avec une entreprise.</p></div><Button type="button" variant="outline" onClick={() => setShowNewConversation(false)} aria-label="Fermer le formulaire">Fermer</Button></div>
        <label className="mt-2 block text-sm font-medium">Entreprise</label>
        {tenantChoices.isLoading && <p className="text-sm text-muted-foreground">Chargement des entreprises…</p>}
        {tenantChoices.isError && <p role="alert" className="text-sm text-destructive">Impossible de charger les entreprises. Réessayez dans quelques instants.</p>}
        <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={newTenantId} onChange={(e) => setNewTenantId(e.target.value)} required><option value="">Sélectionner une entreprise…</option>{(tenantChoices.data ?? []).map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name} · {tenant.slug}</option>)}</select>
        <label className="block text-sm font-medium">Objet</label><Input value={newSubject} onChange={(e) => setNewSubject(e.target.value)} placeholder="Objet de la discussion" maxLength={180} required/>
        <label className="block text-sm font-medium">Premier message</label><SupportRichComposer onChange={setNewBody} resetKey={composerResetKey} disabled={creatingConversation}/>
        <div className="mt-3 flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => setShowNewConversation(false)}>Annuler</Button><Button type="submit" disabled={creatingConversation || tenantChoices.isLoading || tenantChoices.isError || !newTenantId || !newSubject.trim() || !newBody.replace(/<[^>]*>/g,"").trim()}>{creatingConversation?"Création…":<><Send className="mr-2 h-4 w-4"/>Démarrer la discussion</>}</Button></div>
      </form>}
      <TabsContent value="public" className={fullScreen ? "mt-0 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none" : "mt-0 focus-visible:outline-none"}><ElooGoPublicSupportInbox fullScreen={fullScreen} initialConversationId={initialConversationId} /></TabsContent>
      <TabsContent value="contact" className={fullScreen ? "mt-0 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none" : "mt-0 focus-visible:outline-none"}><ElooGoContactInbox initialConversationId={initialConversationId} /></TabsContent>
      <TabsContent value="business" className={fullScreen ? "mt-0 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none" : "mt-0 focus-visible:outline-none"}>
    <section className={fullScreen ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-background" : "overflow-hidden rounded-2xl border bg-background"}>
      {!fullScreen && <div className="flex min-w-0 items-center gap-3 border-b p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></span>
        <div className="min-w-0"><h2 className="font-semibold">Support ElooGo · Entreprises</h2><p className="text-xs text-muted-foreground">Même interface de support ElooGo, dédiée aux entreprises.</p></div>
      </div>}
      <div className={`grid min-h-0 flex-1 ${selected ? "md:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.4fr)]" : "grid-cols-1"}`}>
        <div className={selected && mobileShowConversation ? "hidden md:block md:overflow-y-auto md:border-r" : (fullScreen ? "min-h-0 overflow-y-auto border-b md:border-b-0 md:border-r" : "max-h-[calc(100dvh-17rem)] overflow-y-auto border-b md:max-h-[calc(100dvh-13rem)] md:border-b-0 md:border-r")}>
          <div className="sticky top-0 z-10 border-b bg-background p-3">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une entreprise…" aria-label="Rechercher une conversation" className="pl-9" /></div>
            <p className="mt-2 text-xs text-muted-foreground">{(threads.data ?? []).filter((t) => !search || (t.tenant?.name ?? "").toLowerCase().includes(search.toLowerCase()) || (t.last_message_preview ?? t.subject).toLowerCase().includes(search.toLowerCase())).length} conversation(s)</p>
          </div>
          {(threads.data ?? []).filter((t) => !search || (t.tenant?.name ?? "").toLowerCase().includes(search.toLowerCase()) || (t.last_message_preview ?? t.subject).toLowerCase().includes(search.toLowerCase())).map((thread) => (
            <button key={thread.id} onClick={() => { setSelectedId(thread.id); setMobileShowConversation(true); }} className={`block w-full border-b p-3 text-left transition hover:bg-muted/60 ${selectedId === thread.id ? "bg-muted" : ""}`}>
              <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{thread.tenant?.name ?? "Entreprise"}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${thread.status === "resolved" ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700"}`}>{({open:"Ouverte",in_progress:"En cours",waiting:"En attente",resolved:"Résolue"} as Record<string,string>)[thread.status]}</span></div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{thread.last_message_preview ?? thread.subject}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatMessageDate(thread.last_message_at)}</p>
            </button>
          ))}
          {threads.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /><span className="ml-2 text-sm text-muted-foreground">Chargement des conversations…</span></div>}
          {threads.isError && <div className="p-5 text-sm text-destructive"><p className="font-semibold">Impossible de charger les conversations.</p><p className="mt-1 break-words">{threads.error instanceof Error ? threads.error.message : "Vérifiez les droits d’accès au centre de support."}</p><Button className="mt-3" size="sm" variant="outline" onClick={() => void threads.refetch()}>Réessayer</Button></div>}
          {!threads.isLoading && !threads.isError && !threads.data?.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune discussion pour le moment.</p>}
        </div>
        <div className={selected && mobileShowConversation ? (fullScreen ? "fixed inset-0 z-[100] flex h-[100dvh] min-h-0 min-w-0 flex-col bg-background shadow-2xl" : "fixed inset-0 z-[100] flex h-[100dvh] min-h-0 min-w-0 flex-col bg-background shadow-2xl md:relative md:inset-auto md:z-auto md:h-full md:max-h-none md:rounded-none md:border-0 md:shadow-none") : selected ? "hidden min-h-[420px] min-w-0 flex-col md:flex" : "hidden"}>
          {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><MessageSquareText className="h-8 w-8" /><p className="mt-3 text-sm">Sélectionnez une discussion pour répondre.</p></div> : <>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
              <div className="flex min-w-0 items-center gap-3"><Button type="button" size="icon" variant="ghost" onClick={() => { setMobileShowConversation(false); setSelectedId(null); }} aria-label="Quitter la conversation" title="Quitter la conversation" className="shrink-0 rounded-full"><ArrowLeft className="h-5 w-5" /></Button><span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl"><svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#f1f5f9"/><circle cx="24" cy="17" r="7" fill="none" stroke="#475569" strokeWidth="2.8"/><path d="M10.5 38c1.7-7.1 6.5-10.8 13.5-10.8S35.8 30.9 37.5 38" fill="none" stroke="#475569" strokeWidth="2.8" strokeLinecap="round"/></svg></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{selected.tenant?.name ?? "Entreprise"}</p><p className="truncate text-xs text-muted-foreground">{selected.tenant?.slug ? "@" + selected.tenant.slug : "Compte entreprise"} · {selected.status === "resolved" ? "Clôturée" : selected.status === "waiting" ? "En attente de réponse" : selected.status === "in_progress" ? "En cours" : "Ouverte"}</p></div></div>
              <div className="flex flex-wrap items-center gap-2">
                
                <label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><span className="hidden whitespace-nowrap sm:inline">Assigner à</span><select aria-label="Assigner la conversation à un agent" className="h-9 max-w-[180px] rounded-md border bg-background px-2 text-xs text-foreground" value={selected.assigned_to ?? ""} disabled={agents.isLoading || agents.isError} onChange={(event) => void updateThread({ assigned_to: event.target.value || null }, event.target.value ? "Conversation attribuée." : "Conversation remise dans la file de l’équipe.")}><option value="">File de l’équipe</option>{(agents.data ?? []).map((agent) => <option key={agent.user_id} value={agent.user_id}>{agent.display_name} · {agent.professional_title || agent.role}</option>)}</select></label>
                {selected.status === "resolved" ? <Button type="button" size="sm" variant="outline" onClick={() => void updateThread({status:"open"}, "Conversation rouverte.")}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />Rouvrir</Button> : <Button type="button" size="sm" variant="outline" onClick={() => void resolveThread()}><CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />Clôturer</Button>}
                {agents.isError && <span className="text-xs text-destructive">Agents indisponibles</span>}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background p-1 pb-4 sm:p-2">
              {messages.isLoading && <div className="flex justify-center p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>}
              {(notes.data ?? []).map((note) => <article key={note.id} className="mx-auto max-w-3xl rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-3"><div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300"><StickyNote className="h-3.5 w-3.5"/>Note interne · Équipe ElooGo <span className="ml-auto font-normal">{formatMessageDate(note.created_at)}</span></div><p className="mt-2 whitespace-pre-wrap text-sm">{note.body}</p></article>)}
              {(messages.data ?? []).map((message) => <SupportMessageCard key={message.id} senderType={message.sender_type} senderId={message.sender_id} body={message.body} createdAt={message.created_at} businessName={selected.tenant?.name ?? "Entreprise"} agent={(agents.data ?? []).find((item) => item.user_id === message.sender_id)} compact attachmentPath={message.attachment_path} attachmentName={message.attachment_name} attachmentMimeType={message.attachment_mime_type} />)}
              <div ref={bottomRef} />
            </div>
            <div className="max-h-[48dvh] shrink-0 overflow-y-auto overscroll-contain border-t bg-background p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:max-h-[46dvh] sm:p-4">
              <form onSubmit={addInternalNote} className="mb-3 flex flex-wrap gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-2"><Input value={internalNote} onChange={(event) => setInternalNote(event.target.value)} placeholder="Ajouter une note interne (visible uniquement par l’équipe)" maxLength={2000} disabled={savingNote} className="min-w-0 flex-1"/><Button type="submit" size="sm" variant="outline" disabled={savingNote || !internalNote.trim()}>{savingNote ? <Loader2 className="h-4 w-4 animate-spin"/> : <StickyNote className="mr-1.5 h-4 w-4"/>}Note interne</Button></form>
              {selected.status !== "resolved" ? <form onSubmit={reply} className="space-y-2">
                <SupportRichComposer onChange={setBody} resetKey={composerResetKey} disabled={sending} />
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0 flex-1"><SupportImagePicker file={imageFile} onChange={setImageFile} disabled={sending} /></div>
                  <Button type="submit" disabled={sending || (!body.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() && !imageFile)} aria-label="Envoyer la réponse">{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Send className="mr-2 h-4 w-4" />Envoyer</>}</Button>
                </div>
                <p className="text-[11px] text-muted-foreground">Réponse visible par l’entreprise</p>
              </form> : <div className="flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Conversation clôturée</div>}
            </div>
          </>}
        </div>
      </div>
    </section>
      </TabsContent>
      {!hideTabs && <TabsContent value="security" className="mt-0 focus-visible:outline-none"><TenantEmailSecuritySupportQueue /></TabsContent>}
    </Tabs>
  );
}
