import { useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Bot, Check, ChevronDown, ExternalLink, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { answerElooGoQuestion, SUPPORT_QUICK_QUESTIONS, type SupportKnowledgeAnswer } from "@/lib/support-knowledge";

type ChatItem = {
  id: string;
  role: "user" | "assistant";
  text: string;
  links?: SupportKnowledgeAnswer["links"];
  blocked?: boolean;
};

const welcome: ChatItem = {
  id: "welcome",
  role: "assistant",
  text: "Bonjour 👋 Je suis l’assistant ElooGo. Je peux vous guider sur les comptes, les secteurs, les tarifs et les fonctionnalités. Je m’appuie sur la documentation publique de la plateforme et je préfère vous orienter vers l’équipe lorsqu’une réponse n’est pas suffisamment certaine.",
};

export function ElooGoPublicAssistant() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [items, setItems] = useState<ChatItem[]>([welcome]);
  const [handoff, setHandoff] = useState(false);
  const [sentToSupport, setSentToSupport] = useState(false);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const hidden = pathname.startsWith("/app") || pathname.startsWith("/admin") || pathname.startsWith("/support") || pathname.startsWith("/s/") ||
    pathname.startsWith("/portail/") || pathname.startsWith("/track/") ||
    pathname.startsWith("/auth") || pathname.startsWith("/reset-password") ||
    pathname.startsWith("/invite/") || pathname.startsWith("/account-deletion");

  useEffect(() => {
    if (open) bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [open, items, handoff]);

  useEffect(() => {
    const openAssistant = () => setOpen(true);
    window.addEventListener("eloogo:open-assistant", openAssistant);
    return () => window.removeEventListener("eloogo:open-assistant", openAssistant);
  }, []);

  function answer(question: string) {
    const result = answerElooGoQuestion(question);
    setItems((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", text: question },
      {
        id: crypto.randomUUID(),
        role: "assistant",
        text: result?.answer ?? "Je n’ai pas de réponse suffisamment fiable à cette question dans ma base de connaissances publique. Je préfère ne pas inventer. Souhaitez-vous être mis en relation avec l’équipe support ElooGo ?",
        links: result?.links,
        blocked: result?.blocked,
      },
    ]);
    setHandoff(!result);
    setSentToSupport(false);
    setInput("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (!question || busy) return;
    setBusy(true);
    try { answer(question); } finally { setBusy(false); }
  }

  if (hidden) return null;

  return (
    <div className={`fixed z-[70] ${open ? "inset-x-0 bottom-0 px-0 sm:inset-x-auto sm:bottom-5 sm:right-5" : "bottom-[max(1rem,env(safe-area-inset-bottom))] right-3 sm:right-5"}`}>
      {open && (
        <section aria-label="Assistant ElooGo" className="mb-0 flex h-[calc(100dvh-env(safe-area-inset-bottom))] w-full flex-col overflow-hidden border border-border/80 bg-background shadow-2xl sm:mb-3 sm:h-[min(76dvh,640px)] sm:w-[min(94vw,400px)] sm:rounded-[1.5rem]">
          <header className="flex items-center gap-3 bg-sidebar px-4 py-4 text-sidebar-foreground">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground"><Sparkles className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Assistant ElooGo</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-sidebar-foreground/70"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Assistant de connaissances · toujours disponible</p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Fermer l’assistant" className="grid h-9 w-9 place-items-center rounded-xl hover:bg-sidebar-accent"><X className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3 sm:p-4">
            {items.map((item) => (
              <div key={item.id} className={item.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div className={`max-w-[90%] rounded-2xl px-3 py-2.5 text-sm shadow-sm ${item.role === "user" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background"}`}>
                  {item.role === "assistant" && <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-primary"><Bot className="h-3.5 w-3.5" /> ElooGo</p>}
                  <p className="whitespace-pre-wrap break-words leading-relaxed">{item.text}</p>
                  {item.links?.length ? <div className="mt-2 flex flex-wrap gap-2">{item.links.map((itemLink) => <a key={itemLink.href} href={itemLink.href} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/5">{itemLink.label}<ExternalLink className="h-3 w-3" /></a>)}</div> : null}
                </div>
              </div>
            ))}
            {handoff && !sentToSupport && (
              <div className="rounded-2xl border bg-background p-3">
                <p className="text-sm font-medium">Souhaitez-vous parler à un conseiller ElooGo ?</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button onClick={() => setSentToSupport(true)} className="rounded-xl"><Check className="mr-1 h-4 w-4" />Oui, contacter</Button>
                  <Button variant="outline" onClick={() => { setHandoff(false); setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "Très bien. Vous pouvez poser une autre question ; si elle sort de ma base de connaissances, je vous proposerai de nouveau l’aide humaine." }]); }} className="rounded-xl">Non, continuer</Button>
                </div>
              </div>
            )}
            {sentToSupport && <div className="rounded-2xl border bg-background p-3 text-sm"><p className="font-medium">Vous êtes à un clic de l’équipe.</p><p className="mt-1 text-muted-foreground">Décrivez votre demande dans le formulaire sécurisé ; elle sera transmise à l’équipe ElooGo.</p><a href="/contact" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">Ouvrir le formulaire de contact <ExternalLink className="h-4 w-4" /></a></div>}
            {items.length === 1 && (
              <div className="flex flex-wrap gap-2">{SUPPORT_QUICK_QUESTIONS.map((question) => <button key={question} onClick={() => answer(question)} className="rounded-full border bg-background px-3 py-2 text-left text-xs hover:bg-muted">{question}</button>)}</div>
            )}
            <div ref={bottom} />
          </div>
          <form onSubmit={submit} className="flex items-center gap-2 border-t bg-background p-3">
            <Input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Posez votre question…" maxLength={1000} aria-label="Votre question à ElooGo" className="min-h-11 min-w-0 flex-1 rounded-xl" />
            <Button type="submit" size="icon" disabled={busy || !input.trim()} className="h-11 w-11 shrink-0 rounded-xl" aria-label="Envoyer"><Send className="h-4 w-4" /></Button>
          </form>
          <div className="border-t px-3 py-1.5 text-center text-[10px] text-muted-foreground">Pour les questions non documentées, l’équipe humaine reste disponible.</div>
        </section>
      )}
      <Button onClick={() => setOpen((value) => !value)} className="ml-auto flex h-12 gap-2 rounded-full px-5 shadow-xl" aria-expanded={open} aria-label={open ? "Fermer l’assistant ElooGo" : "Ouvrir l’assistant ElooGo"}>
        {open ? <ChevronDown className="h-4 w-4" /> : <MessageCircle className="h-5 w-5" />}
        <span>{open ? "Réduire" : "Aide ElooGo"}</span>
      </Button>
    </div>
  );
}
