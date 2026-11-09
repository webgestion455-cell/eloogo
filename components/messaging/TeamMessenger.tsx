import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Edit2, FileAudio, Image as ImageIcon, Loader2, Mic, Square, MessageCircle, Paperclip, Plus, Search, Send, Users, X } from "lucide-react";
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
import { ConversationCallControls } from "@/components/messaging/ConversationCallControls";
import { formatMessageDate } from "@/lib/message-date";

type Member = { user_id: string; display_name: string | null; role: string };
type Conversation = {
  id: string; tenant_id: string; type: "internal_direct" | "internal_group";
  title: string | null; status: "open" | "pending" | "resolved";
  created_by: string; last_message_at: string; created_at: string;
};
type Participant = { conversation_id: string; user_id: string; left_at: string | null };
type Message = {
  id: string; conversation_id: string; tenant_id: string; sender_type: "member" | "visitor";
  sender_id: string | null; body: string; created_at: string; edited_at: string | null; deleted_at: string | null;
};

export function TeamMessenger() {
  const { tenant, can } = useTenant();
  const canSend = can("messages.send");
  const createMediaUpload = useServerFn(createMessageMediaUpload);
  const qc = useQueryClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const value = new URLSearchParams(window.location.search).get("conversation");
    return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
      ? value
      : null;
  });
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const audioRecorder = useAudioRecording(setAttachmentFile, () => toast.error("Impossible d’accéder au microphone. Vérifiez les autorisations de votre navigateur."));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showGroup, setShowGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => { if (alive) setUserId(data.user?.id ?? null); });
    return () => { alive = false; };
  }, []);

  const membersQ = useQuery({
    queryKey: ["messenger-members", tenant.id],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db.from("tenant_members")
        .select("user_id,display_name,role").eq("tenant_id", tenant.id).order("display_name");
      if (error) throw error;
      return (data ?? []) as Member[];
    },
  });

  const conversationsQ = useQuery({
    queryKey: ["messenger-conversations", tenant.id],
    enabled: Boolean(userId),
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await db.from("tenant_conversations")
        .select("id,tenant_id,type,title,status,created_by,last_message_at,created_at")
        .eq("tenant_id", tenant.id).in("type", ["internal_direct", "internal_group"])
        .order("last_message_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as Conversation[];
    },
  });

  const unreadCountsQ = useQuery({
    queryKey: ["messenger-unread-counts", tenant.id, userId],
    enabled: Boolean(userId),
    meta: { liveUpdates: true },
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

  const participantsQ = useQuery({
    queryKey: ["messenger-participants", tenant.id],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db.from("tenant_conversation_participants")
        .select("conversation_id,user_id,left_at").eq("tenant_id", tenant.id).is("left_at", null);
      if (error) throw error;
      return (data ?? []) as Participant[];
    },
  });

  const selected = (conversationsQ.data ?? []).find((conversation) => conversation.id === selectedId) ?? null;
  const messagesQ = useQuery({
    queryKey: ["messenger-messages", tenant.id, selectedId],
    enabled: Boolean(selectedId && userId),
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

  const memberById = useMemo(() => new Map((membersQ.data ?? []).map((member) => [member.user_id, member])), [membersQ.data]);
  const participantsByConversation = useMemo(() => {
    const map = new Map<string, Participant[]>();
    for (const participant of participantsQ.data ?? []) {
      const list = map.get(participant.conversation_id) ?? [];
      list.push(participant);
      map.set(participant.conversation_id, list);
    }
    return map;
  }, [participantsQ.data]);

  const callPeerId = selected
    ? (participantsByConversation.get(selected.id) ?? []).find((participant) => participant.user_id !== userId)?.user_id ?? null
    : null;

  function conversationTitle(conversation: Conversation) {
    if (conversation.type === "internal_group") return conversation.title || "Groupe sans nom";
    const others = (participantsByConversation.get(conversation.id) ?? [])
      .filter((participant) => participant.user_id !== userId)
      .map((participant) => memberById.get(participant.user_id)?.display_name || "Membre");
    return others.join(", ") || "Conversation privée";
  }

  const visibleConversations = (conversationsQ.data ?? []).filter((conversation) =>
    conversationTitle(conversation).toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );

  // Keep the inbox ordering fresh immediately, even when a different conversation receives a message.
  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`tenant-message-inbox-${tenant.id}-${userId}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "tenant_messages",
        filter: `tenant_id=eq.${tenant.id}`,
      }, (payload) => {
        const row = payload.new as { conversation_id?: string; tenant_id?: string };
        if (row.tenant_id !== tenant.id) return;
        void qc.invalidateQueries({ queryKey: ["messenger-conversations", tenant.id] });
        void qc.invalidateQueries({ queryKey: ["messenger-unread-counts", tenant.id, userId] });
        if (row.conversation_id) void qc.invalidateQueries({ queryKey: ["messenger-messages", tenant.id, row.conversation_id] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tenant.id, userId, qc]);

  useEffect(() => {
    if (!selectedId || !userId) return;
    const channel = supabase.channel(`tenant-messages-${tenant.id}-${selectedId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "tenant_messages",
        filter: `conversation_id=eq.${selectedId}`,
      }, () => {
        void qc.invalidateQueries({ queryKey: ["messenger-messages", tenant.id, selectedId] });
        void qc.invalidateQueries({ queryKey: ["messenger-conversations", tenant.id] });
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tenant.id, selectedId, userId, qc]);

  useEffect(() => {
    const messages = messagesQ.data ?? [];
    if (!selectedId || !userId || !messages.length) return;
    const unseen = messages.filter((message) => message.sender_id !== userId && !message.deleted_at).map((message) => message.id);
    if (!unseen.length) return;
    let cancelled = false;
    void (async () => {
      const { data: existing, error: readError } = await db.from("tenant_message_reads")
        .select("message_id").eq("tenant_id", tenant.id).eq("user_id", userId).in("message_id", unseen);
      if (readError || cancelled) return;
      const readSet = new Set((existing ?? []).map((row: { message_id: string }) => row.message_id));
      const rows = unseen.filter((id) => !readSet.has(id)).map((message_id) => ({
        message_id, conversation_id: selectedId, tenant_id: tenant.id, user_id: userId,
      }));
      if (rows.length) {
        await db.from("tenant_message_reads").insert(rows);
        void qc.invalidateQueries({ queryKey: ["messenger-unread-counts", tenant.id, userId] });
      }
    })();
    return () => { cancelled = true; };
  }, [messagesQ.data, selectedId, tenant.id, userId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messagesQ.data?.length, selectedId]);

  async function startConversation(type: "internal_direct" | "internal_group", participantIds: string[], title: string | null) {
    if (!userId) return toast.error("Votre session a expiré. Reconnectez-vous.");
    try {
      const { data, error } = await db.rpc("create_internal_conversation", {
        p_tenant_id: tenant.id, p_type: type, p_title: title, p_participant_ids: participantIds,
      });
      if (error) throw error;
      const id = String(data);
      setSelectedId(id);
      setShowGroup(false);
      setGroupTitle("");
      setGroupMembers([]);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["messenger-conversations", tenant.id] }),
        qc.invalidateQueries({ queryKey: ["messenger-participants", tenant.id] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de créer la conversation.");
    }
  }

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!selected || !userId || (!text && !attachmentFile) || sending) return;
    if (text.length > 4000) return toast.error("Le message ne peut pas dépasser 4 000 caractères.");
    if (attachmentFile && attachmentFile.size > 5 * 1024 * 1024) return toast.error("La pièce jointe ne peut pas dépasser 5 Mo.");
    if (attachmentFile && !["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/ogg", "audio/webm", "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/plain", "text/csv", "application/rtf", "application/zip", "application/json"].includes(attachmentFile.type)) {
      return toast.error("Format non pris en charge. Choisissez une image, un fichier audio ou un document courant.");
    }
    setSending(true);
    try {
      if (editingId) {
        const { error } = await db.from("tenant_messages")
          .update({ body: text, edited_at: new Date().toISOString() })
          .eq("id", editingId).eq("conversation_id", selected.id).eq("tenant_id", tenant.id);
        if (error) throw error;
        setEditingId(null);
      } else {
        let messageBody = text;
        if (attachmentFile) {
          const upload = await createMediaUpload({ data: {
            tenantId: tenant.id, conversationId: selected.id, mimeType: attachmentFile.type as
              "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif" | "audio/mpeg" | "audio/mp4" | "audio/aac" | "audio/wav" | "audio/ogg" | "audio/webm" | "application/pdf" | "application/msword" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document" | "application/vnd.ms-excel" | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" | "application/vnd.ms-powerpoint" | "application/vnd.openxmlformats-officedocument.presentationml.presentation" | "text/plain" | "text/csv" | "application/rtf" | "application/zip" | "application/json",
            fileName: attachmentFile.name, size: attachmentFile.size,
          } });
          const { error: uploadError } = await supabase.storage.from("media").uploadToSignedUrl(
            upload.path, upload.token, attachmentFile, { contentType: attachmentFile.type, upsert: false },
          );
          if (uploadError) throw new Error("Échec de l'envoi de la pièce jointe. Réessayez.");
          const attachment = encodeURIComponent(JSON.stringify({ path: upload.path, mimeType: attachmentFile.type, fileName: attachmentFile.name }));
          messageBody = `ELGOMEDIA1:${attachment}${text ? `\n\n${text}` : ""}`;
        }
        const { error } = await db.from("tenant_messages").insert({
          conversation_id: selected.id, tenant_id: tenant.id, sender_type: "member", sender_id: userId, body: messageBody,
        });
        if (error) throw error;
      }
      setDraft("");
      setAttachmentFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["messenger-messages", tenant.id, selected.id] }),
        qc.invalidateQueries({ queryKey: ["messenger-conversations", tenant.id] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer le message.");
    } finally {
      setSending(false);
    }
  }

  async function removeMessage(message: Message) {
    if (!selected || message.sender_id !== userId) return;
    try {
      const { error } = await db.from("tenant_messages")
        .update({ body: "Message supprimé", deleted_at: new Date().toISOString(), edited_at: new Date().toISOString() })
        .eq("id", message.id).eq("conversation_id", selected.id).eq("tenant_id", tenant.id);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["messenger-messages", tenant.id, selected.id] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de supprimer ce message.");
    }
  }

  if (!can("messages.view")) return <Forbidden />;

  return (
    <div className={selectedId ? "contents" : "space-y-5"}>
      {!selectedId && <PageHeader title="Messagerie" desc="Échangez en privé avec les membres autorisés de votre entreprise." />}
      <section className={selectedId ? "fixed inset-0 z-[100] flex h-[100dvh] min-h-0 w-screen max-h-none flex-col overflow-hidden rounded-none border-0 bg-background shadow-none" : "h-[calc(100dvh-11rem)] min-h-[480px] max-h-[900px] overflow-hidden rounded-2xl border bg-background shadow-sm"}>
        <div className="grid h-full min-h-0 flex-1 grid-rows-1 grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)]">
          <aside className={`min-h-0 min-w-0 flex-col border-r ${selectedId ? "hidden" : "flex"}`}>
            <div className="space-y-3 border-b p-4">
              <div className="flex items-center justify-between gap-2">
                <div><h2 className="font-semibold">Conversations</h2><p className="text-xs text-muted-foreground">Privées et groupes</p></div>
                <Button size="icon" variant="outline" disabled={!canSend} onClick={() => setShowGroup((value) => !value)} aria-label="Créer un groupe"><Users className="h-4 w-4" /></Button>
              </div>
              <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une conversation" /></div>
              {canSend && showGroup && <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
                <Input value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} placeholder="Nom du groupe" maxLength={160} />
                <p className="text-xs font-medium text-muted-foreground">Ajouter au groupe</p>
                <div className="max-h-36 space-y-2 overflow-y-auto">
                  {(membersQ.data ?? []).filter((member) => member.user_id !== userId).map((member) => (
                    <label key={member.user_id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={groupMembers.includes(member.user_id)} onChange={(event) => setGroupMembers((ids) => event.target.checked ? [...ids, member.user_id] : ids.filter((id) => id !== member.user_id))} />
                      <span className="truncate">{member.display_name || member.role}</span>
                    </label>
                  ))}
                </div>
                <Button className="w-full" size="sm" disabled={!groupTitle.trim() || groupMembers.length < 2} onClick={() => void startConversation("internal_group", groupMembers, groupTitle.trim())}>Créer le groupe</Button>
              </div>}
              <div className="flex flex-wrap gap-1.5">
                {(membersQ.data ?? []).filter((member) => member.user_id !== userId).slice(0, 8).map((member) => (
                  <Button key={member.user_id} size="sm" variant="outline" disabled={!canSend} className="max-w-full" onClick={() => void startConversation("internal_direct", [member.user_id], null)}>
                    <Plus className="mr-1 h-3 w-3" />{member.display_name || member.role}
                  </Button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {conversationsQ.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>}
              {visibleConversations.map((conversation) => (
                <button key={conversation.id} onClick={() => { setSelectedId(conversation.id); setEditingId(null); setDraft(""); }}
                  className={`block w-full border-b px-4 py-3 text-left transition hover:bg-muted/60 ${selectedId === conversation.id ? "bg-muted" : ""}`}>
                  <div className="flex items-center gap-2"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{conversationTitle(conversation)}</p><p className="text-[11px] text-muted-foreground">{conversation.type === "internal_group" ? "Groupe" : "Conversation privée"} · {formatMessageDate(conversation.last_message_at)}</p></div>
                    {(unreadCountByConversation.get(conversation.id) ?? 0) > 0 && <span aria-label={`${unreadCountByConversation.get(conversation.id)} messages non lus`} className="grid min-h-5 min-w-5 shrink-0 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{(unreadCountByConversation.get(conversation.id) ?? 0) > 99 ? "99+" : unreadCountByConversation.get(conversation.id)}</span>}
                  </div>
                </button>
              ))}
              {!conversationsQ.isLoading && !visibleConversations.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune conversation. Choisissez un membre pour démarrer.</p>}
            </div>
          </aside>
          <main className={`min-h-0 min-w-0 flex-col ${selectedId ? "flex" : "hidden md:flex"}`}>
            {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <MessageCircle className="h-10 w-10 opacity-50" /><h3 className="mt-3 font-semibold text-foreground">Votre messagerie d'équipe</h3><p className="mt-1 max-w-sm text-sm">Sélectionnez une conversation ou démarrez un échange privé avec un membre.</p>
            </div> : <>
              <header className="flex shrink-0 items-center gap-3 border-b p-3 sm:p-4">
                <Button size="icon" variant="ghost" onClick={() => { setSelectedId(null); setEditingId(null); setDraft(""); }} aria-label="Retour aux conversations"><ArrowLeft className="h-5 w-5" /></Button>
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{conversationTitle(selected)}</h2><p className="text-xs text-muted-foreground">{selected.type === "internal_group" ? "Messagerie de groupe" : "Conversation privée"}</p></div>
              </header>
              <ConversationCallControls key={selected.id} tenantId={tenant.id} conversationId={selected.id}
                userId={userId!} peerUserId={callPeerId} conversationType={selected.type} />
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-muted/20 p-3 sm:p-4">
                {messagesQ.isLoading && <div className="flex justify-center p-4"><Loader2 className="h-5 w-5 animate-spin" /></div>}
                {messagesQ.isError && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Les messages ne peuvent pas être chargés. Réessayez.</div>}
                {(messagesQ.data ?? []).map((message) => {
                  const mine = message.sender_id === userId;
                  const deleted = Boolean(message.deleted_at);
                  const sender = message.sender_id ? memberById.get(message.sender_id) : null;
                  return <MessageBubble
                    key={message.id}
                    body={message.body}
                    mine={mine}
                    createdAt={message.created_at}
                    editedAt={message.edited_at}
                    deletedAt={message.deleted_at}
                    tenantId={tenant.id}
                    conversationId={selected.id}
                    authorName={sender?.display_name || (mine ? "Vous" : "Membre de l’équipe")}
                    authorSubtitle={sender?.role || (mine ? "Votre compte" : undefined)}
                    actions={mine && !deleted && Date.now() - new Date(message.created_at).getTime() < 15 * 60 * 1000 ? <>
                      <button title="Modifier" aria-label="Modifier le message" onClick={() => { setEditingId(message.id); setDraft(message.body); }}><Edit2 className="h-3 w-3" /></button>
                      <button title="Supprimer" aria-label="Supprimer le message" onClick={() => void removeMessage(message)}><X className="h-3 w-3" /></button>
                    </> : null}
                  />;
                })}
                <div ref={bottomRef} />
              </div>
              <form onSubmit={(event) => void sendMessage(event)} className="relative z-10 shrink-0 border-t bg-background p-2 pb-[calc(.5rem+env(safe-area-inset-bottom))] sm:p-3 sm:pb-3">
                {editingId && <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground"><span>Modification du message</span><button type="button" onClick={() => { setEditingId(null); setDraft(""); }}><X className="h-3.5 w-3.5" /></button></div>}
                <input ref={fileInputRef} type="file" className="hidden"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif,audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,audio/webm,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv,application/rtf,application/zip,application/json"
                  disabled={!canSend || Boolean(editingId) || sending}
                  onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)} />
                {attachmentFile && <div className="mb-2 flex items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-xs">
                  {attachmentFile.type.startsWith("audio/") ? <FileAudio className="h-4 w-4 shrink-0" /> : <ImageIcon className="h-4 w-4 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate">{attachmentFile.name}</span>
                  <span className="shrink-0 text-muted-foreground">{(attachmentFile.size / 1024 / 1024).toFixed(1)} Mo</span>
                  <button type="button" onClick={() => { setAttachmentFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} aria-label="Retirer la pièce jointe"><X className="h-4 w-4" /></button>
                </div>}
                <div className="flex items-end gap-2">
                  <Button type="button" variant="outline" size="icon" disabled={!canSend || Boolean(editingId) || sending || audioRecorder.isRecording}
                    onClick={() => fileInputRef.current?.click()} aria-label="Joindre une image ou un audio"><Paperclip className="h-4 w-4" /></Button>
                  <Button type="button" variant={audioRecorder.isRecording ? "destructive" : "outline"} size="icon" disabled={!canSend || Boolean(editingId) || sending}
                    onClick={() => audioRecorder.isRecording ? audioRecorder.stopRecording() : void audioRecorder.startRecording()}
                    aria-label={audioRecorder.isRecording ? "Terminer l’enregistrement audio" : "Enregistrer un audio"}>{audioRecorder.isRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</Button>
                  <textarea value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!canSend} maxLength={4000} rows={2} placeholder={canSend ? "Écrire un message… (Entrée pour un nouveau paragraphe)" : "Messagerie en lecture seule"} style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className="min-h-11 max-h-32 min-w-0 flex-1 resize-y rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                  <Button type="submit" size="icon" disabled={!canSend || (!draft.trim() && !attachmentFile) || sending} aria-label={editingId ? "Enregistrer la modification" : "Envoyer le message"}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? <Check className="h-4 w-4" /> : <Send className="h-4 w-4" />}</Button>
                </div>
                {audioRecorder.isRecording && <p className="mt-1 text-xs font-medium text-destructive">Enregistrement audio en cours… Appuyez sur le carré pour terminer.</p>}<p className="mt-1 text-right text-[10px] text-muted-foreground">{draft.length}/4000 · Images et audios jusqu’à 5 Mo</p>
              </form>
            </>}
          </main>
        </div>
      </section>
    </div>
  );
}
