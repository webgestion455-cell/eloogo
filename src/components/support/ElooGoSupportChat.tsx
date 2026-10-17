import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, X, Send, Headset, Loader2, CheckCircle2, Bot, Sparkles, Check } from "lucide-react";
import { answerElooGoQuestion, type SupportKnowledgeAnswer } from "@/lib/support-knowledge";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Conversation = { id: string; tenant_id: string; status: "open" | "in_progress" | "waiting" | "resolved"; subject: string; last_message_at: string };
type SupportMessage = { id: string; conversation_id: string; tenant_id: string; sender_id: string; sender_type: "business" | "eloogo"; body: string; created_at: string };
type LocalBotMessage = { id: string; role: "business" | "assistant"; body: string; links?: SupportKnowledgeAnswer["links"]; blocked?: boolean };

const dbAny = db as any;

export function ElooGoSupportChat() {
  const { tenant } = useTenant();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("general");
  const [sending, setSending] = useState(false);
  const [botMessages, setBotMessages] = useState<LocalBotMessage[]>([]);
  const [handoffPrompt, setHandoffPrompt] = useState(false);
  const [handoffQuestion, setHandoffQuestion] = useState("");
  const [handoffAccepted, setHandoffAccepted] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const thread = useQuery({
    queryKey: ["eloogo-support-thread", tenant.id],
    enabled: open,
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_conversations")
        .select("id,tenant_id,status,subject,last_message_at")
        .eq("tenant_id", tenant.id).in("status", ["open", "in_progress", "waiting"])
        .order("last_message_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as Conversation | null;
    },
  });

  const messages = useQuery({
    queryKey: ["eloogo-support-messages", tenant.id, thread.data?.id],
    enabled: open && Boolean(thread.data?.id),
    refetchInterval: 3000,
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_messages")
        .select("id,conversation_id,tenant_id,sender_id,sender_type,body,created_at")
        .eq("tenant_id", tenant.id).eq("conversation_id", thread.data!.id)
        .order("created_at", { ascending: true }).limit(200);
      if (error) throw error;
      return (data ?? []) as SupportMessage[];
    },
  });

  useEffect(() => { if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [open, messages.data?.length]);

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    if (!thread.data && !handoffAccepted) {
      const answer = answerElooGoQuestion(text);
      setBotMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "business", body: text },
        { id: crypto.randomUUID(), role: "assistant", body: answer?.answer ?? "Je n’ai pas de réponse suffisamment fiable dans la base de connaissances ElooGo et je préfère ne pas inventer. Souhaitez-vous être mis en relation avec un agent du support ?", links: answer?.links, blocked: answer?.blocked },
      ]);
      setBody("");
      setHandoffPrompt(!answer);
      setHandoffQuestion(answer ? "" : text);
      return;
    }
    setSending(true);
    try {
      let conversation = thread.data;
      if (!conversation) {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) throw new Error("Reconnectez-vous pour écrire à ElooGo.");
        const { data, error } = await dbAny.from("eloogo_support_conversations")
          .insert({ tenant_id: tenant.id, created_by: userData.user.id, subject: "Assistance ElooGo", category })
          .select("id,tenant_id,status,subject,last_message_at").single();
        if (error) throw error;
        conversation = data as Conversation;
      }
      const { data: userData } = await (await import("@/integrations/supabase/client")).supabase.auth.getUser();
      if (!userData.user) throw new Error("Reconnectez-vous pour écrire à ElooGo.");
      const { error } = await dbAny.from("eloogo_support_messages").insert({
        conversation_id: conversation.id,
        tenant_id: tenant.id,
        sender_id: userData.user.id,
        sender_type: "business",
        body: text,
      });
      if (error) throw error;
      setBody("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["eloogo-support-thread", tenant.id] }),
        qc.invalidateQueries({ queryKey: ["eloogo-support-messages", tenant.id] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer le message. Réessayez.");
    } finally {
      setSending(false);
    }
  }

  async function requestHumanSupport() {
    if (sending) return;
    setSending(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Reconnectez-vous pour joindre le support.");
      let conversation = thread.data;
      if (!conversation) {
        const { data, error } = await dbAny.from("eloogo_support_conversations")
          .insert({ tenant_id: tenant.id, created_by: userData.user.id, subject: "Assistance ElooGo", category })
          .select("id,tenant_id,status,subject,last_message_at").single();
        if (error) throw error;
        conversation = data as Conversation;
      }
      const firstMessage = handoffQuestion.trim() || "Je souhaite être mis en relation avec un agent du support ElooGo.";
      const { error: messageError } = await dbAny.from("eloogo_support_messages").insert({
        conversation_id: conversation.id,
        tenant_id: tenant.id,
        sender_id: userData.user.id,
        sender_type: "business",
        body: firstMessage,
      });
      if (messageError) throw messageError;
      setBotMessages([]);
      setHandoffPrompt(false);
      setHandoffAccepted(true);
      setHandoffQuestion("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["eloogo-support-thread", tenant.id] }),
        qc.invalidateQueries({ queryKey: ["eloogo-support-messages", tenant.id] }),
      ]);
      toast.success("Votre demande a été transmise au support ElooGo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de contacter le support. Réessayez.");
      await qc.invalidateQueries({ queryKey: ["eloogo-support-thread", tenant.id] });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed bottom-20 right-3 z-[60] sm:right-5 md:bottom-5">
      {open && (
        <section aria-label="Discussion avec ElooGo" className="mb-3 flex h-[min(70dvh,560px)] w-[min(94vw,390px)] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl animate-in fade-in slide-in-from-bottom-2">
          <header className="flex items-center gap-3 bg-sidebar px-4 py-3 text-sidebar-foreground">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sidebar-accent"><Headset className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1"><p className="font-semibold">ElooGo</p><p className="text-xs text-sidebar-foreground/70">Assistant ElooGo · support humain si nécessaire</p></div>
            <button onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-sidebar-accent" aria-label="Fermer la discussion"><X className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3">
            <div className="rounded-xl border bg-background p-3 text-sm">
              <p className="font-medium">Bienvenue chez ElooGo 👋</p>
              <p className="mt-1 text-muted-foreground">Posez votre question. L’assistant répond à partir des informations documentées et vous proposera un agent si nécessaire.</p>
            </div>
            {botMessages.map((message) => (
              <div key={message.id} className={`flex ${message.role === "business" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[90%] rounded-2xl px-3 py-2.5 text-sm shadow-sm ${message.role === "business" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background"}`}>
                  {message.role === "assistant" && <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-primary"><Bot className="h-3.5 w-3.5" /> Assistant ElooGo <Sparkles className="h-3 w-3" /></p>}
                  <p className="whitespace-pre-wrap break-words">{message.body}</p>
                  {message.links?.length ? <div className="mt-2 flex flex-wrap gap-2">{message.links.map((item) => <a key={item.href} href={item.href} className={`inline-flex items-center rounded-lg border px-2 py-1.5 text-xs font-medium ${message.role === "business" ? "border-primary-foreground/30 text-primary-foreground" : "text-primary"}`}>{item.label} ↗</a>)}</div> : null}
                </div>
              </div>
            ))}
            {handoffPrompt && !thread.data && (
              <div className="rounded-xl border bg-background p-3">
                <p className="text-sm font-medium">Souhaitez-vous être mis en relation avec le support client ?</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button type="button" onClick={() => void requestHumanSupport()} disabled={sending} className="rounded-xl"><Check className="mr-1 h-4 w-4" />Oui, un agent</Button>
                  <Button type="button" variant="outline" onClick={() => { setHandoffPrompt(false); setHandoffQuestion(""); setBotMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", body: "Très bien. Posez une autre question et je tenterai de vous guider à partir des informations documentées." }]); }} className="rounded-xl">Non, continuer</Button>
                </div>
              </div>
            )}
            {thread.isLoading && <div className="flex justify-center py-4 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>}
            {thread.isError && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">La discussion ne peut pas être chargée. Réessayez dans un instant.</p>}
            {(messages.data ?? []).map((message) => {
              const mine = message.sender_type === "business";
              return <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] rounded-2xl px-3 py-2.5 text-sm shadow-sm ${mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background"}`}>
                  {!mine && <p className="mb-1 text-[11px] font-semibold text-primary">ElooGo</p>}
                  <p className="whitespace-pre-wrap break-words">{message.body}</p>
                  <p className={`mt-1 text-right text-[10px] ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{new Date(message.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              </div>;
            })}
            {messages.isLoading && thread.data && <div className="flex justify-center py-3 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></div>}
            {thread.data?.status === "resolved" && <p className="flex items-center gap-2 rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-700"><CheckCircle2 className="h-4 w-4" />Cette discussion est terminée.</p>}
            <div ref={bottomRef} />
          </div>
          <form onSubmit={sendMessage} className="border-t bg-background p-3">
            {!thread.data && <label className="mb-2 block text-xs text-muted-foreground">Catégorie de la demande
              <select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="technical">Problème technique</option><option value="account">Compte</option><option value="subscription">Abonnement</option><option value="billing">Facturation</option><option value="general">Demande générale</option>
              </select>
            </label>}
            <div className="flex items-end gap-2">
            <Input value={body} onChange={(event) => setBody(event.target.value)} placeholder="Écrire à ElooGo…" maxLength={4000} aria-label="Votre message à ElooGo" className="min-h-11 flex-1 rounded-xl" />
            <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-xl" disabled={sending || !body.trim() || thread.isLoading} aria-label="Envoyer le message">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
            </div>
          </form>
        </section>
      )}
      <Button onClick={() => setOpen((value) => !value)} className="ml-auto flex h-12 gap-2 rounded-full px-5 shadow-xl" aria-expanded={open} aria-label={open ? "Fermer l'assistance ElooGo" : "Contacter ElooGo"}>
        {open ? <X className="h-4 w-4" /> : <MessageCircle className="h-5 w-5" />}
        <span>{open ? "Fermer" : "Aide ElooGo"}</span>
      </Button>
    </div>
  );
}
