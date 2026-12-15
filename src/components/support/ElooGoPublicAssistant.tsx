import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Check, ExternalLink, LoaderCircle, Send, Sparkles, X, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getPublicSupportMessages, startPublicSupportChat, sendPublicSupportMessage, closePublicSupportChat } from "@/lib/public-support-chat.functions";

type ChatItem = { id: string; role: "user" | "assistant"; text: string; links?: Array<{label:string;href:string}> };
type PublicMessage = { id: string; sender_type: "visitor" | "eloogo"; sender_id: string | null; sender_name?: string | null; body: string; created_at: string };
const TOKEN_KEY = "eloogo-public-support-token";
const PUBLIC_PATHS = new Set(["/", "/secteurs", "/fonctionnalites", "/tarifs", "/contact", "/assistance", "/securite", "/privacy", "/terms", "/partenaires", "/carrieres", "/telecharger-mobile", "/trust", "/status", "/developers/", "/a-propos"]);
const WELCOME: ChatItem = { id: "welcome", role: "assistant", text: "Bonjour et bienvenue sur ElooGo. Je suis votre assistant. Je peux vous présenter la plateforme, ses secteurs, ses fonctionnalités et vous guider dans vos démarches. Comment puis-je vous aider ?" };
const QUICK_QUESTIONS = ["Que propose ElooGo ?", "Quels secteurs sont disponibles ?", "Comment fonctionnent les tarifs ?", "Comment créer un espace ?"];

export function ElooGoPublicAssistant() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const qc = useQueryClient();
  const getMessages = useServerFn(getPublicSupportMessages);
  const startChat = useServerFn(startPublicSupportChat);
  const sendSupportMessage = useServerFn(sendPublicSupportMessage);
  const closeSupportChat = useServerFn(closePublicSupportChat);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [items, setItems] = useState<ChatItem[]>([WELCOME]);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [handoff, setHandoff] = useState(false);
  const [pendingHandoffMessage, setPendingHandoffMessage] = useState("");
  const [supportStarted, setSupportStarted] = useState(false);
  const [visitorName, setVisitorName] = useState("");
  const [visitorEmail, setVisitorEmail] = useState("");
  const [closing, setClosing] = useState(false);
  const messageList = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { setToken(sessionStorage.getItem(TOKEN_KEY)); } catch { /* Private browsing may disable storage. */ }
  }, []);

  const visible = PUBLIC_PATHS.has(pathname);

  const supportMessages = useQuery({
    queryKey: ["eloogo-public-support-messages", token],
    enabled: Boolean(token),
    refetchInterval: open ? 3500 : 15000,
    refetchIntervalInBackground: false,
    retry: 1,
    queryFn: () => getMessages({ data: { token: token! } }),
  });
  const conversation = supportMessages.data?.conversation as { status?: string; assigned_to?: string | null; assigned_department?: string | null } | undefined;
  const supportRows = (supportMessages.data?.messages ?? []) as PublicMessage[];
  const supportIsClosed = conversation?.status === "resolved";
  useEffect(() => { if (token && supportMessages.data?.conversation) setSupportStarted(supportMessages.data.conversation.status !== "resolved"); }, [token, supportMessages.data?.conversation?.status]);
  const agentJoined = Boolean(conversation?.assigned_to);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKeyDown); };
  }, [open]);

  useEffect(() => {
    if (open && messageList.current) messageList.current.scrollTo({ top: messageList.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [open, items, supportRows.length, handoff, supportStarted, busy]);

  useEffect(() => {
    const openAssistant = () => { if (visible) setOpen(true); };
    window.addEventListener("eloogo:open-assistant", openAssistant);
    return () => window.removeEventListener("eloogo:open-assistant", openAssistant);
  }, [visible]);

  async function askAssistant(question: string) {
    const userItem: ChatItem = { id: crypto.randomUUID(), role: "user", text: question };
    const history = items.slice(-20).map((item) => ({ role: item.role, content: item.text }));
    setItems((current) => [...current, userItem]);
    setBusy(true);
    try {
      const response = await fetch("/api/internal/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ context: "public_support", message: question, history }),
      });
      const result = await response.json() as { answer?: string; error?: string; requires_handoff?: boolean; links?: Array<{label:string;href:string}> };
      if (!response.ok) {
        if (result.error === "daily_quota_reached") {
          throw new Error(result.message || "La limite quotidienne de l’assistant est atteinte. Réessayez plus tard.");
        }
        throw new Error(result.error || "assistant_unavailable");
      }
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: result.answer || "Je n’ai pas pu formuler une réponse fiable. Je peux vous orienter vers notre équipe.", links: result.links }]);
      if (result.requires_handoff) { setHandoff(true); setPendingHandoffMessage(question); }
    } catch {
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "Je rencontre une difficulté temporaire pour répondre. Vous pouvez réessayer ou demander à être accompagné par notre équipe." }]);
    } finally { setBusy(false); setInput(""); }
  }

  async function requestHumanSupport() {
    if (busy) return;
    setBusy(true);
    try {
      const session = await startChat({ data: { token: token ?? undefined, name: visitorName.trim() || "Visiteur ElooGo", email: visitorEmail.trim() || undefined } });
      setToken(session.token);
      try { sessionStorage.setItem(TOKEN_KEY, session.token); } catch { /* Conversation remains active in memory. */ }
      if (pendingHandoffMessage.trim()) await sendSupportMessage({ data: { token: session.token, body: pendingHandoffMessage.trim() } });
      setSupportStarted(true);
      setHandoff(false);
      await qc.invalidateQueries({ queryKey: ["eloogo-public-support-messages", session.token] });
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "Votre demande a été transmise à l’équipe ElooGo. Les conseillers habilités ont été notifiés. Vous pouvez poursuivre ici ; un seul conseiller pourra prendre la conversation en charge." }]);
    } catch {
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "La mise en relation n’a pas pu être créée pour le moment. Réessayez dans quelques instants." }]);
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (question.length < 2 || busy) return;
    if (token && supportStarted && !supportIsClosed) {
      setBusy(true);
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "user", text: question }]);
      try {
        await sendSupportMessage({ data: { token, body: question } });
        await qc.invalidateQueries({ queryKey: ["eloogo-public-support-messages", token] });
        setInput("");
      } catch {
        setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "Votre message n’a pas pu être envoyé. Vérifiez votre connexion et réessayez." }]);
      } finally { setBusy(false); }
      return;
    }
    await askAssistant(question);
  }

  async function closeDiscussion() {
    if (!token || closing) return;
    setClosing(true);
    try {
      await closeSupportChat({ data: { token } });
      try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* Ignore unavailable storage. */ }
      setToken(null);
      setSupportStarted(false);
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "Cette discussion est clôturée. Vous pouvez continuer à poser vos questions à l’assistant ElooGo." }]);
      setHandoff(false);
    } catch {
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: "La clôture n’a pas pu être confirmée. Réessayez dans un instant." }]);
    } finally { setClosing(false); }
  }

  if (!visible || typeof document === "undefined") return null;

  return createPortal(
    <>
      {open ? (
        <section role="dialog" aria-modal="true" aria-label="Assistant ElooGo" className="fixed bottom-[calc(5.25rem_+_env(safe-area-inset-bottom))] right-3 z-[45] flex h-[min(70dvh,640px)] max-h-[calc(100dvh_-_7rem_-_env(safe-area-inset-bottom))] min-h-0 w-[min(420px,calc(100vw_-_1.5rem))] flex-col overflow-hidden rounded-3xl border bg-background shadow-[0_24px_80px_-24px_rgba(0,0,0,.45)] sm:bottom-24 sm:right-6 sm:h-[min(76dvh,680px)] sm:w-[min(92vw,440px)]">
          <header className="relative flex shrink-0 items-center gap-3 border-b bg-background px-4 pb-3 pt-3 sm:px-5">
            <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><Sparkles className="h-5 w-5" /><span className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-background bg-emerald-500" /></span>
            <div className="min-w-0 flex-1"><p className="font-semibold tracking-tight">ElooGo Intelligence</p><p className="mt-0.5 text-xs text-muted-foreground">{supportStarted && agentJoined ? "Un conseiller a rejoint la conversation" : supportStarted ? "Demande transmise à l’équipe ElooGo" : "Assistant officiel · Disponible pour vous aider"}</p></div>
            {supportStarted && !supportIsClosed && <Button type="button" variant="ghost" size="sm" onClick={() => void closeDiscussion()} disabled={closing} className="h-9 rounded-xl px-2 text-xs">{closing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}Clôturer</Button>}
            <button onClick={() => setOpen(false)} aria-label="Fermer l’assistant" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"><X className="h-5 w-5" /></button>
          </header>

          {supportStarted && <div className="flex shrink-0 items-center gap-2 border-b bg-muted/30 px-4 py-2.5 text-xs sm:px-5">
            <span className={agentJoined ? "h-2 w-2 rounded-full bg-emerald-500" : "h-2 w-2 rounded-full bg-amber-500 animate-pulse"} />
            <span className="min-w-0 flex-1">{supportIsClosed ? "Discussion clôturée" : agentJoined ? "Votre conseiller est en ligne" : "En attente de prise en charge par un conseiller"}</span>
            {agentJoined && <span className="font-medium text-emerald-700 dark:text-emerald-400">Pris en charge</span>}
          </div>}

          <div ref={messageList} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-muted/20 px-3 py-4 sm:px-5">
            {items.map((item) => <div key={item.id} className={item.role === "user" ? "flex animate-in fade-in slide-in-from-bottom-2 duration-300 justify-end" : "flex animate-in fade-in slide-in-from-bottom-2 duration-300 justify-start"}>
              <article className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm shadow-sm sm:max-w-[88%] ${item.role === "user" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background"}`}>
                {item.role === "assistant" && <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-primary"><Bot className="h-3.5 w-3.5" /> ElooGo Intelligence</p>}
                <p className="whitespace-pre-wrap break-words leading-6">{item.text}</p>
                {!!item.links?.length && <div className="mt-3 flex flex-wrap gap-2">{item.links.map((link) => <a key={link.href} href={link.href} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-primary transition hover:bg-primary/5">{link.label}<ExternalLink className="h-3 w-3" /></a>)}</div>}
              </article>
            </div>)}

            {supportStarted && supportRows.map((message) => <div key={message.id} className={message.sender_type === "visitor" ? "flex animate-in fade-in slide-in-from-bottom-2 duration-300 justify-end" : "flex animate-in fade-in slide-in-from-bottom-2 duration-300 justify-start"}>
              <article className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm shadow-sm sm:max-w-[88%] ${message.sender_type === "visitor" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background"}`}>
                {message.sender_type === "eloogo" && <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-primary"><Bot className="h-3.5 w-3.5" />{message.sender_name || "Équipe ElooGo"}</p>}
                <p className="whitespace-pre-wrap break-words leading-6">{message.body}</p>
                <time className="mt-1.5 block text-right text-[10px] opacity-60">{new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit"}).format(new Date(message.created_at))}</time>
              </article>
            </div>)}

            {busy && <div className="flex justify-start"><div className="flex items-center gap-2 rounded-2xl rounded-bl-md border bg-background px-4 py-3 text-xs text-muted-foreground shadow-sm"><span className="flex gap-1"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-.2s]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-.1s]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary" /></span>{supportStarted ? "Envoi du message…" : "ElooGo prépare une réponse…"}</div></div>}

            {handoff && !supportStarted && <div className="rounded-2xl border bg-background p-4 shadow-sm animate-in fade-in slide-in-from-bottom-2">
              <p className="text-sm font-semibold">Souhaitez-vous parler à un conseiller ElooGo ?</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">Votre demande sera transmise à l’équipe. Un seul conseiller pourra prendre la conversation en charge.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button type="button" onClick={() => void requestHumanSupport()} disabled={busy} className="min-h-11 rounded-xl"><Check className="mr-1.5 h-4 w-4" />Oui, me mettre en relation</Button>
                <Button type="button" variant="outline" onClick={() => { setHandoff(false); setItems((current) => [...current,{id:crypto.randomUUID(),role:"assistant",text:"Très bien. Je reste disponible pour vous renseigner sur ElooGo."}]); }} className="min-h-11 rounded-xl">Non, continuer</Button>
              </div>
              <div className="mt-3 grid gap-2 border-t pt-3 sm:grid-cols-2">
                <Input value={visitorName} onChange={(event)=>setVisitorName(event.target.value)} placeholder="Votre nom (facultatif)" maxLength={100} aria-label="Votre nom" />
                <Input value={visitorEmail} onChange={(event)=>setVisitorEmail(event.target.value)} placeholder="E-mail (facultatif)" type="email" maxLength={254} aria-label="Votre adresse e-mail" />
              </div>
            </div>}

            {supportStarted && supportMessages.isError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">La conversation ne peut pas être actualisée. Vérifiez votre connexion.</p>}
            {supportStarted && supportIsClosed && <div className="rounded-xl border bg-background p-3 text-sm"><p className="font-medium">Cette discussion est clôturée.</p><p className="mt-1 text-xs text-muted-foreground">Vous pouvez reprendre avec l’assistant et ouvrir une nouvelle demande si nécessaire.</p><Button type="button" variant="outline" size="sm" className="mt-3 rounded-xl" onClick={()=>{try{sessionStorage.removeItem(TOKEN_KEY);}catch{}setToken(null);setSupportStarted(false);setItems((current)=>[...current,{id:crypto.randomUUID(),role:"assistant",text:"La discussion précédente est terminée. Je reste disponible pour vos nouvelles questions."}]);}}>Continuer avec l’assistant</Button></div>}
            {items.length === 1 && !supportStarted && <div className="flex flex-wrap gap-2">{QUICK_QUESTIONS.map((question) => <button key={question} onClick={() => void askAssistant(question)} disabled={busy} className="min-h-9 rounded-full border bg-background px-3 py-2 text-left text-xs transition hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50">{question}</button>)}</div>}
          </div>

          <form onSubmit={submit} className="flex shrink-0 items-end gap-2 border-t bg-background px-3 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-4">
            <textarea value={input} onChange={(event)=>setInput(event.target.value)} placeholder={supportStarted && !supportIsClosed ? "Écrire à l’équipe ElooGo…" : "Posez votre question à ElooGo…"} maxLength={2000} rows={1} aria-label="Votre message" className="max-h-32 min-h-11 min-w-0 flex-1 resize-y rounded-2xl border bg-muted/30 px-4 py-3 text-sm leading-5 outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/15" disabled={busy || (supportStarted && supportIsClosed)} />
            <Button type="submit" size="icon" disabled={busy || input.trim().length < 2 || (supportStarted && supportIsClosed)} className="h-11 w-11 shrink-0 rounded-2xl shadow-sm" aria-label="Envoyer"><Send className="h-4 w-4" /></Button>
          </form>
          <div className="flex shrink-0 items-center justify-center gap-2 border-t bg-background px-3 py-2 text-[10px] text-muted-foreground"><span>Les informations privées restent protégées.</span><span aria-hidden="true">·</span><a href="/intelligence" className="font-semibold text-primary underline-offset-2 hover:underline">Ouvrir le chat complet</a></div>
        </section>
      ) : (
        <div className="fixed bottom-[calc(5.25rem_+_env(safe-area-inset-bottom))] right-3 z-[45] sm:bottom-6 sm:right-6">
          <Button onClick={() => setOpen(true)} className="group flex h-12 gap-2 rounded-full px-4 text-sm shadow-xl transition duration-300 hover:-translate-y-1 hover:shadow-2xl" aria-expanded={open} aria-label="Ouvrir ElooGo Intelligence">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-foreground/15 transition group-hover:rotate-6"><Sparkles className="h-5 w-5" /></span><span>IA ElooGo</span>
          </Button>
        </div>
      )}
    </>,
    document.body,
  );
}
