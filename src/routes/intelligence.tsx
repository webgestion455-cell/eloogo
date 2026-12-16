import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Bot, ChevronDown, CirclePlus, Menu, Send, ShieldCheck, Sparkles, UserRound, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type AssistantContext = "general" | "marketplace" | "dashboard" | "live_chat";
type Product = { id: string; title: string; price_minor: number; currency?: string; store?: string | null; product_url: string; store_url?: string | null; variant?: string | null };
type AssistantResult = { assistant?: string; answer?: string; error?: string; generation_provider?: string; model?: string | null; products?: Product[]; total_events_available?: number; events_truncated?: boolean; period_days?: number };
type ChatMessage = { id: string; role: "user" | "assistant"; content: string; result?: AssistantResult };
type ChatThread = { id: string; title: string; context: AssistantContext; tenantId: string; messages: ChatMessage[]; updatedAt: string };
const CONTEXTS: Array<{value:AssistantContext;label:string;description:string}> = [
  { value:"general", label:"Assistant général", description:"Questions, réflexion et accompagnement" },
  { value:"marketplace", label:"Marketplace", description:"Recherche dans le catalogue publié" },
  { value:"dashboard", label:"Analyse & audit", description:"Analyse des événements autorisés" },
  { value:"live_chat", label:"ElooGo Live", description:"Assistance métier de votre espace" },
];

export const Route = createFileRoute("/intelligence")({ component: IntelligencePage });

function IntelligencePage() {
  const [context, setContext] = useState<AssistantContext>("general");
  const [tenantId, setTenantId] = useState("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "end" });
  }, [messages, busy]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const syncHeight = () => document.documentElement.style.setProperty("--eloogo-visual-height", `${Math.round(viewport?.height ?? window.innerHeight)}px`);
    syncHeight();
    viewport?.addEventListener("resize", syncHeight);
    viewport?.addEventListener("scroll", syncHeight);
    window.addEventListener("resize", syncHeight);
    return () => {
      viewport?.removeEventListener("resize", syncHeight);
      viewport?.removeEventListener("scroll", syncHeight);
      window.removeEventListener("resize", syncHeight);
      document.documentElement.style.removeProperty("--eloogo-visual-height");
    };
  }, []);

  function newChat() { setMessages([]); setActiveThreadId(null); setQuestion(""); setError(""); inputRef.current?.focus(); }
  function openThread(thread: ChatThread) { setActiveThreadId(thread.id); setContext(thread.context); setTenantId(thread.tenantId); setMessages(thread.messages); setQuestion(""); setError(""); setSidebarOpen(false); }
  function changeContext(value: AssistantContext) {
    if (value === context) return;
    setContext(value); setMessages([]); setActiveThreadId(null); setError(""); setSettingsOpen(false);
    if (value !== "dashboard" && value !== "live_chat") setTenantId("");
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const prompt = question.trim();
    if (!prompt || busy) return;
    setBusy(true); setError(""); setQuestion("");
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: "user", content: prompt };
    const nextMessages = [...messages, userMessage];
    const threadId = activeThreadId ?? crypto.randomUUID();
    setActiveThreadId(threadId);
    setMessages(nextMessages);
    setThreads((current) => { const existing = current.find((thread) => thread.id === threadId); const thread: ChatThread = { id: threadId, title: existing?.title ?? prompt.slice(0, 56), context, tenantId, messages: nextMessages, updatedAt: new Date().toISOString() }; return [thread, ...current.filter((item) => item.id !== threadId)].slice(0, 12); });
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if ((context === "dashboard" || context === "live_chat") && !accessToken) throw new Error("Connectez-vous à votre compte ElooGo pour utiliser cet espace.");
      if ((context === "dashboard" || context === "live_chat") && !tenantId.trim()) throw new Error("Renseignez l’identifiant de votre espace entreprise.");
      const history = messages.slice(-20).map((item) => ({ role: item.role, content: item.content }));
      const response = await fetch("/api/internal/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(accessToken ? { Authorization: "Bearer " + accessToken } : {}) },
        body: JSON.stringify({ context, message: prompt, history, ...(tenantId.trim() ? { tenantId: tenantId.trim() } : {}) }),
        credentials: "same-origin",
      });
      const payload = await response.json() as AssistantResult;
      if (!response.ok) {
        const messagesByCode: Record<string,string> = {
          unauthorized:"Votre session a expiré. Reconnectez-vous à ElooGo.",
          forbidden:"Votre compte ne dispose pas des autorisations nécessaires pour ces données.",
          intelligence_engine_unavailable:"Le moteur d’analyse ElooGo est momentanément indisponible.",
          audit_data_unavailable:"Les journaux de cet espace ne sont pas disponibles actuellement.",
          daily_quota_reached:"La limite quotidienne de l’assistant est atteinte. Réessayez demain.",
          tenant_required:"Sélectionnez un espace entreprise pour continuer.",
          tenant_unavailable:"Cet espace entreprise n’est pas disponible.",
        };
        throw new Error(messagesByCode[payload.error ?? ""] ?? "La réponse n’a pas pu être générée. Réessayez.");
      }
      const assistantMessage: ChatMessage = { id: crypto.randomUUID(), role:"assistant", content:payload.answer ?? "Je n’ai pas reçu de réponse exploitable.", result:payload };
      const updatedMessages = [...nextMessages, assistantMessage];
      setMessages(updatedMessages);
      setThreads((threadsCurrent) => threadsCurrent.map((thread) => thread.id === threadId ? { ...thread, messages: updatedMessages, updatedAt: new Date().toISOString() } : thread));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Une erreur est survenue.");
    } finally { setBusy(false); inputRef.current?.focus(); }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submit(); }
  }
  const formatPrice = (minor:number,currency?:string) => new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(minor) + " " + (currency === "XOF" || !currency ? "FCFA" : currency);
  const activeContext = CONTEXTS.find((item)=>item.value===context)!;
  const suggestions = context === "marketplace"
    ? ["Trouve des produits populaires","Cherche un article à moins de 25 000 FCFA","Quelles boutiques proposent des produits vérifiés ?"]
    : context === "dashboard" ? ["Résume les événements récents","Repère les anomalies à examiner","Analyse les erreurs API de la période"]
    : context === "live_chat" ? ["Comment configurer mon espace ?","Aide-moi à comprendre ElooGo Live","Comment gérer les conversations clients ?"]
    : ["Présente-moi ElooGo et ses possibilités","Aide-moi à structurer une idée","Explique-moi un sujet en détail"];

  return (
    <main className="relative flex h-[var(--eloogo-visual-height,100dvh)] min-h-0 w-full overflow-hidden bg-background text-foreground">
      {sidebarOpen && <button aria-label="Fermer le panneau" onClick={()=>setSidebarOpen(false)} className="fixed inset-0 z-30 bg-black/35 md:hidden"/>}
      <aside className={`absolute inset-y-0 left-0 z-40 flex w-[min(86vw,300px)] flex-col border-r bg-muted/35 p-3 transition-transform duration-300 md:relative md:z-0 md:w-64 md:translate-x-0 ${sidebarOpen?"translate-x-0":"-translate-x-full md:translate-x-0"}`}>
        <div className="flex items-center justify-between px-2 py-2">
          <a href="/" className="flex items-center gap-2 font-semibold tracking-tight"><span className="grid h-8 w-8 place-items-center rounded-xl bg-white text-neutral-950 border border-neutral-200"><Sparkles className="h-4 w-4"/></span>ElooGo</a>
          <button onClick={()=>setSidebarOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted md:hidden" aria-label="Fermer"><X className="h-4 w-4"/></button>
        </div>
        <button onClick={newChat} className="mt-4 flex min-h-11 items-center gap-2 rounded-xl border bg-background px-3 text-sm font-medium shadow-sm transition hover:border-neutral-300 hover:bg-muted"><CirclePlus className="h-4 w-4"/>Nouvelle conversation</button>
        <div className="mt-6 px-2 text-[11px] font-semibold uppercase tracking-[.14em] text-muted-foreground">Espace actif</div>
        <div className="mt-2 rounded-xl border bg-background p-3">
          <p className="text-sm font-semibold">{activeContext.label}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{activeContext.description}</p>
          <button onClick={()=>setSettingsOpen(!settingsOpen)} className="mt-3 flex min-h-9 w-full items-center justify-between rounded-lg bg-muted/70 px-2.5 text-xs font-medium hover:bg-muted">Changer d’espace <ChevronDown className={`h-4 w-4 transition ${settingsOpen?"rotate-180":""}`}/></button>
          {settingsOpen && <div className="mt-2 grid gap-1">{CONTEXTS.map((item)=><button key={item.value} onClick={()=>changeContext(item.value)} className={`rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-muted ${context===item.value?"bg-neutral-100 font-semibold text-neutral-900":""}`}>{item.label}</button>)}</div>}
        </div>
        {threads.length > 0 && <div className="mt-6 min-h-0 flex-1 overflow-y-auto"><div className="px-2 text-[11px] font-semibold uppercase tracking-[.14em] text-muted-foreground">Historique récent</div><div className="mt-2 grid gap-1">{threads.map((thread)=><button key={thread.id} onClick={()=>openThread(thread)} className={"rounded-xl px-3 py-2.5 text-left transition hover:bg-muted " + (activeThreadId===thread.id?"bg-white text-neutral-900 border border-neutral-200":"")}><span className="block truncate text-xs font-medium">{thread.title}</span><span className="mt-1 block truncate text-[10px] text-muted-foreground">{CONTEXTS.find((item)=>item.value===thread.context)?.label}</span></button>)}</div></div>}
        <div className="mt-auto space-y-3 p-2">
          <div className="flex items-start gap-2 rounded-xl border bg-background p-3"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/><p className="text-[11px] leading-5 text-muted-foreground">Les données privées d’entreprise restent protégées par les droits de votre espace.</p></div>
          <a href="/" className="block rounded-lg px-2 py-2 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground">Retour à ElooGo</a>
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="z-10 flex h-14 shrink-0 items-center justify-between border-b bg-background/90 px-3 backdrop-blur-xl sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button onClick={()=>setSidebarOpen(true)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted md:hidden" aria-label="Ouvrir le panneau"><Menu className="h-4 w-4"/></button>
            <div className="min-w-0"><p className="truncate text-sm font-semibold">ElooGo Intelligence</p><p className="truncate text-[11px] text-muted-foreground">{activeContext.label}</p></div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button onClick={newChat} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"><CirclePlus className="h-4 w-4"/><span className="hidden sm:inline">Nouvelle conversation</span></button>
            <a href="/" aria-label="Fermer ElooGo Intelligence" title="Retour à ElooGo" className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"><X className="h-4 w-4"/></a>
          </div>
        </header>

        {(context==="dashboard" || context==="live_chat") && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2 sm:px-5">
          <label htmlFor="ai-tenant" className="text-xs font-medium text-muted-foreground">Espace entreprise</label>
          <input id="ai-tenant" value={tenantId} onChange={(event)=>setTenantId(event.target.value)} placeholder="Identifiant de l’espace" className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 text-xs outline-none focus:border-neutral-400"/>
          {context==="dashboard" && <span className="text-[10px] text-muted-foreground">Permission audit.view requise</span>}
        </div>}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {messages.length===0 ? <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-center px-4 py-10 sm:px-8">
            <div className="mx-auto w-full max-w-3xl">
              <div className="mb-6 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-neutral-900 border border-neutral-200"><Sparkles className="h-6 w-6"/></span><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-neutral-900">ElooGo Intelligence</p><h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Que souhaitez-vous explorer ?</h1></div></div>
              <p className="max-w-2xl text-sm leading-6 text-muted-foreground">Échangez naturellement avec votre assistant. Il peut vous aider à comprendre, analyser et rechercher dans les données accessibles à votre espace.</p>
              <div className="mt-8 grid gap-2 sm:grid-cols-2">{suggestions.map((suggestion)=><button key={suggestion} onClick={()=>{setQuestion(suggestion);inputRef.current?.focus();}} className="group flex min-h-14 items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 text-left text-sm transition hover:-translate-y-0.5 hover:border-neutral-300 hover:shadow-md"><span>{suggestion}</span><Send className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-neutral-900"/></button>)}</div>
            </div>
          </div> : <div className="mx-auto w-full max-w-4xl space-y-7 px-3 py-6 sm:px-8 sm:py-9">
            {messages.map((message)=><article key={message.id} className={`flex animate-in fade-in slide-in-from-bottom-2 duration-300 gap-3 sm:gap-4 ${message.role==="user"?"justify-end":"justify-start"}`}>
              {message.role==="assistant" && <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white text-neutral-900 border border-neutral-200"><Bot className="h-4 w-4"/></span>}
              <div className={`min-w-0 max-w-[min(92%,760px)] ${message.role==="user"?"rounded-3xl rounded-br-lg bg-muted px-4 py-3 sm:px-5":"flex-1"}`}>
                {message.role==="assistant" && <p className="mb-2 text-xs font-semibold text-neutral-900">ElooGo Intelligence</p>}
                <p className="whitespace-pre-wrap break-words text-sm leading-7">{message.content}</p>
                {message.result?.generation_provider && <p className="mt-3 text-[10px] text-muted-foreground">{message.result.generation_provider==="gemini"?"Gemini · ElooGo Intelligence":"Réponse fondée sur les informations disponibles"}</p>}
                {!!message.result?.products?.length && <div className="mt-4 grid gap-3 sm:grid-cols-2">{message.result.products.map((product)=><div key={product.id} className="rounded-2xl border bg-card p-4 transition hover:shadow-sm"><p className="font-medium">{product.title}</p><p className="mt-1 text-sm font-semibold text-neutral-900">{formatPrice(product.price_minor,product.currency)}</p>{product.store&&<p className="mt-1 text-xs text-muted-foreground">{product.store}</p>}<div className="mt-3 flex flex-wrap gap-3"><a href={product.product_url} className="text-xs font-semibold text-neutral-900 underline underline-offset-4">Voir le produit</a>{product.store_url&&<a href={product.store_url} className="text-xs text-muted-foreground underline underline-offset-4">Voir la boutique</a>}</div></div>)}</div>}
                {typeof message.result?.total_events_available==="number"&&<p className="mt-3 text-xs text-muted-foreground">{message.result.total_events_available} événements consultables{message.result.period_days? ` sur ${message.result.period_days} jours`:""}{message.result.events_truncated?" · échantillon limité pour préserver les performances":""}.</p>}
              </div>
              {message.role==="user"&&<span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><UserRound className="h-4 w-4"/></span>}
            </article>)}
            {busy&&<div className="flex items-start gap-3"><span className="grid h-8 w-8 place-items-center rounded-xl bg-white text-neutral-900 border border-neutral-200"><Bot className="h-4 w-4"/></span><div className="rounded-2xl border bg-card px-4 py-3"><div className="flex items-center gap-1.5"><span className="h-2 w-2 animate-bounce rounded-full bg-neutral-500 [animation-delay:-.2s]"/><span className="h-2 w-2 animate-bounce rounded-full bg-neutral-500 [animation-delay:-.1s]"/><span className="h-2 w-2 animate-bounce rounded-full bg-neutral-500"/></div><p className="mt-1 text-[11px] text-muted-foreground">ElooGo réfléchit…</p></div></div>}
            <div ref={endRef}/>
          </div>}
        </div>

        <div className="shrink-0 border-t bg-background/95 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:px-6 sm:pt-4">
          <div className="mx-auto max-w-4xl">
            {error&&<div role="alert" className="mb-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{error}</div>}
            <form onSubmit={(event)=>void submit(event)} className="relative rounded-3xl border bg-card p-2 shadow-[0_8px_32px_-20px_rgba(0,0,0,.35)] transition focus-within:border-neutral-300 focus-within:shadow-[0_8px_36px_-18px_rgba(0,0,0,.10)]">
              <textarea ref={inputRef} value={question} onChange={(event)=>setQuestion(event.target.value)} onKeyDown={onKeyDown} placeholder="Écrivez votre message à ElooGo Intelligence…" rows={1} maxLength={2000} className="max-h-40 min-h-12 w-full resize-y bg-transparent px-3 py-3 text-sm leading-6 outline-none placeholder:text-muted-foreground"/>
              <div className="flex items-center justify-between gap-2 px-1 pb-1">
                <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5 shrink-0"/>Réponses selon les données et autorisations disponibles</span>
                <button type="submit" disabled={busy||!question.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white text-neutral-950 border border-neutral-200 shadow-sm transition hover:scale-[1.03] hover:shadow-md disabled:cursor-not-allowed disabled:opacity-40" aria-label="Envoyer"><Send className="h-4 w-4"/></button>
              </div>
            </form>
            <p className="mt-2 text-center text-[10px] text-muted-foreground">ElooGo Intelligence peut se tromper. Vérifiez les informations importantes.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
