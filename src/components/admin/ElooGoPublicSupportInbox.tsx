import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, MessageCircle, RotateCcw, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SupportMessageCard, type SupportAgentIdentity } from "@/components/support/SupportMessageCard";
import { SupportRichComposer } from "@/components/support/SupportRichComposer";
import { Input } from "@/components/ui/input";
import { formatMessageDate } from "@/lib/message-date";

type PublicThread = { id: string; visitor_name: string; visitor_email: string | null; subject: string; status: "open" | "in_progress" | "resolved"; last_message_at: string; last_message_preview: string | null; created_at: string; assigned_to: string | null; assigned_department: string | null; handoff_requested_at: string | null };
type PublicMessage = { id: string; conversation_id: string; sender_type: "visitor" | "eloogo"; sender_id: string | null; body: string; created_at: string };
const dbAny = db as any;

export function ElooGoPublicSupportInbox({ fullScreen = false, initialConversationId }: { fullScreen?: boolean; initialConversationId?: string }) {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [composerResetKey, setComposerResetKey] = useState(0);
  const [department, setDepartment] = useState("support");
  const [assignee, setAssignee] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setCurrentUserId(data.user?.id ?? null)); }, []);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: Boolean(selectedId) } }));
  }, [selectedId]);
  useEffect(() => () => window.dispatchEvent(new CustomEvent("eloogo:conversation-state", { detail: { open: false } })), []);
  const threads = useQuery({
    queryKey: ["admin-eloogo-public-support-threads"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_public_support_conversations")
        .select("id,visitor_name,visitor_email,subject,status,last_message_at,last_message_preview,created_at,assigned_to,assigned_department,handoff_requested_at")
        .order("last_message_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as PublicThread[];
    },
  });
  useEffect(() => {
    if (initialConversationId && threads.data?.some((thread) => thread.id === initialConversationId)) setSelectedId(initialConversationId);
  }, [initialConversationId, threads.data]);
  const selected = (threads.data ?? []).find((item) => item.id === selectedId) ?? null;
  useEffect(() => { if (selected) { setDepartment(selected.assigned_department ?? "support"); setAssignee(""); } }, [selected?.id, selected?.assigned_department]);
  const agents = useQuery({
    queryKey: ["platform-support-agents-public-visitor"],
    staleTime: 60_000,
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await db.rpc("list_platform_support_agents");
      if (error) throw error;
      return (data ?? []) as SupportAgentIdentity[];
    },
  });
  const messages = useQuery({
    queryKey: ["admin-eloogo-public-support-messages", selectedId],
    enabled: Boolean(selectedId),
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_public_support_messages")
        .select("id,conversation_id,sender_type,sender_id,body,created_at")
        .eq("conversation_id", selectedId).order("created_at", { ascending: true }).limit(300);
      if (error) throw error;
      return (data ?? []) as PublicMessage[];
    },
  });
  useEffect(() => {
    if (!selectedId) return;
    const channel = supabase.channel("eloogo-public-support-admin-" + selectedId)
      .on("postgres_changes", { event: "*", schema: "public", table: "eloogo_public_support_messages", filter: "conversation_id=eq." + selectedId }, () => {
        void qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-messages", selectedId] });
        void qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-threads"] });
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [selectedId, qc]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.data?.length, selectedId]);

  async function claimConversation() {
    if (!selected || assigning || selected.assigned_to) return;
    setAssigning(true);
    try {
      const { data, error } = await db.rpc("claim_eloogo_public_support_conversation", {
        p_conversation_id: selected.id, p_department: department,
      });
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      if (!result?.claimed) toast.info("Cette conversation vient d’être prise en charge par un autre conseiller.");
      else toast.success("Vous êtes maintenant responsable de cette conversation.");
      await qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-threads"] });
      await qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-messages", selected.id] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de prendre cette conversation en charge.");
    } finally { setAssigning(false); }
  }

  async function assignConversation() {
    if (!selected || assigning || !selected.assigned_to) return;
    setAssigning(true);
    try {
      const { data, error } = await db.rpc("assign_eloogo_public_support_conversation", {
        p_conversation_id: selected.id, p_assignee: assignee || null, p_department: department,
      });
      if (error) throw error;
      if (data !== true) throw new Error("La conversation n’est plus disponible.");
      toast.success(assignee ? "La conversation a été réattribuée." : "Le département a été mis à jour.");
      await qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-threads"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de modifier l’affectation.");
    } finally { setAssigning(false); }
  }

  async function reply(event: React.FormEvent) {
    event.preventDefault();
    const html = body.trim();
    const plainText = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
    if (!selected || !plainText || sending || selected.status === "resolved") return;
    if (!selected.assigned_to || selected.assigned_to !== currentUserId) return toast.error("Seul le conseiller responsable peut répondre. Prenez en charge la conversation ou attendez sa réattribution.");
    const content = "[[ELOOGO_HTML_V1]]:" + html;
    if (content.length > 20000) {
      toast.error("Le message est trop long. Raccourcissez-le avant l’envoi.");
      return;
    }
    setSending(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Session expirée. Reconnectez-vous.");
      if (selected.assigned_to !== userData.user.id) throw new Error("Cette conversation est prise en charge par un autre conseiller.");
      const { error } = await dbAny.from("eloogo_public_support_messages").insert({
        conversation_id: selected.id, sender_type: "eloogo", sender_id: userData.user.id, body: content,
      });
      if (error) throw error;
      const now = new Date().toISOString();
      const { error: updateError } = await dbAny.from("eloogo_public_support_conversations").update({
        status: "in_progress", last_message_at: now, last_message_preview: plainText.slice(0, 180), updated_at: now,
      }).eq("id", selected.id);
      if (updateError) throw updateError;
      setBody("");
      setComposerResetKey((key) => key + 1);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-messages", selected.id] }),
        qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-threads"] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’envoyer la réponse.");
    } finally { setSending(false); }
  }
  async function setStatus(status: PublicThread["status"]) {
    if (!selected) return;
    const { data, error } = await dbAny.from("eloogo_public_support_conversations")
      .update({ status, updated_at: new Date().toISOString() }).eq("id", selected.id).select("id,status").maybeSingle();
    if (error) return toast.error("Impossible de modifier le statut : " + error.message);
    if (!data) return toast.error("La demande n’a pas été modifiée. Vérifiez vos droits puis actualisez la page.");
    toast.success(status === "resolved" ? "Demande clôturée." : "Demande rouverte.");
    await qc.invalidateQueries({ queryKey: ["admin-eloogo-public-support-threads"] });
    if (status === "resolved") {
      try {
        const { data: session } = await supabase.auth.getSession();
        const response = await fetch("/api/internal/support-satisfaction-email", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (session.session?.access_token || "") },
          body: JSON.stringify({ publicConversationId: selected.id }),
        });
        const result = await response.json().catch(() => ({})) as { error?: string; sent?: boolean };
        if (!response.ok || !result.sent) throw new Error(result.error || "Invitation non envoyée.");
        toast.success("Invitation de satisfaction envoyée au visiteur.");
        await qc.invalidateQueries({ queryKey: ["support-satisfaction-surveys"] });
      } catch (error) {
        toast.error("Demande clôturée, mais l’invitation de satisfaction n’a pas été envoyée : " + (error instanceof Error ? error.message : "erreur d’envoi"));
      }
    }
  }
  const filtered = (threads.data ?? []).filter((thread) => !search || (thread.visitor_name + " " + (thread.visitor_email ?? "") + " " + thread.subject).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  return <section className={fullScreen ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-background" : "overflow-hidden rounded-2xl border bg-background"}>
    {!fullScreen && <div className="flex min-w-0 items-center gap-3 border-b p-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle className="h-5 w-5"/></span>
      <div className="min-w-0"><h2 className="font-semibold">Messages des visiteurs du site public</h2><p className="text-xs text-muted-foreground">File séparée des conversations des entreprises. Répondez directement aux visiteurs d’ElooGo.</p></div>
    </div>}
    <div className={`grid min-h-0 flex-1 ${selected ? "md:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.4fr)]" : "grid-cols-1"}`}>
      <div className={selected ? "hidden md:block md:overflow-y-auto md:border-r" : (fullScreen ? "min-h-0 overflow-y-auto border-b md:border-b-0 md:border-r" : "max-h-[calc(100dvh-17rem)] overflow-y-auto border-b md:max-h-[calc(100dvh-13rem)] md:border-b-0 md:border-r")}>
        <div className="sticky top-0 z-10 border-b bg-background p-3"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher un visiteur…" aria-label="Rechercher un visiteur" className="pl-9"/></div><p className="mt-2 text-xs text-muted-foreground">{filtered.length} conversation(s)</p></div>
        {filtered.map(thread=><button key={thread.id} type="button" onClick={()=>setSelectedId(thread.id)} className={`block w-full border-b p-3 text-left transition hover:bg-muted/60 ${selectedId===thread.id?"bg-muted":""}`}>
          <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{thread.visitor_name}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${thread.status==="resolved"?"bg-muted text-muted-foreground":"bg-emerald-500/10 text-emerald-700"}`}>{thread.status==="resolved"?"Clôturée":thread.status==="in_progress"?"En cours":"Nouvelle"}</span></div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{thread.last_message_preview ?? thread.subject}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatMessageDate(thread.last_message_at)}</p>
        </button>)}
        {!filtered.length && <p className="p-6 text-center text-sm text-muted-foreground">{threads.isError?"Accès à la file indisponible. Vérifiez les droits support.":"Aucune conversation de visiteur."}</p>}
      </div>
      <div className={selected ? (fullScreen ? "fixed inset-0 z-[100] flex h-[100dvh] min-h-0 min-w-0 flex-col bg-background shadow-2xl" : "fixed inset-0 z-[100] flex h-[100dvh] min-h-0 min-w-0 flex-col bg-background shadow-2xl md:inset-auto md:h-full md:rounded-none md:border-0") : "hidden"}>
        {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><MessageCircle className="h-8 w-8"/><p className="mt-3 text-sm">Sélectionnez un visiteur pour répondre.</p></div> : <>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-background p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:gap-3 sm:p-4">
            <div className="flex min-w-0 flex-1 items-center gap-3"><Button type="button" size="icon" variant="ghost" onClick={() => setSelectedId(null)} aria-label="Retour à la liste des visiteurs" title="Retour à la liste" className="shrink-0 rounded-full"><ArrowLeft className="h-5 w-5"/></Button><span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl"><svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#f1f5f9"/><circle cx="24" cy="17" r="7" fill="none" stroke="#475569" strokeWidth="2.8"/><path d="M10.5 38c1.7-7.1 6.5-10.8 13.5-10.8S35.8 30.9 37.5 38" fill="none" stroke="#475569" strokeWidth="2.8" strokeLinecap="round"/></svg></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{selected.visitor_name}</p><p className="truncate text-xs text-muted-foreground">{selected.visitor_email ?? "Visiteur du site public"}</p></div></div>
            <div className="flex w-full flex-wrap items-center gap-2 border-t pt-2 sm:w-auto sm:border-0 sm:pt-0">
              {selected.assigned_to ? <span className="mr-auto text-xs text-muted-foreground sm:mr-1">Pris en charge par {(agents.data ?? []).find(agent => agent.user_id === selected.assigned_to)?.display_name ?? "un conseiller"} · {selected.assigned_department ?? "Support"}{selected.assigned_to === currentUserId ? " · Vous êtes responsable" : ""}</span> : <span className="mr-auto text-xs text-amber-700 dark:text-amber-400">En attente d’un conseiller</span>}
              {selected.status!=="resolved" && !selected.assigned_to && <Button size="sm" onClick={()=>void claimConversation()} disabled={assigning} className="rounded-xl">{assigning?<Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin"/>:<CheckCircle2 className="mr-1.5 h-3.5 w-3.5"/>}Prendre en charge</Button>}
              {selected.status!=="resolved" && selected.assigned_to === currentUserId && <div className="flex flex-wrap items-center gap-1.5">
                <select value={department} onChange={e=>setDepartment(e.target.value)} aria-label="Département de support" className="h-9 max-w-32 rounded-lg border bg-background px-2 text-xs">
                  <option value="support">Support</option><option value="technical">Technique</option><option value="account">Comptes</option><option value="billing">Facturation</option><option value="product">Produit</option>
                </select>
                <select value={assignee} onChange={e=>setAssignee(e.target.value)} aria-label="Réattribuer à un conseiller" className="h-9 max-w-40 rounded-lg border bg-background px-2 text-xs">
                  <option value="">Département uniquement</option>
                  {(agents.data ?? []).map(agent=><option key={agent.user_id} value={agent.user_id}>{agent.display_name}</option>)}
                </select>
                <Button size="sm" variant="outline" onClick={()=>void assignConversation()} disabled={assigning} className="rounded-xl">Affecter</Button>
              </div>}
              {selected.status==="resolved" ? <Button size="sm" variant="outline" onClick={()=>void setStatus("open")}><RotateCcw className="mr-1.5 h-3.5 w-3.5"/>Rouvrir</Button> : <Button size="sm" variant="outline" onClick={()=>void setStatus("resolved")}><CheckCircle2 className="mr-1.5 h-3.5 w-3.5"/>Clôturer</Button>}
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4">
            {messages.isLoading&&<div className="flex justify-center p-4"><Loader2 className="h-4 w-4 animate-spin"/></div>}
            {(messages.data ?? []).map(message => <div key={message.id} className="animate-in fade-in slide-in-from-bottom-2 duration-300"><SupportMessageCard senderType={message.sender_type} senderId={message.sender_id ?? ""} body={message.body} createdAt={message.created_at} businessName="ElooGo" visitorName={selected.visitor_name} agent={(agents.data ?? []).find(agent => agent.user_id === message.sender_id)} /></div>)}
            {sending && <div className="flex animate-in fade-in items-center gap-2 px-3 py-2 text-xs text-muted-foreground"><span className="flex gap-1"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-.2s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-.1s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary"/></span>Envoi de la réponse…</div>}
            <div ref={bottomRef}/>
          </div>
          {selected.status!=="resolved" && (selected.assigned_to === currentUserId ? <form onSubmit={reply} className="max-h-[48dvh] shrink-0 space-y-2 overflow-y-auto overscroll-contain border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:max-h-[46dvh] sm:p-4"><SupportRichComposer onChange={setBody} resetKey={composerResetKey} disabled={sending}/><div className="flex justify-end"><Button type="submit" size="sm" className="rounded-xl" disabled={sending || !body.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim()}>{sending?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Send className="mr-2 h-4 w-4"/>}Envoyer</Button></div></form> : <div className="border-t bg-muted/30 p-3 text-center text-xs text-muted-foreground">{selected.assigned_to ? "Cette conversation est réservée au conseiller qui l’a prise en charge." : "Prenez en charge cette conversation pour pouvoir répondre."}</div>)}
        </>}
      </div>
    </div>
  </section>;
}
