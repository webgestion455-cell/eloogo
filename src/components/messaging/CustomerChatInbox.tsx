import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, FileAudio, Image as ImageIcon, Loader2, Mic, Square, MessageCircle, Paperclip, Send, UserRound, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { MessageBubble } from "@/components/messaging/MessageBubble";
import { Input } from "@/components/ui/input";
import { createMessageMediaUpload } from "@/lib/message-media.functions";
import { useAudioRecording } from "@/hooks/useAudioRecording";
import { formatMessageDate } from "@/lib/message-date";

type Thread = { id: string; tenant_id: string; title: string | null; status: "open" | "pending" | "resolved"; visitor_id: string; assigned_to: string | null; last_message_at: string; created_at: string };
type Visitor = { id: string; tenant_id: string; display_name: string | null; contact_email: string | null; last_seen_at: string };
type Member = { user_id: string; display_name: string | null; role: string };
type Message = { id: string; conversation_id: string; tenant_id: string; sender_type: "member" | "visitor"; sender_id: string | null; body: string; created_at: string; edited_at: string | null; deleted_at: string | null };

export function CustomerChatInbox() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const createMediaUpload = useServerFn(createMessageMediaUpload);
  const [userId, setUserId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const value = new URLSearchParams(window.location.search).get("conversation");
    return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
      ? value
      : null;
  });
  const [search, setSearch] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const audioRecorder = useAudioRecording(setAttachmentFile, () => toast.error("Impossible d’accéder au microphone. Vérifiez les autorisations de votre navigateur."));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { let active = true; void supabase.auth.getUser().then(({ data }) => { if (active) setUserId(data.user?.id ?? null); }); return () => { active = false; }; }, []);

  const threadsQ = useQuery({
    queryKey: ["customer-chat-threads", tenant.id],
    enabled: can("messages.manage"),
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await db.from("tenant_conversations")
        .select("id,tenant_id,title,status,visitor_id,assigned_to,last_message_at,created_at")
        .eq("tenant_id", tenant.id).eq("type", "customer_chat")
        .order("last_message_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as Thread[];
    },
  });

  const unreadCountsQ = useQuery({
    queryKey: ["customer-chat-unread-counts", tenant.id, userId],
    enabled: Boolean(userId && can("messages.manage")),
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await (db as any).rpc("get_tenant_unread_message_counts", { p_tenant_id: tenant.id });
      if (error) throw error;
      return (data ?? []) as { conversation_id: string; unread_count: number }[];
    },
  });
  const unreadCountByConversation = useMemo(
    () => new Map((unreadCountsQ.data ?? []).map((row) => [row.conversation_id, Number(row.unread_count)])),
    [unreadCountsQ.data],
  );

  const membersQ = useQuery({
    queryKey: ["customer-chat-message-members", tenant.id],
    enabled: can("messages.manage"),
    queryFn: async () => {
      const { data, error } = await db.from("tenant_members")
        .select("user_id,display_name,role").eq("tenant_id", tenant.id).order("display_name");
      if (error) throw error;
      return (data ?? []) as Member[];
    },
  });

  const memberById = useMemo(() => new Map((membersQ.data ?? []).map((member) => [member.user_id, member])), [membersQ.data]);

  const visitorsQ = useQuery({
    queryKey: ["customer-chat-visitors", tenant.id],
    enabled: can("messages.manage"),
    queryFn: async () => {
      const { data, error } = await db.from("tenant_chat_visitors")
        .select("id,tenant_id,display_name,contact_email,last_seen_at").eq("tenant_id", tenant.id)
        .order("last_seen_at", { ascending: false }).limit(500);
      if (error) throw error;
      return (data ?? []) as Visitor[];
    },
  });

  const visitorById = useMemo(() => new Map((visitorsQ.data ?? []).map((visitor) => [visitor.id, visitor])), [visitorsQ.data]);
  const filteredThreads = (threadsQ.data ?? []).filter((thread) => {
    const visitor = visitorById.get(thread.visitor_id);
    const label = `${visitor?.display_name ?? thread.title ?? ""} ${visitor?.contact_email ?? ""}`.toLocaleLowerCase();
    return label.includes(search.toLocaleLowerCase());
  });
  const selected = (threadsQ.data ?? []).find((thread) => thread.id === selectedId) ?? null;
  const visitor = selected ? visitorById.get(selected.visitor_id) : null;

  const messagesQ = useQuery({
    queryKey: ["customer-chat-messages", tenant.id, selectedId],
    enabled: Boolean(selectedId && can("messages.manage")),
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await db.from("tenant_messages")
        .select("id,conversation_id,tenant_id,sender_type,sender_id,body,created_at,edited_at,deleted_at")
        .eq("tenant_id", tenant.id).eq("conversation_id", selectedId!)
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return ((data ?? []) as Message[]).reverse();
    },
  });

  // Update the customer inbox immediately when any conversation in this tenant changes.
  useEffect(() => {
    if (!can("messages.manage")) return;
    const channel = supabase.channel(`customer-chat-inbox-${tenant.id}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "tenant_messages",
        filter: `tenant_id=eq.${tenant.id}`,
      }, (payload) => {
        const row = payload.new as { conversation_id?: string; tenant_id?: string };
        if (row.tenant_id !== tenant.id) return;
        void qc.invalidateQueries({ queryKey: ["customer-chat-threads", tenant.id] });
        void qc.invalidateQueries({ queryKey: ["customer-chat-unread-counts", tenant.id, userId] });
        if (row.conversation_id) void qc.invalidateQueries({ queryKey: ["customer-chat-messages", tenant.id, row.conversation_id] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tenant.id, can, qc, userId]);

  useEffect(() => {
    if (!selectedId || !can("messages.manage")) return;
    const channel = supabase.channel(`customer-chat-${tenant.id}-${selectedId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tenant_messages", filter: `conversation_id=eq.${selectedId}` }, () => {
        void qc.invalidateQueries({ queryKey: ["customer-chat-messages", tenant.id, selectedId] });
        void qc.invalidateQueries({ queryKey: ["customer-chat-threads", tenant.id] });
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tenant.id, selectedId, qc, can]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: Boolean(selectedId) } }));
    return () => window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: false } }));
  }, [selectedId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messagesQ.data?.length, selectedId]);

  useEffect(() => {
    if (!selected || !userId || !messagesQ.data?.length) return;
    let cancelled = false;
    void (async () => {
      const unread = messagesQ.data!.filter((message) => message.sender_type === "visitor").map((message) => message.id);
      if (!unread.length) return;
      const { data: existing, error } = await db.from("tenant_message_reads").select("message_id")
        .eq("tenant_id", tenant.id).eq("user_id", userId).in("message_id", unread);
      if (error || cancelled) return;
      const seen = new Set((existing ?? []).map((row: { message_id: string }) => row.message_id));
      const rows = unread.filter((id) => !seen.has(id)).map((message_id) => ({ message_id, conversation_id: selected.id, tenant_id: tenant.id, user_id: userId }));
      if (rows.length) {
        await db.from("tenant_message_reads").insert(rows);
        void qc.invalidateQueries({ queryKey: ["customer-chat-unread-counts", tenant.id, userId] });
      }
    })();
    return () => { cancelled = true; };
  }, [selected?.id, messagesQ.data, tenant.id, userId, qc]);

  async function sendReply(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!selected || !userId || (!text && !attachmentFile) || sending) return;
    if (text.length > 2000) return toast.error("Le message ne peut pas dépasser 2 000 caractères.");
    if (attachmentFile && attachmentFile.size > 5 * 1024 * 1024) return toast.error("La pièce jointe ne peut pas dépasser 5 Mo.");
    if (attachmentFile && !["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/ogg", "audio/webm", "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/plain", "text/csv"].includes(attachmentFile.type)) {
      return toast.error("Format non pris en charge. Choisissez une image, un audio ou un document (PDF, Word, Excel, PowerPoint, TXT ou CSV).");
    }
    setSending(true);
    try {
      let messageBody = text;
      let uploadedPath: string | null = null;
      if (attachmentFile) {
        const upload = await createMediaUpload({ data: {
          tenantId: tenant.id, conversationId: selected.id, mimeType: attachmentFile.type as
            "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif" | "audio/mpeg" | "audio/mp4" | "audio/aac" | "audio/wav" | "audio/ogg" | "audio/webm" | "application/pdf" | "application/msword" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document" | "application/vnd.ms-excel" | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" | "application/vnd.ms-powerpoint" | "application/vnd.openxmlformats-officedocument.presentationml.presentation" | "text/plain" | "text/csv",
          fileName: attachmentFile.name, size: attachmentFile.size,
        } });
        uploadedPath = upload.path;
        const { error: uploadError } = await supabase.storage.from("media").uploadToSignedUrl(
          upload.path, upload.token, attachmentFile, { contentType: attachmentFile.type, upsert: false },
        );
        if (uploadError) throw new Error("Échec de l'envoi de la pièce jointe. Réessayez.");
        const attachment = encodeURIComponent(JSON.stringify({ path: upload.path, mimeType: attachmentFile.type, fileName: attachmentFile.name }));
        messageBody = `ELGOMEDIA1:${attachment}${text ? `\n\n${text}` : ""}`;
      }
      const { data: inserted, error } = await db.from("tenant_messages").insert({
        conversation_id: selected.id, tenant_id: tenant.id, sender_type: "member", sender_id: userId, body: messageBody,
      }).select("id,deleted_at").maybeSingle();
      if (error) throw error;
      if (!inserted || inserted.deleted_at) {
        if (uploadedPath) await supabase.storage.from("media").remove([uploadedPath]).catch(() => ({ error: null }));
        setBody(text);
        setAttachmentFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        toast.error("Message bloqué par la protection anti-phishing. Son contenu n’a pas été transmis au visiteur. Corrigez-le ou demandez un réexamen.");
      } else {
        setBody("");
        setAttachmentFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["customer-chat-messages", tenant.id, selected.id] }),
        qc.invalidateQueries({ queryKey: ["customer-chat-threads", tenant.id] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer la réponse.");
    } finally { setSending(false); }
  }

  async function updateThread(patch: Partial<Pick<Thread, "status" | "assigned_to">>) {
    if (!selected) return;
    const { error } = await db.from("tenant_conversations").update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", selected.id).eq("tenant_id", tenant.id);
    if (error) return toast.error("Impossible de modifier cette conversation.");
    await qc.invalidateQueries({ queryKey: ["customer-chat-threads", tenant.id] });
    toast.success("Conversation mise à jour.");
  }

  if (!can("messages.manage")) return <Forbidden />;

  return <div className={selectedId ? "contents" : "space-y-5"}>
    {!selectedId && <PageHeader title="Chat avec les clients" desc="Répondez aux visiteurs de votre site public, attribuez les conversations et suivez leur résolution." />}
    <section className={selectedId ? "fixed inset-0 z-[100] flex h-[100dvh] min-h-0 w-screen max-h-none flex-col overflow-hidden rounded-none border-0 bg-background shadow-none" : "h-[calc(100dvh-11rem)] min-h-[480px] max-h-[900px] overflow-hidden rounded-2xl border bg-background shadow-sm"}>
      <div className="grid h-full min-h-0 flex-1 grid-rows-1 grid-cols-1 md:grid-cols-[320px_minmax(0,1fr)]">
        <aside className={`min-h-0 min-w-0 flex-col border-r ${selectedId ? "hidden" : "flex"}`}>
          <div className="space-y-3 border-b p-4"><div><h2 className="font-semibold">Conversations clients</h2><p className="text-xs text-muted-foreground">{filteredThreads.length} demande(s)</p></div>
            <div className="relative"><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un visiteur ou un e-mail" /></div></div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {threadsQ.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>}
            {filteredThreads.map((thread) => {
              const item = visitorById.get(thread.visitor_id);
              const unreadCount = unreadCountByConversation.get(thread.id) ?? 0;
              return <button key={thread.id} onClick={() => setSelectedId(thread.id)} className={`block w-full border-b p-3 text-left transition hover:bg-muted/60 ${selectedId === thread.id ? "bg-muted" : ""}`}>
                <div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><UserRound className="h-4 w-4" /></span><span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{item?.display_name || thread.title || "Visiteur"}</span><span className="flex shrink-0 items-center gap-1.5">{unreadCount > 0 && <span aria-label={`${unreadCount} messages non lus`} className="grid min-h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unreadCount > 99 ? "99+" : unreadCount}</span>}<span className={`rounded-full px-2 py-0.5 text-[10px] ${thread.status === "open" ? "bg-emerald-500/10 text-emerald-700" : thread.status === "pending" ? "bg-amber-500/10 text-amber-700" : "bg-muted text-muted-foreground"}`}>{thread.status === "open" ? "Ouverte" : thread.status === "pending" ? "En attente" : "Résolue"}</span></span></span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">{item?.contact_email || "Visiteur du site"}</span><span className="mt-1 block text-[10px] text-muted-foreground">{formatMessageDate(thread.last_message_at)}</span>
                </span></div>
              </button>;
            })}
            {!threadsQ.isLoading && !filteredThreads.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune conversation client. Activez le widget dans Paramètres.</p>}
          </div>
        </aside>
        <main className={`min-h-0 min-w-0 flex-col ${selectedId ? "flex" : "hidden md:flex"}`}>
          {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><MessageCircle className="h-10 w-10 opacity-50" /><h3 className="mt-3 font-semibold text-foreground">Chat client ElooGo</h3><p className="mt-1 max-w-sm text-sm">Sélectionnez une conversation pour répondre au visiteur.</p></div> : <>
            <header className="flex shrink-0 flex-wrap items-center gap-2 border-b p-3 sm:gap-3 sm:p-4"><Button size="icon" variant="ghost" onClick={() => setSelectedId(null)} aria-label="Retour aux conversations"><ArrowLeft className="h-5 w-5" /></Button><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></div><div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{visitor?.display_name || selected.title || "Visiteur du site"}</h2><p className="truncate text-xs text-muted-foreground">{visitor?.contact_email || "Aucune adresse e-mail fournie"}</p></div>
              <Button size="sm" variant="outline" onClick={() => void updateThread({ assigned_to: userId })} disabled={!userId}><UserCheck className="mr-1 h-4 w-4" />M'attribuer</Button>
              <Button size="sm" variant="outline" onClick={() => void updateThread({ status: selected.status === "resolved" ? "open" : "resolved" })}><CheckCircle2 className="mr-1 h-4 w-4" />{selected.status === "resolved" ? "Réouvrir" : "Résoudre"}</Button>
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-muted/20 p-3 sm:p-4">
              {messagesQ.isLoading && <div className="flex justify-center p-4"><Loader2 className="h-5 w-5 animate-spin" /></div>}
              {(messagesQ.data ?? []).map((message) => {
                const mine = message.sender_type === "member";
                return <MessageBubble key={message.id} body={message.body} mine={mine} createdAt={message.created_at}
                  editedAt={message.edited_at} deletedAt={message.deleted_at} tenantId={tenant.id} conversationId={selected.id}
                  authorName={mine
                    ? (message.sender_id ? memberById.get(message.sender_id)?.display_name || tenant.name : tenant.name)
                    : (visitor?.display_name || selected.title || "Client")}
                  authorSubtitle={mine
                    ? (message.sender_id ? memberById.get(message.sender_id)?.role || "Équipe de l’entreprise" : tenant.name)
                    : (visitor?.contact_email || "Client du site public")} />;
              })}
              <div ref={bottomRef} />
            </div>
            <form onSubmit={(event) => void sendReply(event)} className="relative z-10 shrink-0 border-t bg-background p-2 pb-[calc(.5rem+env(safe-area-inset-bottom))] sm:p-3 sm:pb-3">
              <input ref={fileInputRef} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,audio/webm" disabled={sending || selected.status === "resolved"} onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)} />
              {attachmentFile && <div className="mb-2 flex items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-xs">{attachmentFile.type.startsWith("audio/") ? <FileAudio className="h-4 w-4 shrink-0" /> : <ImageIcon className="h-4 w-4 shrink-0" />}<span className="min-w-0 flex-1 truncate">{attachmentFile.name}</span><button type="button" onClick={() => { setAttachmentFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} aria-label="Retirer la pièce jointe"><X className="h-4 w-4" /></button></div>}
              <div className="grid grid-cols-[2.75rem_2.75rem_minmax(0,1fr)_2.75rem] items-end gap-2"><Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" disabled={sending || selected.status === "resolved" || audioRecorder.isRecording} onClick={() => fileInputRef.current?.click()} aria-label="Joindre une image, un audio ou un document"><Paperclip className="h-4 w-4" /></Button><Button type="button" variant={audioRecorder.isRecording ? "destructive" : "outline"} size="icon" className="h-11 w-11 shrink-0" disabled={sending || selected.status === "resolved"} onClick={() => audioRecorder.isRecording ? audioRecorder.stopRecording() : void audioRecorder.startRecording()} aria-label={audioRecorder.isRecording ? "Terminer l’enregistrement audio" : "Enregistrer un audio"}>{audioRecorder.isRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</Button><textarea value={body} onChange={(event) => setBody(event.target.value)} rows={2} maxLength={2000} placeholder="Répondre au client…" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className="min-h-11 max-h-32 w-full min-w-0 resize-y rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" /><Button type="submit" size="icon" className="h-11 w-11 shrink-0" disabled={(!body.trim() && !attachmentFile) || sending || selected.status === "resolved"} aria-label="Envoyer la réponse">{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button></div>
              {audioRecorder.isRecording && <p className="mt-1 text-xs font-medium text-destructive">Enregistrement audio en cours… Appuyez sur le carré pour terminer.</p>}<p className="mt-1 text-right text-[10px] text-muted-foreground">Images, audios et documents jusqu’à 5 Mo</p>
            </form>
          </>}
        </main>
      </div>
    </section>
  </div>;
}
