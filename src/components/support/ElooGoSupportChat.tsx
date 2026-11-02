import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, X, Send, Headset, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { SupportMessageCard, type SupportAgentIdentity } from "@/components/support/SupportMessageCard";
import { SupportImagePicker } from "@/components/support/SupportImagePicker";
import { uploadSupportImage, removeUnattachedSupportImage } from "@/components/support/support-attachments";

type Conversation = { id: string; tenant_id: string; status: "open" | "in_progress" | "waiting" | "resolved"; subject: string; last_message_at: string };
type SupportMessage = { id: string; conversation_id: string; tenant_id: string; sender_id: string; sender_type: "business" | "eloogo"; body: string; created_at: string; attachment_path: string | null; attachment_name: string | null; attachment_mime_type: string | null };

const dbAny = db as any;

export function ElooGoSupportChat() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  const requestedConversationId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("supportConversation") : null;
  const [open, setOpen] = useState(Boolean(requestedConversationId));
  const [lastReadAt, setLastReadAt] = useState<string>(() => { try { return localStorage.getItem("eloogo-support-read:" + tenant.id) ?? "1970-01-01T00:00:00.000Z"; } catch { return "1970-01-01T00:00:00.000Z"; } });
  const [body, setBody] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [category, setCategory] = useState("general");
  const [startNew, setStartNew] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const thread = useQuery({
    queryKey: ["eloogo-support-thread", tenant.id, requestedConversationId],
    enabled: true,
    refetchInterval: 15000,
    queryFn: async () => {
      let query = dbAny.from("eloogo_support_conversations")
        .select("id,tenant_id,status,subject,last_message_at")
        .eq("tenant_id", tenant.id);
      if (requestedConversationId) query = query.eq("id", requestedConversationId);
      const { data, error } = requestedConversationId
        ? await query.maybeSingle()
        : await query.order("last_message_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as Conversation | null;
    },
  });

  const agentProfiles = useQuery({
    queryKey: ["eloogo-support-message-profiles", thread.data?.id],
    enabled: open && Boolean(thread.data?.id),
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("get_eloogo_support_message_profiles", { p_conversation_id: thread.data!.id });
      if (error) throw error;
      return (data ?? []) as SupportAgentIdentity[];
    },
  });

  const messages = useQuery({
    queryKey: ["eloogo-support-messages", tenant.id, thread.data?.id],
    enabled: Boolean(thread.data?.id),
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_messages")
        .select("id,conversation_id,tenant_id,sender_id,sender_type,body,created_at,attachment_path,attachment_name,attachment_mime_type")
        .eq("tenant_id", tenant.id).eq("conversation_id", thread.data!.id)
        .order("created_at", { ascending: true }).limit(200);
      if (error) throw error;
      return (data ?? []) as SupportMessage[];
    },
  });

  useEffect(() => { if (requestedConversationId) setOpen(true); }, [requestedConversationId]);

  useEffect(() => {
    if (!open) return;
    const timestamp = new Date().toISOString();
    setLastReadAt(timestamp);
    try { localStorage.setItem("eloogo-support-read:" + tenant.id, timestamp); } catch { /* Storage may be unavailable. */ }
  }, [open, tenant.id]);

  const unreadSupport = (messages.data ?? []).filter((item) => item.sender_type === "eloogo" && item.created_at > lastReadAt).length;

  useEffect(() => { if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [open, messages.data?.length]);
  useEffect(() => {
    if (!open || !thread.data?.id) return;
    const conversationId = thread.data.id;
    const channel = supabase.channel("eloogo-support-business-" + conversationId)
      .on("postgres_changes", { event: "*", schema: "public", table: "eloogo_support_messages", filter: "conversation_id=eq." + conversationId }, () => {
        void qc.invalidateQueries({ queryKey: ["eloogo-support-messages", tenant.id, conversationId] });
        void qc.invalidateQueries({ queryKey: ["eloogo-support-thread", tenant.id] });
        void qc.invalidateQueries({ queryKey: ["eloogo-support-message-profiles", conversationId] });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "eloogo_support_conversations", filter: "id=eq." + conversationId }, () => {
        void qc.invalidateQueries({ queryKey: ["eloogo-support-thread", tenant.id] });
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [open, thread.data?.id, tenant.id, qc]);

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if ((!text && !imageFile) || sending) return;
    setSending(true);
    let uploadedPath: string | null = null;
    try {
      let conversation = thread.data;
      if (!conversation || conversation.status === "resolved" || startNew) {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) throw new Error("Reconnectez-vous pour écrire à ElooGo.");
        const { data, error } = await dbAny.from("eloogo_support_conversations")
          .insert({ tenant_id: tenant.id, created_by: userData.user.id, subject: "Assistance ElooGo", category })
          .select("id,tenant_id,status,subject,last_message_at").single();
        if (error) throw error;
        conversation = data as Conversation;
      }
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Reconnectez-vous pour écrire à ElooGo.");
      const attachment = imageFile ? await uploadSupportImage(imageFile, tenant.id, conversation.id, userData.user.id) : null;
      uploadedPath = attachment?.attachment_path ?? null;
      const { error } = await dbAny.from("eloogo_support_messages").insert({
        conversation_id: conversation.id,
        tenant_id: tenant.id,
        sender_id: userData.user.id,
        sender_type: "business",
        body: text || (attachment ? "Image jointe" : ""),
        ...(attachment ?? {}),
      });
      if (error) throw error;
      setBody("");
      setImageFile(null);
      setStartNew(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["eloogo-support-thread", tenant.id] }),
        qc.invalidateQueries({ queryKey: ["eloogo-support-messages", tenant.id] }),
      ]);
    } catch (error) {
      if (uploadedPath) await removeUnattachedSupportImage(uploadedPath);
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer le message. Réessayez.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed bottom-20 right-3 z-[60] sm:right-5 md:bottom-5">
      {open && (
        <section aria-label="Discussion avec ElooGo" className="fixed inset-0 z-[70] flex h-[100dvh] w-screen flex-col overflow-hidden bg-background animate-in fade-in slide-in-from-bottom-2 sm:inset-auto sm:bottom-3 sm:right-0 sm:h-[min(82dvh,680px)] sm:w-[min(94vw,420px)] sm:rounded-2xl sm:border sm:shadow-2xl">
          <header className="flex items-center gap-3 bg-sidebar px-4 py-3 text-sidebar-foreground">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sidebar-accent"><Headset className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1"><p className="font-semibold">ElooGo</p><p className="text-xs text-sidebar-foreground/70">Équipe support ElooGo · réponse humaine</p></div>
            <button onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-sidebar-accent" aria-label="Fermer la discussion"><X className="h-4 w-4" /></button>
          </header>
          <div className="min-h-0 flex-1 space-y-0 overflow-y-auto bg-background p-1 sm:p-2">
            {!(messages.data?.length) && <div className="m-2 rounded-xl border bg-muted/30 p-3 text-sm">
              <p className="font-medium">Bienvenue au support ElooGo 👋</p><p className="mt-1 text-muted-foreground">Votre message est transmis directement à notre équipe. Nous vous répondrons ici dès que possible.</p>
            </div>}
            {thread.isLoading && <div className="flex justify-center py-4 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>}
            {thread.isError && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">La discussion ne peut pas être chargée. Réessayez dans un instant.</p>}
            {(!startNew ? (messages.data ?? []) : []).map((message) => (
              <SupportMessageCard key={message.id} viewer="business" senderType={message.sender_type} senderId={message.sender_id} body={message.body} createdAt={message.created_at} businessName={tenant.name || "Entreprise"} agent={(agentProfiles.data ?? []).find((item) => item.user_id === message.sender_id)} compact attachmentPath={message.attachment_path} attachmentName={message.attachment_name} attachmentMimeType={message.attachment_mime_type} />
            ))}
            {messages.isLoading && thread.data && <div className="flex justify-center py-3 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></div>}
            {thread.data?.status === "resolved" && !startNew && <div className="m-2 space-y-3 rounded-xl border bg-muted/30 p-4 text-center"><p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Cette discussion est clôturée.</p><Button type="button" size="sm" onClick={() => setStartNew(true)}>Créer une nouvelle demande</Button></div>}
            {startNew && <div className="m-2 rounded-xl border bg-muted/30 p-3 text-sm"><p className="font-medium">Nouvelle demande</p><p className="mt-1 text-muted-foreground">Votre nouveau message ouvrira une nouvelle conversation avec l’équipe ElooGo.</p></div>}
            <div ref={bottomRef} />
          </div>
          {(thread.data?.status !== "resolved" || startNew || !thread.data) && <form onSubmit={sendMessage} className="border-t bg-background p-3">
            {!thread.data && <label className="mb-2 block text-xs text-muted-foreground">Catégorie de la demande
              <select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"><option value="technical">Problème technique</option><option value="account">Compte</option><option value="subscription">Abonnement</option><option value="billing">Facturation</option><option value="general">Demande générale</option></select>
            </label>}
            <div className="space-y-2">
              <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Écrire à l’équipe ElooGo…" maxLength={4000} rows={2} aria-label="Votre message à ElooGo" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className="min-h-11 max-h-32 min-w-0 w-full resize-y rounded-xl border bg-background px-3 py-2 text-sm leading-relaxed text-foreground" />
              <div className="flex flex-wrap items-end justify-between gap-2">
                <SupportImagePicker file={imageFile} onChange={setImageFile} disabled={sending} />
                <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-xl" disabled={sending || (!body.trim() && !imageFile) || thread.isLoading} aria-label="Envoyer le message">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          </form>}
        </section>
      )}
      <Button onClick={() => setOpen((value) => !value)} className="relative ml-auto flex h-12 gap-2 rounded-full px-5 shadow-xl" aria-expanded={open} aria-label={open ? "Fermer l'assistance ElooGo" : "Contacter ElooGo"}>
        {open ? <X className="h-4 w-4" /> : <MessageCircle className="h-5 w-5" />}<span>{open ? "Fermer" : "Aide ElooGo"}</span>
        {!open && unreadSupport > 0 && <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unreadSupport > 99 ? "99+" : unreadSupport}</span>}
      </Button>
    </div>
  );
}
