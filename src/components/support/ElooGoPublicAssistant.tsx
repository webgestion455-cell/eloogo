import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouterState } from "@tanstack/react-router";
import { Bot, Check, ExternalLink, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { answerElooGoQuestion, SUPPORT_QUICK_QUESTIONS, type SupportKnowledgeAnswer } from "@/lib/support-knowledge";

type ChatItem = {
  id: string;
  role: "user" | "assistant";
  text: string;
  links?: SupportKnowledgeAnswer["links"];
  blocked?: boolean;
};

const PUBLIC_PATHS = new Set([
  "/", "/secteurs", "/fonctionnalites", "/tarifs", "/contact", "/assistance",
  "/securite", "/privacy", "/terms", "/partenaires", "/carrieres", "/telecharger-mobile",
]);

const welcome: ChatItem = {
  id: "welcome",
  role: "assistant",
  text: "Bonjour 👋 Bienvenue sur ElooGo ! Je peux vous guider pour découvrir la plateforme, choisir un secteur, comprendre les fonctionnalités et les tarifs, ou trouver l’aide adaptée. Que souhaitez-vous faire aujourd’hui ?",
};

export function ElooGoPublicAssistant() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [items, setItems] = useState<ChatItem[]>([welcome]);
  const [handoff, setHandoff] = useState(false);
  const [sentToSupport, setSentToSupport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isPublicVisitor, setIsPublicVisitor] = useState(false);
  const messageList = useRef<HTMLDivElement>(null);

  // The global visitor widget is strictly for signed-out visitors on the public
  // marketing pages. Tenant sites, workspaces, authentication and admin screens
  // use their own contextual support and must never inherit this launcher.
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setIsPublicVisitor(!data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsPublicVisitor(!session);
      if (session) setOpen(false);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const visible = isPublicVisitor && PUBLIC_PATHS.has(pathname);

  // Lock the page behind the assistant and let Escape close it. The overlay is
  // portaled to document.body below so app layouts, transforms, and mobile navs
  // cannot create a higher stacking context over the assistant.
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open && messageList.current) {
      messageList.current.scrollTo({ top: messageList.current.scrollHeight, behavior: "smooth" });
    }
  }, [open, items, handoff, sentToSupport]);

  useEffect(() => {
    const openAssistant = () => {
      if (visible) setOpen(true);
    };
    window.addEventListener("eloogo:open-assistant", openAssistant);
    return () => window.removeEventListener("eloogo:open-assistant", openAssistant);
  }, [visible]);

  function answer(question: string) {
    const result = answerElooGoQuestion(question);
    const reply = result ?? {
      answer: "Je peux vous aider sur ElooGo, mais je veux d’abord comprendre ce que vous cherchez pour éviter une réponse approximative. Parlez-moi de votre objectif ou du problème rencontré ; je peux aussi vous guider vers les secteurs, les fonctionnalités ou l’assistance.",
      links: [
        { label: "Explorer les secteurs", href: "/secteurs" },
        { label: "Voir les fonctionnalités", href: "/fonctionnalites" },
        { label: "Centre d’assistance", href: "/assistance" },
      ],
    };
    setItems((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", text: question },
      {
        id: crypto.randomUUID(),
        role: "assistant",
        text: reply.answer,
        links: reply.links,
        blocked: reply.blocked,
      },
    ]);
    setHandoff(Boolean(reply.handoff));
    setSentToSupport(false);
    setInput("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (question.length < 2 || busy) return;
    setBusy(true);
    try {
      answer(question);
    } finally {
      setBusy(false);
    }
  }

  if (!visible || typeof document === "undefined") return null;

  return createPortal(
    <>
      {open ? (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Assistant ElooGo"
          className="fixed inset-0 z-[2147483000] flex h-[100dvh] min-h-0 w-screen max-w-none flex-col overflow-hidden border-0 bg-background shadow-2xl [padding-left:env(safe-area-inset-left)] [padding-right:env(safe-area-inset-right)]"
        >
          <header className="flex shrink-0 items-center gap-3 bg-sidebar px-4 pb-3 pt-[max(.75rem,env(safe-area-inset-top))] text-sidebar-foreground">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground sm:h-11 sm:w-11">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Assistant ElooGo</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-sidebar-foreground/70">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Aide ElooGo
              </p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Fermer l’assistant" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl hover:bg-sidebar-accent">
              <X className="h-5 w-5" />
            </button>
          </header>

          <div ref={messageList} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-muted/20 p-3 sm:p-4">
            {items.map((item) => (
              <div key={item.id} className={item.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div className={`max-w-[92%] break-words rounded-2xl px-3 py-2.5 text-sm shadow-sm sm:max-w-[90%] ${item.role === "user" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background"}`}>
                  {item.role === "assistant" && <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-primary"><Bot className="h-3.5 w-3.5" /> ElooGo</p>}
                  <p className="whitespace-pre-wrap break-words leading-relaxed">{item.text}</p>
                  {item.links?.length ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {item.links.map((itemLink) => (
                        <a key={itemLink.href} href={itemLink.href} className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/5">
                          <span className="break-words">{itemLink.label}</span><ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}

            {handoff && !sentToSupport && (
              <div className="rounded-2xl border bg-background p-3">
                <p className="text-sm font-medium">Souhaitez-vous être mis en relation avec l’équipe ElooGo ?</p>
                <div className="mt-3 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                  <Button onClick={() => setSentToSupport(true)} className="min-h-10 rounded-xl"><Check className="mr-1 h-4 w-4" />Oui, contacter</Button>
                  <Button variant="outline" onClick={() => { setHandoff(false); setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "D’accord 😊 Nous pouvons continuer ici. Dites-moi ce que vous cherchez à faire sur ElooGo." }]); }} className="min-h-10 rounded-xl">Non, continuer</Button>
                </div>
              </div>
            )}
            {sentToSupport && (
              <div className="rounded-2xl border bg-background p-3 text-sm">
                <p className="font-medium">Contacter l’équipe ElooGo</p>
                <p className="mt-1 text-muted-foreground">Décrivez votre demande via le formulaire sécurisé. Cette étape ouvre le canal de contact ; elle ne prétend pas créer automatiquement une affectation à un agent.</p>
                <a href="/contact" className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">Ouvrir le formulaire de contact <ExternalLink className="h-4 w-4" /></a>
              </div>
            )}
            {items.length === 1 && (
              <div className="flex flex-wrap gap-2">
                {SUPPORT_QUICK_QUESTIONS.map((question) => (
                  <button key={question} onClick={() => answer(question)} className="min-h-9 rounded-full border bg-background px-3 py-2 text-left text-xs hover:bg-muted">{question}</button>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={submit} className="flex shrink-0 items-center gap-2 border-t bg-background p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
            <Input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Posez votre question…" maxLength={1000} aria-label="Votre question à ElooGo" className="min-h-11 min-w-0 flex-1 rounded-xl" />
            <Button type="submit" size="icon" disabled={busy || input.trim().length < 2} className="h-11 w-11 shrink-0 rounded-xl" aria-label="Envoyer"><Send className="h-4 w-4" /></Button>
          </form>
          <div className="shrink-0 border-t px-3 py-1.5 text-center text-[10px] text-muted-foreground">Pour les demandes liées à un compte, utilisez le canal d’assistance adapté.</div>
        </section>
      ) : (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(.75rem,env(safe-area-inset-right))] z-[2147483000]">
          <Button onClick={() => setOpen(true)} className="flex h-12 gap-2 rounded-full px-5 shadow-xl" aria-expanded={open} aria-label="Ouvrir l’assistant ElooGo">
            <MessageCircle className="h-5 w-5" />
            <span>Aide ElooGo</span>
          </Button>
        </div>
      )}
    </>,
    document.body,
  );
}
