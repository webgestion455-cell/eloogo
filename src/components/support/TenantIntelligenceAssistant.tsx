import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, Plus, Send, Sparkles, X, UserRound, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTenant } from "@/modules/tenant-context";
import { supabase } from "@/integrations/supabase/client";

type Message = { id: string; role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Présente les outils disponibles dans mon espace.",
  "Comment mieux organiser mon activité au quotidien ?",
  "Quelles bonnes pratiques pour mon secteur ?",
];

export function TenantIntelligenceAssistant() {
  const { tenant } = useTenant();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [open]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [open, messages, busy]);

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    const prompt = question.trim();
    if (!prompt || busy) return;
    setBusy(true); setError(""); setQuestion("");
    const userMessage: Message = { id: crypto.randomUUID(), role: "user", content: prompt };
    const next = [...messages, userMessage];
    setMessages(next);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Votre session a expiré. Reconnectez-vous à votre espace.");
      const response = await fetch("/api/internal/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        credentials: "same-origin",
        body: JSON.stringify({
          context: "live_chat",
          tenantId: tenant.id,
          message: prompt,
          history: messages.slice(-20).map((item) => ({ role: item.role, content: item.content })),
        }),
      });
      const result = await response.json() as { answer?: string; error?: string };
      if (!response.ok) {
        const errors: Record<string,string> = {
          unauthorized: "Votre session a expiré. Reconnectez-vous.",
          forbidden: "Votre rôle ne permet pas d’accéder à cet espace.",
          tenant_unavailable: "Cet espace entreprise n’est pas disponible.",
          daily_quota_reached: "La limite quotidienne de l’assistant est atteinte. Réessayez demain.",
        };
        throw new Error(errors[result.error ?? ""] ?? "L’assistant n’a pas pu répondre. Réessayez.");
      }
      setMessages([...next, { id: crypto.randomUUID(), role: "assistant", content: result.answer ?? "Je n’ai pas reçu de réponse exploitable." }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Une erreur est survenue.");
    } finally { setBusy(false); inputRef.current?.focus(); }
  }

  function reset() { setMessages([]); setQuestion(""); setError(""); inputRef.current?.focus(); }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Ouvrir l’assistant de votre entreprise" className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-3 z-[45] inline-flex h-12 items-center gap-2 rounded-full border border-primary/20 bg-background/95 px-4 text-sm font-semibold text-foreground shadow-xl backdrop-blur transition duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-2xl md:bottom-5 md:right-5">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground"><Sparkles className="h-4 w-4"/></span>
        <span className="hidden sm:inline">IA ElooGo</span>
      </button>
      {open && <section role="dialog" aria-modal="true" aria-label={`Assistant de ${tenant.name}`} className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-3 z-[45] flex h-[min(70dvh,640px)] max-h-[calc(100dvh-7rem-env(safe-area-inset-bottom))] min-h-[340px] w-[min(420px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-3xl border bg-background shadow-[0_24px_80px_-24px_rgba(0,0,0,.45)] sm:bottom-24 sm:right-6 sm:h-[min(76dvh,680px)] sm:w-[min(92vw,440px)]">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 pb-3 pt-3 sm:px-5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground"><Sparkles className="h-5 w-5"/></span>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">Assistant de {tenant.name}</p><p className="text-xs text-muted-foreground">Conseils adaptés à votre secteur · {tenant.sector}</p></div>
          <Button type="button" variant="ghost" size="icon" onClick={reset} aria-label="Nouvelle conversation" className="h-9 w-9 rounded-xl"><Plus className="h-4 w-4"/></Button>
          <Button type="button" variant="ghost" size="icon" onClick={()=>setOpen(false)} aria-label="Fermer l’assistant" className="h-9 w-9 rounded-xl"><X className="h-4 w-4"/></Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/20 px-3 py-4 sm:px-4">
          {messages.length===0 ? <div className="mx-auto flex h-full max-w-sm flex-col justify-center">
            <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Bot className="h-6 w-6"/></span>
            <h2 className="text-lg font-semibold tracking-tight">Comment puis-je vous accompagner ?</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Je prends en compte les informations autorisées de votre espace, votre secteur et les modules activés pour vous guider.</p>
            <div className="mt-5 grid gap-2">{SUGGESTIONS.map((item)=><button key={item} onClick={()=>setQuestion(item)} className="rounded-xl border bg-background px-3 py-3 text-left text-xs leading-5 transition hover:border-primary/40 hover:bg-primary/5">{item}</button>)}</div>
          </div> : <div className="space-y-4">
            {messages.map((message)=><div key={message.id} className={`flex animate-in fade-in slide-in-from-bottom-2 duration-300 gap-2.5 ${message.role==="user"?"justify-end":"justify-start"}`}>
              {message.role==="assistant"&&<span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Bot className="h-4 w-4"/></span>}
              <div className={`max-w-[88%] rounded-2xl px-3.5 py-3 text-sm leading-6 ${message.role==="user"?"rounded-br-md bg-primary text-primary-foreground":"rounded-bl-md border bg-background"}`}>
                {message.role==="assistant"&&<p className="mb-1 text-[10px] font-semibold text-primary">Assistant de votre espace</p>}
                <p className="whitespace-pre-wrap break-words">{message.content}</p>
              </div>
              {message.role==="user"&&<span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><UserRound className="h-4 w-4"/></span>}
            </div>)}
            {busy&&<div className="flex items-center gap-2 text-xs text-muted-foreground"><span className="flex gap-1"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-.2s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-.1s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary"/></span>Analyse de votre demande…</div>}
            <div ref={bottomRef}/>
          </div>}
        </div>
        <div className="shrink-0 border-t bg-background px-3 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-4">
          {error&&<p role="alert" className="mb-2 rounded-xl border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive">{error}</p>}
          <form onSubmit={(event)=>void submit(event)} className="flex items-end gap-2 rounded-2xl border bg-card p-2 focus-within:border-primary/40">
            <textarea ref={inputRef} value={question} onChange={(event)=>setQuestion(event.target.value)} onKeyDown={(event)=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();void submit();}}} rows={1} maxLength={2000} placeholder="Posez une question sur votre activité…" className="max-h-32 min-h-10 min-w-0 flex-1 resize-y bg-transparent px-2 py-2.5 text-sm outline-none" />
            <Button type="submit" size="icon" disabled={busy||!question.trim()} className="h-10 w-10 shrink-0 rounded-xl" aria-label="Envoyer"><Send className="h-4 w-4"/></Button>
          </form>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground"><ShieldCheck className="h-3 w-3"/>Accès limité aux informations autorisées de votre entreprise.</p>
        </div>
      </section>}
    </>
  );
}
