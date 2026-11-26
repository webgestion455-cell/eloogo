import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, BellOff, Loader2, MessageCircle, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SupportMessageCard } from "@/components/support/SupportMessageCard";
import { Input } from "@/components/ui/input";
import { disablePublicSupportPush, getPublicSupportMessages, getPublicSupportPushStatus, savePublicSupportPushSubscription, sendPublicSupportMessage, startPublicSupportChat } from "@/lib/public-support-chat.functions";

type PublicSupportMessage = { id: string; sender_type: "visitor" | "eloogo"; sender_id: string | null; sender_name?: string | null; sender_avatar_url?: string | null; body: string; created_at: string };
const TOKEN_KEY = "eloogo-public-support-token";
function base64UrlToBytes(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}
export function PublicSupportChatWidget() {
  const qc = useQueryClient();
  const startChat = useServerFn(startPublicSupportChat);
  const getMessages = useServerFn(getPublicSupportMessages);
  const sendMessage = useServerFn(sendPublicSupportMessage);
  const getPushStatus = useServerFn(getPublicSupportPushStatus);
  const savePushSubscription = useServerFn(savePublicSupportPushSubscription);
  const disablePushSubscription = useServerFn(disablePublicSupportPush);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setToken(localStorage.getItem(TOKEN_KEY));

    } catch { /* Browser storage can be disabled. */ }
  }, []);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const openAssistant = () => setOpen(true);
    window.addEventListener("eloogo:open-assistant", openAssistant);
    if (new URLSearchParams(window.location.search).get("supportChat") === "1") setOpen(true);
    return () => window.removeEventListener("eloogo:open-assistant", openAssistant);
  }, []);
  const messages = useQuery({
    queryKey: ["eloogo-public-support-messages", token],
    enabled: Boolean(token),
    refetchInterval: open ? 4000 : 15000,
    refetchIntervalInBackground: false,
    queryFn: () => getMessages({ data: { token: token! } }),
    retry: 1,
  });
  useEffect(() => {
    if (!token || !("Notification" in window) || Notification.permission !== "granted" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setNotifications(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration("/") ?? await navigator.serviceWorker.register("/eloogo-sw.js");
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) { if (active) setNotifications(false); return; }
        const status = await getPushStatus({ data: { token } });
        if (active) setNotifications(Boolean(status.enabled));
      } catch { if (active) setNotifications(false); }
    })();
    return () => { active = false; };
  }, [token]);
  useEffect(() => { if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [open, messages.data?.messages.length]);
  async function toggleNotifications() {
    if (!token) return toast.error("Commencez une discussion pour activer les notifications.");
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (!notifications) {
        if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
          throw new Error("Les notifications push ne sont pas prises en charge par ce navigateur.");
        }
        if (Notification.permission === "denied") throw new Error("Les notifications sont bloquées dans les réglages du navigateur.");
        const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        if (permission !== "granted") throw new Error("Autorisez les notifications dans votre navigateur.");
        const registration = await navigator.serviceWorker.getRegistration("/") ?? await navigator.serviceWorker.register("/eloogo-sw.js");
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          const supabaseUrl = import.meta.env["VITE_SUPABASE_URL"] || "";
          const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || "";
          if (!supabaseUrl || !publishableKey) throw new Error("Configuration des notifications indisponible.");
          const response = await fetch(supabaseUrl + "/functions/v1/eloogo-notification-dispatch?publicKey=1", { headers: { apikey: publishableKey } });
          if (!response.ok) throw new Error("Impossible de préparer les notifications. Réessayez.");
          const result = await response.json() as { publicKey?: string };
          if (!result.publicKey) throw new Error("La clé de notification est indisponible.");
          subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(result.publicKey) });
        }
        await savePushSubscription({ data: { token, subscription: subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } } } });
        setNotifications(true);
        toast.success("Notifications push activées pour les réponses du support ElooGo.");
      } else {
        await disablePushSubscription({ data: { token } });
        setNotifications(false);
        toast.success("Notifications push désactivées pour cette discussion.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de modifier les notifications.");
    } finally { setPushBusy(false); }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    if (!token) {
      if (name.trim().length < 2) return toast.error("Indiquez votre nom pour commencer.");
      setSending(true);
      try {
        const session = await startChat({ data: { name: name.trim(), email: email.trim() || undefined } });
        setToken(session.token);
        try { localStorage.setItem(TOKEN_KEY, session.token); } catch { /* Session remains in memory. */ }
        await sendMessage({ data: { token: session.token, body: text } });
        setBody("");
        await qc.invalidateQueries({ queryKey: ["eloogo-public-support-messages", session.token] });
      } catch { toast.error("Le message n’a pas pu être envoyé. Réessayez."); }
      finally { setSending(false); }
      return;
    }
    setSending(true);
    try {
      await sendMessage({ data: { token, body: text } });
      setBody("");
      await qc.invalidateQueries({ queryKey: ["eloogo-public-support-messages", token] });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(message.includes("rate_limited") ? "Trop de messages. Patientez une minute." : message.includes("resolved") ? "Cette discussion est clôturée. Actualisez pour en ouvrir une nouvelle." : "Le message n’a pas pu être envoyé. Réessayez.");
    } finally { setSending(false); }
  }
  const rows = (messages.data?.messages ?? []) as PublicSupportMessage[];
  const conversation = messages.data?.conversation;
  return <div className="pointer-events-none fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-3 z-[1100] sm:bottom-5 sm:right-5">
    {open && <section aria-label="Discussion avec le support ElooGo" className="pointer-events-auto fixed inset-0 z-[1101] flex h-[100dvh] w-screen flex-col overflow-hidden bg-background shadow-2xl animate-rise sm:inset-auto sm:bottom-20 sm:right-5 sm:h-[min(78dvh,650px)] sm:w-[min(94vw,410px)] sm:rounded-2xl sm:border">
      <header className="flex shrink-0 items-center gap-3 bg-sidebar px-4 py-3 text-sidebar-foreground">
        <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl"><svg viewBox="0 0 48 48" aria-hidden="true" className="h-full w-full"><rect width="48" height="48" rx="12" fill="#f1f5f9"/><path d="M14 17h20M14 24h14M14 31h10" stroke="#475569" strokeWidth="3" strokeLinecap="round"/></svg></span>
        <div className="min-w-0 flex-1"><p className="font-semibold">Support ElooGo</p><p className="text-xs text-sidebar-foreground/70">Réponse de notre équipe</p></div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Fermer la discussion" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-sidebar-accent"><X className="h-4 w-4"/></button>
      </header>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2 sm:px-4">
        <span className="text-xs text-muted-foreground">{notifications ? "Notifications activées sur ce navigateur" : "Notifications push des réponses, même lorsque vous quittez le site"}</span>
        <Button type="button" variant="outline" size="sm" className="min-h-9 rounded-full" disabled={pushBusy || !token} aria-pressed={notifications} onClick={() => void toggleNotifications()}>{pushBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin"/> : notifications ? <BellOff className="mr-1.5 h-3.5 w-3.5"/> : <Bell className="mr-1.5 h-3.5 w-3.5"/>}{notifications ? "Désactiver" : "Activer"}</Button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3 sm:p-4">
        {!token && <form onSubmit={submit} className="space-y-3 rounded-xl border bg-background p-4 shadow-sm">
          <div className="space-y-1">
            <p className="text-sm font-semibold">Comment pouvons-nous vous aider ?</p>
            <p className="text-xs leading-relaxed text-muted-foreground">Présentez votre demande. Notre équipe ElooGo vous répondra directement dans cette discussion.</p>
          </div>
          <div className="grid gap-2">
            <Input value={name} onChange={e=>setName(e.target.value)} placeholder="Votre nom *" maxLength={100} aria-label="Votre nom" autoComplete="name" required />
            <Input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Votre e-mail (facultatif)" maxLength={254} aria-label="Votre e-mail" autoComplete="email" />
            <textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={4000} rows={4} aria-label="Votre message au support" placeholder="Écrivez votre message ici…" required className="min-h-28 w-full min-w-0 resize-y rounded-xl border bg-background px-3 py-2.5 text-sm leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">{body.length}/4 000 caractères</span>
              <Button type="submit" className="min-h-11 shrink-0 rounded-xl px-5" disabled={sending || starting || name.trim().length<2 || !body.trim()}>{sending || starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Send className="mr-2 h-4 w-4"/>}Envoyer mon message</Button>
            </div>
          </div>
        </form>}
        {messages.isError && token && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Impossible de charger les messages. Réessayez.</p>}
        {rows.map(message => <SupportMessageCard
          key={message.id}
          senderType={message.sender_type}
          senderId={message.sender_id ?? ""}
          body={message.body}
          createdAt={message.created_at}
          businessName="ElooGo"
          visitorName={conversation?.visitor_name || name.trim() || "Vous"}
          agent={message.sender_type === "eloogo" ? {
            user_id: message.sender_id ?? "eloogo-support",
            display_name: message.sender_name || "Équipe support ElooGo",
            avatar_url: message.sender_avatar_url ?? null,
          } : undefined}
        />)}
        {conversation?.status === "resolved" && <div className="space-y-2 rounded-xl border bg-background p-3 text-sm"><p>Cette demande est clôturée.</p><Button type="button" size="sm" className="w-full" onClick={() => { setToken(null); setName(""); setEmail(""); try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be unavailable. */ } }}>Commencer une nouvelle discussion</Button></div>}
        <div ref={bottomRef}/>
      </div>
      {token && conversation?.status !== "resolved" && <form onSubmit={submit} className="flex shrink-0 items-end gap-2 border-t bg-background p-3"><textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={4000} rows={2} aria-label="Votre message au support" placeholder="Écrivez votre message…" className="min-h-11 max-h-28 min-w-0 flex-1 resize-y rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"/><Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-xl" disabled={sending || !body.trim()} aria-label="Envoyer le message">{sending ? <Loader2 className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>}</Button></form>}
    </section>}
    {!open && <Button type="button" onClick={()=>setOpen(true)} className="pointer-events-auto h-14 w-14 rounded-full shadow-xl" aria-label="Contacter le support ElooGo"><MessageCircle className="h-6 w-6"/></Button>}
  </div>;
}
