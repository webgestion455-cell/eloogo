import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Send, RefreshCw, CheckCircle2, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMessageDate } from "@/lib/message-date";
import { SupportRichComposer } from "@/components/support/SupportRichComposer";
import { SupportMessageCard, type SupportAgentIdentity } from "@/components/support/SupportMessageCard";

type ContactMessage = { id: string; name: string; email: string; company: string | null; topic: string | null; message: string; handled: boolean; created_at: string };
type Reply = { id: string; contact_message_id: string; author_id: string | null; author_name: string | null; author_avatar_url: string | null; body_html: string; body_text: string; delivery_status: string; created_at: string };

export function ElooGoContactInbox({ initialConversationId }: { initialConversationId?: string }) {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: Boolean(selectedId) } }));
  }, [selectedId]);
  useEffect(() => () => window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: false } })), []);
  const messages = useQuery({
    queryKey: ["platform-contact-messages"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await db.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as ContactMessage[];
    },
  });
  useEffect(() => {
    if (initialConversationId && messages.data?.some((message) => message.id === initialConversationId)) setSelectedId(initialConversationId);
  }, [initialConversationId, messages.data]);
  const selected = (messages.data ?? []).find((m) => m.id === selectedId) ?? null;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: Boolean(selected) } }));
    return () => window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: false } }));
  }, [selected?.id]);
  const agents = useQuery({
    queryKey: ["platform-support-agents-contact-replies"],
    staleTime: 60_000,
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await db.rpc("list_platform_support_agents");
      if (error) throw error;
      return (data ?? []) as SupportAgentIdentity[];
    },
  });
  const replies = useQuery({
    queryKey: ["platform-contact-replies", selectedId],
    enabled: Boolean(selectedId),
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await db.from("contact_message_replies").select("*").eq("contact_message_id", selectedId).order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Reply[];
    },
  });
  async function sendReply(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || !body.replace(/<[^>]*>/g, "").trim() || sending) return;
    setSending(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Session expirée. Reconnectez-vous.");
      const response = await fetch("/api/internal/contact-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ contactMessageId: selected.id, bodyHtml: body }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "L’envoi de l’e-mail a échoué.");
      setBody(""); setResetKey((v) => v + 1);
      await Promise.all([qc.invalidateQueries({ queryKey: ["platform-contact-messages"] }), qc.invalidateQueries({ queryKey: ["platform-contact-replies", selected.id] })]);
      toast.success("Réponse envoyée par e-mail.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’envoyer la réponse.");
    } finally { setSending(false); }
  }
  const filtered = (messages.data ?? []).filter((m) => !search || [m.name,m.email,m.company,m.topic,m.message].some((v) => (v ?? "").toLowerCase().includes(search.toLowerCase())));
  return <section className={selected ? "fixed inset-0 z-[100] flex min-h-0 min-w-0 flex-col overflow-hidden rounded-none border-0 bg-background shadow-2xl" : "overflow-hidden border-y bg-background"}>
    {!selected && <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:gap-3 sm:p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-primary/10 p-2 text-primary"><Mail className="h-5 w-5"/></span><div><h2 className="font-semibold">Messages du formulaire de contact</h2></div></div><Button variant="outline" size="sm" onClick={() => void messages.refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Actualiser</Button></header>}
    <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.4fr)]">
      <aside className={selected ? "hidden" : "min-h-0 border-r"}><div className="border-b p-3"><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un contact…"/></div><div className="min-h-0 h-[calc(100dvh-9rem)] overflow-y-auto md:h-[min(70vh,720px)]">{messages.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Chargement des demandes…</p> : messages.error ? <div className="p-4 text-sm text-destructive"><p className="font-semibold">Impossible de charger les messages.</p><p className="mt-1 break-words">{messages.error instanceof Error ? messages.error.message : "Vérifiez les droits d’accès à la table contact_messages."}</p><Button className="mt-3" variant="outline" size="sm" onClick={() => void messages.refetch()}>Réessayer</Button></div> : filtered.map((m) => <button key={m.id} onClick={() => setSelectedId(m.id)} className={"w-full border-b p-3 text-left hover:bg-muted/50 "+(selectedId===m.id?"bg-muted":"")}><div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{m.name}</span>{m.handled&&<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600"/>}</div><p className="truncate text-xs text-muted-foreground">{m.email}</p><p className="mt-1 truncate text-sm">{m.topic || m.message}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatMessageDate(m.created_at)}</p></button>)}{!messages.isLoading && !messages.error && !filtered.length&&<p className="p-6 text-center text-sm text-muted-foreground">Aucun message trouvé.</p>}</div></aside>
      <div className={selected ? "flex min-h-0 min-w-0 flex-col overflow-hidden" : "hidden md:flex md:items-center md:justify-center"}>{selected ? <><div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-background p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:gap-3 sm:p-4"><Button size="icon" variant="ghost" onClick={() => setSelectedId(null)} aria-label="Retour à la liste des contacts"><ArrowLeft className="h-5 w-5"/></Button><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Mail className="h-4 w-4"/></span><div className="min-w-0 flex-1"><h3 className="truncate font-semibold">{selected.name}</h3><p className="truncate text-sm text-muted-foreground">{selected.email}{selected.company ? " · "+selected.company : ""}</p><p className="mt-1 text-xs text-muted-foreground">{selected.topic || "Demande générale"} · {new Date(selected.created_at).toLocaleString("fr-FR")}</p></div><span className="ml-auto shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{selected.handled ? "Traitée" : "À traiter"}</span></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background"><SupportMessageCard senderType="visitor" senderId={selected.id} body={selected.message} createdAt={selected.created_at} businessName={selected.company || "ElooGo"} visitorName={selected.name} viewer="support" />{(replies.data ?? []).map((r) => <div key={r.id}><SupportMessageCard senderType={r.delivery_status === "received" ? "visitor" : "eloogo"} senderId={r.id} body={r.delivery_status === "received" ? r.body_text : (r.body_html.startsWith("[[ELOOGO_HTML_V1]]:") ? r.body_html : "[[ELOOGO_HTML_V1]]:" + r.body_html)} createdAt={r.created_at} businessName={selected.company || "ElooGo"} visitorName={selected.name} viewer="support" agent={r.delivery_status === "received" ? undefined : ((agents.data ?? []).find((item) => item.user_id === r.author_id) || { user_id: r.author_id || r.id, display_name: r.author_name || "Équipe support ElooGo" })} /></div>)}</div>
        <form onSubmit={sendReply} className="max-h-[48dvh] shrink-0 space-y-2 overflow-y-auto overscroll-contain border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:max-h-[46dvh] sm:space-y-3 sm:p-4"><SupportRichComposer onChange={setBody} resetKey={resetKey} disabled={sending}/><div className="flex justify-end"><Button type="submit" disabled={sending || !body.replace(/<[^>]*>/g,"").trim()}>{sending?"Envoi…":<><Send className="mr-2 h-4 w-4"/>Envoyer par e-mail</>}</Button></div></form>
      </> : <div className="p-8 text-center text-sm text-muted-foreground">Sélectionnez un message pour consulter l’échange et répondre.</div>}</div>
    </div>
  </section>;
}
