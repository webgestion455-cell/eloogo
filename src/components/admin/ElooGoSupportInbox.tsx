import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MessageSquareText, Send } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const dbAny = db as any;
type Thread = { id: string; tenant_id: string; subject: string; status: "open" | "resolved"; last_message_at: string; last_message_preview: string | null; tenant?: { name: string; slug: string; sector: string } | null };
type Message = { id: string; conversation_id: string; tenant_id: string; sender_id: string; sender_type: "business" | "eloogo"; body: string; created_at: string };

export function ElooGoSupportInbox() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const threads = useQuery({
    queryKey: ["admin-eloogo-support-threads"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_conversations")
        .select("id,tenant_id,subject,status,last_message_at,last_message_preview,tenant:tenants(name,slug,sector)")
        .order("last_message_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as Thread[];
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
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.data?.length, selectedId]);

  async function reply(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!selected || !text || sending) return;
    setSending(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Session expirée. Reconnectez-vous.");
      const { error } = await dbAny.from("eloogo_support_messages").insert({
        conversation_id: selected.id, tenant_id: selected.tenant_id,
        sender_id: userData.user.id, sender_type: "eloogo", body: text,
      });
      if (error) throw error;
      setBody("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-messages", selected.id] }),
        qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer la réponse.");
    } finally { setSending(false); }
  }

  async function resolveThread() {
    if (!selected) return;
    const { error } = await dbAny.from("eloogo_support_conversations").update({ status: "resolved", updated_at: new Date().toISOString() }).eq("id", selected.id);
    if (error) return toast.error("Impossible de clôturer cette discussion.");
    toast.success("Discussion clôturée.");
    await qc.invalidateQueries({ queryKey: ["admin-eloogo-support-threads"] });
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
              <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold">{thread.tenant?.name ?? "Entreprise"}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${thread.status === "open" ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-muted-foreground"}`}>{thread.status === "open" ? "Ouverte" : "Clôturée"}</span></div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{thread.last_message_preview ?? thread.subject}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">{new Date(thread.last_message_at).toLocaleString("fr-FR")}</p>
            </button>
          ))}
          {!threads.data?.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune discussion pour le moment.</p>}
        </div>
        <div className="flex min-h-[420px] min-w-0 flex-col">
          {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><MessageSquareText className="h-8 w-8" /><p className="mt-3 text-sm">Sélectionnez une discussion pour répondre.</p></div> : <>
            <div className="flex items-center justify-between gap-3 border-b p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{selected.tenant?.name ?? "Entreprise"}</p><p className="text-xs text-muted-foreground">{selected.tenant?.slug} · {selected.tenant?.sector}</p></div>{selected.status === "open" && <Button size="sm" variant="outline" onClick={resolveThread}><CheckCircle2 className="mr-1.5 h-4 w-4" />Clôturer</Button>}</div>
            <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3">
              {messages.isLoading && <div className="flex justify-center p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>}
              {(messages.data ?? []).map((message) => {
                const mine = message.sender_type === "eloogo";
                return <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}><div className={`max-w-[88%] rounded-2xl px-3 py-2.5 text-sm ${mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background"}`}>
                  <p className={`mb-1 text-[10px] font-semibold ${mine ? "text-primary-foreground/75" : "text-primary"}`}>{mine ? "ElooGo" : "Entreprise"}</p><p className="whitespace-pre-wrap break-words">{message.body}</p><p className="mt-1 text-right text-[10px] opacity-70">{new Date(message.created_at).toLocaleString("fr-FR")}</p>
                </div></div>;
              })}
              <div ref={bottomRef} />
            </div>
            {selected.status === "open" ? <form onSubmit={reply} className="flex gap-2 border-t p-3"><Input value={body} onChange={(event) => setBody(event.target.value)} maxLength={4000} placeholder="Répondre en tant qu'ElooGo…" aria-label="Réponse ElooGo" /><Button type="submit" disabled={sending || !body.trim()} aria-label="Envoyer la réponse">{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button></form> : <p className="border-t p-3 text-center text-xs text-muted-foreground">Discussion clôturée. L'entreprise peut ouvrir une nouvelle discussion.</p>}
          </>}
        </div>
      </div>
    </section>
  );
}
