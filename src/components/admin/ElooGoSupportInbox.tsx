import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageCircle, MessageSquareText, Send, Search, CheckCircle2, RotateCcw, ArrowLeft } from "lucide-react";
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

const dbAny = db as any;
type Thread = { id: string; tenant_id: string; subject: string; status: "open" | "in_progress" | "waiting" | "resolved"; category: string; priority: string; assigned_to: string | null; last_message_at: string; last_message_preview: string | null; tenant?: { name: string; slug: string; sector: string } | null };
type Message = { id: string; conversation_id: string; tenant_id: string; sender_id: string; sender_type: "business" | "eloogo"; body: string; created_at: string; attachment_path: string | null; attachment_name: string | null; attachment_mime_type: string | null };

export function ElooGoSupportInbox({ initialConversationId, fullScreen = false }: { initialConversationId?: string; fullScreen?: boolean }) {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [mobileShowConversation, setMobileShowConversation] = useState(false);
  const [composerResetKey, setComposerResetKey] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const threads = useQuery({
    queryKey: ["admin-eloogo-support-threads"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_conversations").select("id,tenant_id,subject,status,category,priority,assigned_to,last_message_at,last_message_preview,tenant:tenants(name,slug,sector)").order("last_message_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as Thread[];
    },
  });
  const agents = useQuery({
    queryKey: ["platform-support-agents"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("list_platform_support_agents");
      if (error) throw error;
      return (data ?? []) as SupportAgentIdentity[];
    },
  });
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
    refetchInterval: 3000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_messages").select("id,conversation_id,tenant_id,sender_id,sender_type,body,created_at,attachment_path,attachment_name,attachment_mime_type").eq("conversation_id", selectedId).order("created_at", { ascending: true }).limit(300);
      if (error) throw error;
      return (data ?? []) as Message[];
    },
  });
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.data?.length, selectedId]);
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
      setBody("");
      setImageFile(null);
      setComposerResetKey((key) => key + 1);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-messages", selected.id] }),
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] }),
      ]);
    } catch (error) {
      if (uploadedPath) await removeUnattachedSupportImage(uploadedPath);
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer la réponse.");
    } finally { setSending(false); }
  }

  async function updateThread(patch: Record<string, unknown>, success: string) {
    if (!selected) return;
    const { error } = await dbAny.from("eloogo_support_conversations").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", selected.id);
    if (error) return toast.error("Impossible de mettre à jour cette demande.");
    toast.success(success);
    await qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] });
  }
  async function resolveThread() { await updateThread({ status: "resolved" }, "Demande résolue."); }

  return (
    <Tabs defaultValue="business" className={fullScreen ? "flex h-full min-h-0 w-full flex-col gap-2 overflow-hidden" : "w-full space-y-4"}>
      <div className={fullScreen ? "flex shrink-0 flex-col gap-2 border-b px-3 pb-2 sm:flex-row sm:items-center sm:justify-between sm:px-4" : "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}>
        <div><h2 className="text-lg font-semibold">Centre de support ElooGo</h2><p className="text-sm text-muted-foreground">Deux files indépendantes, chacune avec ses propres conversations et son suivi.</p></div>
        <TabsList className="grid h-auto w-full grid-cols-3 rounded-xl p-1 sm:w-auto">
          <TabsTrigger value="business" className="min-h-10 rounded-lg px-3 text-xs sm:text-sm">Entreprises</TabsTrigger>
          <TabsTrigger value="public" className="min-h-10 rounded-lg px-3 text-xs sm:text-sm">Visiteurs du site</TabsTrigger>
          <TabsTrigger value="contact" className="min-h-10 rounded-lg px-3 text-xs sm:text-sm">Formulaire contact</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="public" className={fullScreen ? "mt-0 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none" : "mt-0 focus-visible:outline-none"}><ElooGoPublicSupportInbox fullScreen={fullScreen} /></TabsContent>
      <TabsContent value="contact" className={fullScreen ? "mt-0 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none" : "mt-0 focus-visible:outline-none"}><ElooGoContactInbox /></TabsContent>
      <TabsContent value="business" className={fullScreen ? "mt-0 flex min-h-0 flex-1 flex-col overflow-hidden focus-visible:outline-none" : "mt-0 focus-visible:outline-none"}>
    <section className={fullScreen ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-background" : "overflow-hidden rounded-2xl border bg-background"}>
      <div className="flex items-center gap-3 border-b p-4">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></span>
        <div><h2 className="font-semibold">Support ElooGo · Entreprises</h2><p className="text-xs text-muted-foreground">Même interface de support ElooGo, dédiée aux entreprises.</p></div>
      </div>
      <div className={`grid min-h-0 flex-1 ${selected ? "md:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.4fr)]" : "grid-cols-1"}`}>
        <div className={selected && mobileShowConversation ? "hidden md:block md:overflow-y-auto md:border-r" : (fullScreen ? "min-h-0 overflow-y-auto border-b md:border-b-0 md:border-r" : "max-h-[calc(100dvh-17rem)] overflow-y-auto border-b md:max-h-[calc(100dvh-13rem)] md:border-b-0 md:border-r")}>
          <div className="sticky top-0 z-10 border-b bg-background p-3">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une entreprise…" aria-label="Rechercher une conversation" className="pl-9" /></div>
            <p className="mt-2 text-xs text-muted-foreground">{(threads.data ?? []).filter((t) => !search || (t.tenant?.name ?? "").toLowerCase().includes(search.toLowerCase()) || (t.last_message_preview ?? t.subject).toLowerCase().includes(search.toLowerCase())).length} conversation(s)</p>
          </div>
          {(threads.data ?? []).filter((t) => !search || (t.tenant?.name ?? "").toLowerCase().includes(search.toLowerCase()) || (t.last_message_preview ?? t.subject).toLowerCase().includes(search.toLowerCase())).map((thread) => (
            <button key={thread.id} onClick={() => { setSelectedId(thread.id); setMobileShowConversation(true); }} className={`block w-full border-b p-3 text-left transition hover:bg-muted/60 ${selectedId === thread.id ? "bg-muted" : ""}`}>
              <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{thread.tenant?.name ?? "Entreprise"}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${thread.status === "resolved" ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700"}`}>{({open:"Ouverte",in_progress:"En cours",waiting:"En attente",resolved:"Résolue"} as Record<string,string>)[thread.status]}</span></div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{thread.last_message_preview ?? thread.subject}</p><p className="mt-1 text-[10px] text-muted-foreground">{new Date(thread.last_message_at).toLocaleString("fr-FR")}</p>
            </button>
          ))}
          {!threads.data?.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune discussion pour le moment.</p>}
        </div>
        <div className={selected && mobileShowConversation ? "fixed inset-0 z-50 flex h-[100dvh] min-h-0 min-w-0 flex-col bg-background shadow-2xl md:relative md:inset-auto md:z-auto md:h-full md:max-h-none md:rounded-none md:border-0 md:shadow-none" : selected ? "hidden min-h-[420px] min-w-0 flex-col md:flex" : "hidden"}>
          {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><MessageSquareText className="h-8 w-8" /><p className="mt-3 text-sm">Sélectionnez une discussion pour répondre.</p></div> : <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3 sm:p-4">
              <div className="flex min-w-0 items-center gap-3"><Button type="button" size="icon" variant="ghost" onClick={() => { setMobileShowConversation(false); setSelectedId(null); }} aria-label="Retour à la liste des entreprises" title="Retour à la liste" className="shrink-0 rounded-full md:hidden"><ArrowLeft className="h-5 w-5" /></Button><span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl"><svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#f1f5f9"/><circle cx="24" cy="17" r="7" fill="none" stroke="#475569" strokeWidth="2.8"/><path d="M10.5 38c1.7-7.1 6.5-10.8 13.5-10.8S35.8 30.9 37.5 38" fill="none" stroke="#475569" strokeWidth="2.8" strokeLinecap="round"/></svg></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{selected.tenant?.name ?? "Entreprise"}</p><p className="truncate text-xs text-muted-foreground">{selected.tenant?.slug ? "@" + selected.tenant.slug : "Compte entreprise"} · {selected.status === "resolved" ? "Clôturée" : selected.status === "waiting" ? "En attente de réponse" : selected.status === "in_progress" ? "En cours" : "Ouverte"}</p></div></div>
              <div className="flex flex-wrap items-center gap-2">
                
                <label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><span className="hidden whitespace-nowrap sm:inline">Assigner à</span><select aria-label="Assigner la conversation à un agent" className="h-9 max-w-[180px] rounded-md border bg-background px-2 text-xs text-foreground" value={selected.assigned_to ?? ""} disabled={agents.isLoading || agents.isError} onChange={(event) => void updateThread({ assigned_to: event.target.value || null }, event.target.value ? "Conversation attribuée." : "Conversation remise dans la file de l’équipe.")}><option value="">File de l’équipe</option>{(agents.data ?? []).map((agent) => <option key={agent.user_id} value={agent.user_id}>{agent.display_name.split(/\s+/)[0]}</option>)}</select></label>
                {selected.status === "resolved" ? <Button type="button" size="sm" variant="outline" onClick={() => void updateThread({status:"open"}, "Conversation rouverte.")}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />Rouvrir</Button> : <Button type="button" size="sm" variant="outline" onClick={() => void resolveThread()}><CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />Clôturer</Button>}
                {agents.isError && <span className="text-xs text-destructive">Agents indisponibles</span>}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-background p-1 sm:p-2">
              {messages.isLoading && <div className="flex justify-center p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>}
              {(messages.data ?? []).map((message) => <SupportMessageCard key={message.id} senderType={message.sender_type} senderId={message.sender_id} body={message.body} createdAt={message.created_at} businessName={selected.tenant?.name ?? "Entreprise"} agent={(agents.data ?? []).find((item) => item.user_id === message.sender_id)} compact attachmentPath={message.attachment_path} attachmentName={message.attachment_name} attachmentMimeType={message.attachment_mime_type} />)}
              <div ref={bottomRef} />
            </div>
            <div className="border-t bg-background p-3 sm:p-4">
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
    </Tabs>
  );
}
