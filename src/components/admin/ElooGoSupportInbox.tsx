import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageSquareText, Send, Code2, X } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SUPPORT_HTML_MARKER } from "@/components/support/SafeSupportHtml";
import { SupportMessageCard, type SupportAgentIdentity } from "@/components/support/SupportMessageCard";

const dbAny = db as any;
type Thread = { id: string; tenant_id: string; subject: string; status: "open" | "in_progress" | "waiting" | "resolved"; category: string; priority: string; assigned_to: string | null; last_message_at: string; last_message_preview: string | null; tenant?: { name: string; slug: string; sector: string } | null };
type Note = { id: string; conversation_id: string; body: string; created_at: string; author_id: string };
type Message = { id: string; conversation_id: string; tenant_id: string; sender_id: string; sender_type: "business" | "eloogo"; body: string; created_at: string };

export function ElooGoSupportInbox() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [htmlMode, setHtmlMode] = useState(false);
  const [sending, setSending] = useState(false);
  const [noteBody, setNoteBody] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const threads = useQuery({
    queryKey: ["admin-eloogo-support-threads"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_conversations")
        .select("id,tenant_id,subject,status,category,priority,assigned_to,last_message_at,last_message_preview,tenant:tenants(name,slug,sector)")
        .order("last_message_at", { ascending: false }).limit(300);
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
  const selected = (threads.data ?? []).find((thread) => thread.id === selectedId) ?? null;
  const messages = useQuery({
    queryKey: ["admin-eloogo-support-messages", selectedId],
    enabled: Boolean(selectedId),
    refetchInterval: 3000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_messages")
        .select("id,conversation_id,tenant_id,sender_id,sender_type,body,created_at")
        .eq("conversation_id", selectedId).order("created_at", { ascending: true }).limit(300);
      if (error) throw error;
      return (data ?? []) as Message[];
    },
  });
  const notes = useQuery({
    queryKey: ["admin-eloogo-support-notes", selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_notes")
        .select("id,conversation_id,body,created_at,author_id")
        .eq("conversation_id", selectedId).order("created_at", { ascending: true }).limit(100);
      if (error) throw error;
      return (data ?? []) as Note[];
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
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "eloogo_support_conversations", filter: "id=eq." + selectedId }, () => {
        void qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] });
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [selectedId, qc]);

  async function reply(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!selected || !text || sending) return;
    const content = htmlMode ? `${SUPPORT_HTML_MARKER}${text}` : text;
    if (content.length > (htmlMode ? 20000 : 4000)) {
      toast.error(htmlMode ? "Le modèle HTML/CSS dépasse la limite de 20 000 caractères." : "Le message dépasse la limite de 4 000 caractères.");
      return;
    }
    setSending(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Session expirée. Reconnectez-vous.");
      const { error } = await dbAny.from("eloogo_support_messages").insert({
        conversation_id: selected.id, tenant_id: selected.tenant_id,
        sender_id: userData.user.id, sender_type: "eloogo", body: content,
      });
      if (error) throw error;
      setBody("");
      setHtmlMode(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-messages", selected.id] }),
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer la réponse.");
    } finally { setSending(false); }
  }

  async function updateThread(patch: Record<string, unknown>, success: string) {
    if (!selected) return;
    const { error } = await dbAny.from("eloogo_support_conversations")
      .update({ ...patch, updated_at: new Date().toISOString() }).eq("id", selected.id);
    if (error) return toast.error("Impossible de mettre à jour cette demande.");
    toast.success(success);
    await qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] });
  }

  async function resolveThread() {
    await updateThread({ status: "resolved" }, "Demande résolue.");
  }

  async function saveNote(event: React.FormEvent) {
    event.preventDefault();
    const text = noteBody.trim();
    if (!selected || !text || savingNote) return;
    setSavingNote(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Session expirée. Reconnectez-vous.");
      const { error } = await dbAny.from("eloogo_support_notes").insert({
        conversation_id: selected.id, tenant_id: selected.tenant_id,
        author_id: userData.user.id, body: text,
      });
      if (error) throw error;
      setNoteBody("");
      await qc.invalidateQueries({ queryKey: ["admin-eloogo-support-notes", selected.id] });
      toast.success("Note interne ajoutée.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'ajouter la note.");
    } finally { setSavingNote(false); }
  }

  return (
    <section className="overflow-hidden rounded-2xl border bg-background">
      <div className="flex items-center gap-3 border-b p-4">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><MessageSquareText className="h-5 w-5" /></span>
        <div><h2 className="font-semibold">Discussions avec les entreprises</h2><p className="text-xs text-muted-foreground">Répondez au nom d'ElooGo. Les entreprises ne voient pas votre identité personnelle.</p></div>
      </div>
      <div className="grid min-h-[420px] md:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.4fr)]">
        <div className="max-h-[460px] overflow-y-auto border-b md:border-b-0 md:border-r">
          {(threads.data ?? []).map((thread) => (
            <button key={thread.id} onClick={() => setSelectedId(thread.id)} className={`block w-full border-b p-3 text-left transition hover:bg-muted/60 ${selectedId === thread.id ? "bg-muted" : ""}`}>
              <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{thread.tenant?.name ?? "Entreprise"}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${thread.status === "resolved" ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700"}`}>{({open:"Ouverte",in_progress:"En cours",waiting:"En attente",resolved:"Résolue"} as Record<string,string>)[thread.status]}</span></div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{thread.last_message_preview ?? thread.subject}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">{({technical:"Technique",account:"Compte",subscription:"Abonnement",billing:"Facturation",general:"Général"} as Record<string,string>)[thread.category] ?? "Général"} · Priorité {({low:"basse",normal:"normale",high:"haute",urgent:"urgente"} as Record<string,string>)[thread.priority] ?? "normale"}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">{new Date(thread.last_message_at).toLocaleString("fr-FR")}</p>
            </button>
          ))}
          {!threads.data?.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune discussion pour le moment.</p>}
        </div>
        <div className={selected ? "fixed inset-0 z-50 flex h-[100dvh] min-h-0 min-w-0 flex-col bg-background shadow-2xl md:inset-5 md:h-[calc(100dvh-2.5rem)] md:rounded-2xl md:border" : "flex min-h-[420px] min-w-0 flex-col"}>
          {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><MessageSquareText className="h-8 w-8" /><p className="mt-3 text-sm">Sélectionnez une discussion pour répondre.</p></div> : <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background p-3 sm:p-4">
              <div className="flex min-w-0 items-center gap-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{selected.tenant?.name ?? "Entreprise"}</p><p className="text-xs text-muted-foreground">{selected.tenant?.slug} · {selected.tenant?.sector}</p></div></div>
              <div className="flex flex-wrap items-center gap-2"><Button type="button" size="icon" variant="outline" onClick={() => setSelectedId(null)} aria-label="Fermer la conversation et revenir à la liste"><X className="h-4 w-4" /></Button>
                <select aria-label="Statut de la demande" className="h-9 rounded-md border bg-background px-2 text-xs" value={selected.status} onChange={(e) => void updateThread({status:e.target.value}, "Statut mis à jour.")}>
                  <option value="open">Ouverte</option><option value="in_progress">En cours</option><option value="waiting">En attente</option><option value="resolved">Résolue</option>
                </select>
                <select aria-label="Priorité de la demande" className="h-9 rounded-md border bg-background px-2 text-xs" value={selected.priority ?? "normal"} onChange={(e) => void updateThread({priority:e.target.value}, "Priorité mise à jour.")}>
                  <option value="low">Basse</option><option value="normal">Normale</option><option value="high">Haute</option><option value="urgent">Urgente</option>
                </select>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="whitespace-nowrap">Agent assigné</span>
                  <select
                    aria-label="Agent de support assigné"
                    className="h-9 max-w-[190px] rounded-md border bg-background px-2 text-xs text-foreground"
                    value={selected.assigned_to ?? ""}
                    disabled={agents.isLoading || agents.isError}
                    onChange={(event) => void updateThread({ assigned_to: event.target.value || null }, event.target.value ? "Demande assignée à l’agent." : "Demande remise dans la file non attribuée.")}
                  >
                    <option value="">Non attribuée</option>
                    {(agents.data ?? []).map((agent) => (
                      <option key={agent.user_id} value={agent.user_id}>
                        {agent.display_name} · {agent.role === "admin" ? "Admin" : "Support"}
                      </option>
                    ))}
                  </select>
                </label>
                {agents.isError && <span className="text-xs text-destructive">Liste des agents indisponible</span>}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-white p-3 sm:p-5">
              {messages.isLoading && <div className="flex justify-center p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>}
              {(messages.data ?? []).map((message) => (
                <SupportMessageCard
                  key={message.id}
                  senderType={message.sender_type}
                  senderId={message.sender_id}
                  body={message.body}
                  createdAt={message.created_at}
                  businessName={selected.tenant?.name ?? "Entreprise"}
                  agent={(agents.data ?? []).find((item) => item.user_id === message.sender_id)}
                  compact
                />
              ))}
              <div ref={bottomRef} />
            </div>
            <div className="border-t p-3">
              <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold">Notes internes (visibles uniquement par le support)</span><Button size="sm" variant="ghost" onClick={() => setShowNotes((v) => !v)}>{showNotes ? "Masquer" : "Afficher"} ({notes.data?.length ?? 0})</Button></div>
              {showNotes && <div className="mb-3 max-h-36 space-y-2 overflow-y-auto rounded-lg bg-amber-500/5 p-2">
                {(notes.data ?? []).map((note) => <div key={note.id} className="rounded-md border bg-background p-2 text-xs"><p className="whitespace-pre-wrap">{note.body}</p><p className="mt-1 text-right text-[10px] text-muted-foreground">{new Date(note.created_at).toLocaleString("fr-FR")}</p></div>)}
                {!notes.data?.length && <p className="text-xs text-muted-foreground">Aucune note interne.</p>}
                <form onSubmit={saveNote} className="flex gap-2"><Input value={noteBody} onChange={(e) => setNoteBody(e.target.value)} maxLength={2000} placeholder="Rédiger une note interne…" /><Button type="submit" size="sm" disabled={savingNote || !noteBody.trim()}>{savingNote ? <Loader2 className="h-4 w-4 animate-spin" /> : "Ajouter"}</Button></form>
              </div>}
              {selected.status !== "resolved" ? <form onSubmit={reply} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">Réponse humaine · visible par l’entreprise</p>
                  <Button type="button" size="sm" variant={htmlMode ? "default" : "outline"} onClick={() => setHtmlMode((value) => !value)} className="gap-1.5"><Code2 className="h-3.5 w-3.5" />{htmlMode ? "Mode texte" : "HTML / CSS"}</Button>
                </div>
                {htmlMode ? <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={19980} rows={9} spellCheck={false} placeholder={'<div style="font-family:Arial;color:#172554"><h2>Bonjour</h2><p>Premier paragraphe.</p><p>Deuxième paragraphe.</p></div>\n<style>h2{color:#2563eb}</style>'} aria-label="Réponse HTML et CSS" className="min-h-48 w-full resize-y rounded-xl border bg-background p-3 font-mono text-xs leading-relaxed" /> : <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={4000} rows={3} placeholder="Écrire votre réponse…" aria-label="Réponse ElooGo" className="min-h-24 w-full resize-y rounded-xl border bg-background p-3 text-sm leading-relaxed" />}
                {htmlMode && <p className="text-[11px] text-muted-foreground">Scripts, formulaires et contenus actifs sont bloqués. Le rendu est isolé dans un cadre sécurisé.</p>}
                <div className="flex justify-end"><Button type="submit" disabled={sending || !body.trim()} aria-label="Envoyer la réponse">{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Send className="mr-2 h-4 w-4" />Envoyer</>}</Button></div>
              </form> : <p className="text-center text-xs text-muted-foreground">Demande résolue. L’entreprise peut envoyer un nouveau message pour la rouvrir.</p>}
            </div>
          </>}
        </div>
      </div>
    </section>
  );
}
