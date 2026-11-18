import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Send, X, Loader2, Headset, Paperclip, FileImage, FileText, BellRing, BellOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MessageBody } from "@/components/messaging/MessageBody";
import { formatMessageDate } from "@/lib/message-date";
import { Input } from "@/components/ui/input";
import { createPublicChatMediaUpload, getPublicChatConfig, getPublicChatMessages, sendPublicChatAttachment, sendPublicChatMessage, startPublicChat, savePublicChatPushSubscription, getPublicChatPushStatus, disablePublicChatPush } from "@/lib/customer-chat.functions";
import { supabase } from "@/integrations/supabase/client";

function base64UrlToBytes(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

type PublicMessage = { id: string; sender_type: "member" | "visitor"; senderName?: string | null; body: string; displayBody?: string; attachmentUrl?: string | null; attachmentName?: string | null; attachmentMimeType?: string | null; created_at: string; edited_at: string | null; deleted_at: string | null };

export function PublicCustomerChatWidget({ slug, mode = "widget" }: { slug: string; mode?: "widget" | "page" }) {
  const qc = useQueryClient();
  const getConfig = useServerFn(getPublicChatConfig);
  const startSession = useServerFn(startPublicChat);
  const getPushStatus = useServerFn(getPublicChatPushStatus);
  const getMessages = useServerFn(getPublicChatMessages);
  const sendMessage = useServerFn(sendPublicChatMessage);
  const createAttachmentUpload = useServerFn(createPublicChatMediaUpload);
  const sendAttachment = useServerFn(sendPublicChatAttachment);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pageSessionStarted = useRef<string | null>(null);

  const config = useQuery({
    queryKey: ["public-customer-chat-config", slug],
    queryFn: () => getConfig({ data: { slug } }),
    staleTime: 60000,
    retry: 1,
  });

  useEffect(() => {
    setToken(null);
    let stored: string | null = null;
    try { stored = localStorage.getItem(`eloogo-chat-session:${slug}`); } catch { /* Storage may be blocked. */ }
    if (!stored) {
      try { stored = sessionStorage.getItem(`eloogo-chat-session:${slug}`); } catch { /* Storage may be blocked. */ }
    }
    if (stored) setToken(stored);
    setSessionReady(true);
  }, [slug]);

  useEffect(() => {
    if (!token || !sessionReady || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushEnabled(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration("/") ?? await navigator.serviceWorker.register("/eloogo-sw.js");
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription || !( "Notification" in window) || Notification.permission !== "granted") {
          if (active) setPushEnabled(false);
          return;
        }
        const status = await getPushStatus({ data: { slug, token } });
        if (active) setPushEnabled(Boolean(status.enabled));
      } catch {
        if (active) setPushEnabled(false);
      }
    })();
    return () => { active = false; };
  }, [token, sessionReady, slug]);

  const messages = useQuery({
    queryKey: ["public-customer-chat-messages", slug, token],
    enabled: Boolean(token) && sessionReady,
    refetchInterval: open ? 4000 : 15000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const result = await getMessages({ data: { slug, token: token! } });
      return result.messages as PublicMessage[];
    },
    retry: 1,
  });

  useEffect(() => {
    if (!open || !token || !sessionReady) return;
    messagesEndRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "end" });
  }, [open, token, sessionReady, messages.data?.length]);

  async function ensureSession() {
    if (starting) return null;
    setStarting(true);
    try {
      let storedToken = token;
      if (!storedToken) {
        try { storedToken = localStorage.getItem(`eloogo-chat-session:${slug}`); } catch { /* Fall back to session storage. */ }
        if (!storedToken) {
          try { storedToken = sessionStorage.getItem(`eloogo-chat-session:${slug}`); } catch { /* Storage may be blocked. */ }
        }
      }
      const session = await startSession({
        data: {
          slug,
          token: storedToken ?? undefined,
          name: name.trim() || undefined,
          email: email.trim() || undefined,
        },
      });
      setToken(session.token);
      setName(session.displayName || name);
      try {
        localStorage.setItem(`eloogo-chat-session:${slug}`, session.token);
        sessionStorage.setItem(`eloogo-chat-session:${slug}`, session.token);
      } catch { /* Session remains usable in memory if browser storage is unavailable. */ }
      setSessionReady(true);
      return session;
    } catch {
      toast.error("Le chat est momentanément indisponible. Réessayez dans un instant.");
      return null;
    } finally {
      setStarting(false);
    }
  }

  async function enablePublicChatPush() {
    if (!token || pushBusy) return;
    setPushBusy(true);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("Les notifications push ne sont pas prises en charge par ce navigateur.");
      }
      if (Notification.permission === "denied") {
        throw new Error("Les notifications sont bloquées dans les réglages du navigateur.");
      }
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Autorisez les notifications pour recevoir les réponses de l’entreprise.");
      const registration = await navigator.serviceWorker.register("/eloogo-sw.js");
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const supabaseUrl = import.meta.env["VITE_SUPABASE_URL"] || "";
        const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || "";
        if (!supabaseUrl || !publishableKey) throw new Error("Configuration des notifications indisponible.");
        const response = await fetch(`${supabaseUrl}/functions/v1/eloogo-notification-dispatch?publicKey=1`, {
          headers: { apikey: publishableKey },
        });
        if (!response.ok) throw new Error("Impossible de préparer les notifications. Réessayez.");
        const result = await response.json() as { publicKey?: string };
        if (!result.publicKey) throw new Error("La clé de notification est indisponible.");
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(result.publicKey),
        });
      }
      await savePublicChatPushSubscription({
        data: {
          slug,
          token,
          subscription: subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } },
        },
      });
      setPushEnabled(true);
      toast.success("Notifications activées : vous serez averti(e) quand l’entreprise répondra.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’activer les notifications.");
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePublicChatNotifications() {
    if (!token || pushBusy) return;
    setPushBusy(true);
    try {
      await disablePublicChatPush({ data: { slug, token } });
      const registration = await navigator.serviceWorker?.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
      setPushEnabled(false);
      toast.success("Notifications désactivées pour cette discussion.");
    } catch {
      toast.error("Impossible de désactiver les notifications. Réessayez.");
    } finally {
      setPushBusy(false);
    }
  }

  async function openChat() {
    setOpen(true);
    // When the business requires a name, let the visitor enter it before creating a session.
    if (config.data?.requireName && name.trim().length < 2) return;
    await ensureSession();
  }

  useEffect(() => {
    if (mode === "page" && config.data?.enabled && sessionReady && pageSessionStarted.current !== slug) {
      pageSessionStarted.current = slug;
      setOpen(true);
      void ensureSession();
    }
  }, [mode, config.data?.enabled, sessionReady, slug, ensureSession]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if ((!text && !attachmentFile) || sending) return;
    if (text.length > 2000) return toast.error("Le message ne peut pas dépasser 2 000 caractères.");
    if (attachmentFile && attachmentFile.size > 5 * 1024 * 1024) return toast.error("La pièce jointe ne peut pas dépasser 5 Mo.");
    if (attachmentFile && !["image/jpeg", "image/png", "image/webp", "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/plain", "text/csv"].includes(attachmentFile.type)) {
      return toast.error("Format non pris en charge. Choisissez une image ou un document PDF, Word, Excel, PowerPoint, TXT ou CSV.");
    }
    if (config.data?.requireName && name.trim().length < 2) {
      toast.error("Indiquez votre nom pour commencer la discussion.");
      return;
    }
    setSending(true);
    try {
      const session = token ? null : await ensureSession();
      const activeToken = session?.token ?? token;
      if (!activeToken) throw new Error("chat_session_unavailable");
      if (attachmentFile) {
        const upload = await createAttachmentUpload({ data: {
          slug, token: activeToken,
          mimeType: attachmentFile.type as "image/jpeg" | "image/png" | "image/webp" | "application/pdf" | "application/msword" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document" | "application/vnd.ms-excel" | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" | "application/vnd.ms-powerpoint" | "application/vnd.openxmlformats-officedocument.presentationml.presentation" | "text/plain" | "text/csv",
          fileName: attachmentFile.name, size: attachmentFile.size,
          name: name.trim() || undefined,
        } });
        const { error: uploadError } = await supabase.storage.from("media").uploadToSignedUrl(
          upload.path, upload.token, attachmentFile, { contentType: attachmentFile.type, upsert: false },
        );
        if (uploadError) throw new Error("chat_attachment_upload_failed");
        await sendAttachment({ data: {
          slug, token: activeToken, conversationId: upload.conversationId,
          path: upload.path, mimeType: attachmentFile.type as "image/jpeg" | "image/png" | "image/webp" | "application/pdf" | "application/msword" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document" | "application/vnd.ms-excel" | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" | "application/vnd.ms-powerpoint" | "application/vnd.openxmlformats-officedocument.presentationml.presentation" | "text/plain" | "text/csv",
          fileName: attachmentFile.name, size: attachmentFile.size, body: text || undefined,
          name: name.trim() || undefined, email: email.trim() || undefined,
        } });
      } else {
        await sendMessage({ data: {
          slug, token: activeToken, body: text,
          name: name.trim() || undefined, email: email.trim() || undefined,
        } });
      }
      setBody("");
      setAttachmentFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await qc.invalidateQueries({ queryKey: ["public-customer-chat-messages", slug, activeToken] });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("chat_rate_limited")) toast.error("Vous envoyez des messages trop rapidement. Patientez une minute.");
      else if (message.includes("chat_name_required")) toast.error("Indiquez votre nom pour commencer la discussion.");
      else if (message.includes("chat_attachment_upload_failed")) toast.error("La pièce jointe n’a pas pu être envoyée. Réessayez.");
      else if (message.includes("chat_attachment_upload_unavailable") || message.includes("chat_attachment_missing")) toast.error("Le stockage de la pièce jointe est momentanément indisponible.");
      else toast.error("Le message n'a pas pu être envoyé. Vérifiez votre connexion et réessayez.");
    } finally {
      setSending(false);
    }
  }

  if (!config.data?.enabled) return null;
  const accent = config.data.accentColor || "#2563eb";

  return (
    <div className={mode === "page" ? "fixed inset-0 z-[100] h-[100dvh] min-h-0 w-screen overflow-hidden bg-background" : "pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[90] flex justify-end px-3 sm:inset-auto sm:bottom-6 sm:right-6 sm:p-0"}>
      {open && <section aria-label="Discussion avec l'entreprise" className={`${mode === "page" ? "flex h-full min-h-0 w-full rounded-none" : "pointer-events-auto fixed inset-0 flex h-[100dvh] w-screen rounded-none sm:static sm:mb-3 sm:h-[min(78dvh,680px)] sm:w-[min(94vw,440px)] sm:rounded-2xl"} min-h-0 max-h-[100dvh] flex-col overflow-hidden border-0 bg-background shadow-none sm:border sm:shadow-2xl sm:max-h-[calc(100dvh-3rem)]`}>
        <header className="flex shrink-0 items-center gap-3 px-3 py-3 text-white sm:px-4" style={{ backgroundColor: accent }}>
          <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/15">{config.data.logoUrl ? <img src={config.data.logoUrl} alt="" className="h-full w-full object-contain" /> : <Headset className="h-5 w-5" />}</span>
          <div className="min-w-0 flex-1"><p className="font-semibold">{config.data.businessName || "Contactez-nous"}</p><p className="text-xs text-white/80">Réponse directement ici</p></div>
          
          {mode !== "page" && <button type="button" onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/15" aria-label="Fermer le chat"><X className="h-4 w-4" /></button>}
        </header>
        {token && typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2 sm:px-4"><div className="flex min-w-0 items-center gap-2 text-xs"><BellRing className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0">{pushEnabled ? "Notifications de réponse activées" : "Recevoir les réponses même lorsque vous quittez le site"}</span></div><button type="button" onClick={() => void (pushEnabled ? disablePublicChatNotifications() : enablePublicChatPush())} disabled={pushBusy} className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:bg-muted disabled:opacity-60" aria-pressed={pushEnabled}>{pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : pushEnabled ? <BellOff className="h-3.5 w-3.5" /> : <BellRing className="h-3.5 w-3.5" />}{pushEnabled ? "Désactiver" : "Activer"}</button></div>}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-muted/20 p-3 sm:p-4">
          {!(messages.data?.length) && <div className="rounded-xl border bg-background p-3 text-sm leading-relaxed">{config.data.welcomeMessage}</div>}
          {(!token || (config.data.requireName && name.trim().length < 2)) && <div className="space-y-2 rounded-xl border bg-background/80 p-3">
            <p className="text-xs font-medium text-muted-foreground">Avant de commencer</p>
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder={config.data.requireName ? "Votre nom *" : "Votre nom (facultatif)"} maxLength={100} aria-label={config.data.requireName ? "Votre nom obligatoire" : "Votre nom facultatif"} />
            <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Votre e-mail (facultatif)" maxLength={254} aria-label="Votre e-mail facultatif" />
          </div>}
          {starting && <div className="flex justify-center p-2"><Loader2 className="h-4 w-4 animate-spin" /></div>}
          {messages.isError && <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">Impossible de récupérer les messages. Réessayez.</p>}
          {(messages.data ?? []).map((message) => {
            const mine = message.sender_type === "visitor";
            const businessName = config.data.businessName || "Entreprise";
            const senderName = message.senderName?.trim();
            const author = mine ? (name.trim() || "Vous") : (senderName ? `${senderName} (${businessName})` : businessName);
            const initials = author.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toLocaleUpperCase("fr-FR") || "E";
            return <article key={message.id} className="w-full min-w-0 border-b border-dotted border-slate-200 px-1 py-3 last:border-b-0">
              <div className="flex min-w-0 items-start gap-3">
                <span aria-label={`Profil de ${author}`} className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl text-slate-500 sm:h-11 sm:w-11"><svg viewBox="0 0 48 48" aria-hidden="true" className="h-full w-full"><rect width="48" height="48" rx="12" fill="#f1f5f9" /><circle cx="24" cy="17" r="7" fill="none" stroke="currentColor" strokeWidth="2.8" /><path d="M10.5 38c1.7-7.1 6.5-10.8 13.5-10.8S35.8 30.9 37.5 38" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" /></svg></span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <h3 className="break-words text-sm font-semibold text-[#1b1d1e]">{author}</h3>
                    <span className="text-[11px] text-slate-500">{mine ? "Client" : "Entreprise"}</span>
                  </div>
                  <time dateTime={message.created_at} className="mt-0.5 block text-[11px] leading-4 text-slate-500">{formatMessageDate(message.created_at)}</time>
                  <div style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className={`mt-3 min-w-0 max-w-full overflow-hidden font-serif text-sm leading-[1.65] text-[#2b2e2f] [overflow-wrap:anywhere] [&_a]:text-blue-700 [&_a]:underline ${message.deleted_at ? "italic opacity-70" : ""}`}>
                    {message.attachmentMimeType?.startsWith("image/") && (message.attachmentUrl
                      ? <a href={message.attachmentUrl} target="_blank" rel="noopener noreferrer" className="mb-2 inline-block" aria-label={`Ouvrir l’image ${message.attachmentName || "jointe"}`}>
                          <img src={message.attachmentUrl} alt={message.attachmentName || "Image jointe"} loading="lazy" decoding="async" className="max-h-48 max-w-full rounded-lg object-contain" />
                        </a>
                      : <div className="mb-2 flex items-center gap-2 rounded-lg border border-current/20 p-2 text-xs"><FileImage className="h-4 w-4" />Image indisponible</div>)}
                    {message.attachmentMimeType && !message.attachmentMimeType.startsWith("image/") && (message.attachmentUrl
                      ? <a href={message.attachmentUrl} target="_blank" rel="noopener noreferrer" download={message.attachmentName || undefined} className="mb-2 flex max-w-full items-center gap-2 rounded-xl border bg-background px-3 py-2 text-sm font-medium text-primary underline-offset-2 hover:underline"><FileText className="h-5 w-5 shrink-0" /><span className="min-w-0 flex-1 break-all">{message.attachmentName || "Télécharger le document"}</span><span className="shrink-0 text-xs text-muted-foreground">Ouvrir</span></a>
                      : <div className="mb-2 flex items-center gap-2 rounded-lg border border-current/20 p-2 text-xs"><FileText className="h-4 w-4" />Pièce jointe indisponible</div>)}
                    {message.deleted_at ? <p className="text-sm italic text-muted-foreground">Message masqué par la protection de sécurité ElooGo.</p> : <MessageBody body={message.displayBody ?? message.body} />}
                  </div>
                </div>
              </div>
            </article>;
          })}
          <div ref={messagesEndRef} aria-hidden="true" />
        </div>
        <form onSubmit={(event) => void submit(event)} className="relative z-10 shrink-0 border-t bg-background p-2 pb-[calc(.5rem+env(safe-area-inset-bottom))] sm:p-3 sm:pb-3">
          <input ref={fileInputRef} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv"
            disabled={sending || starting} onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)} />
          {attachmentFile && <div className="mb-2 flex items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-xs">
            {attachmentFile.type.startsWith("image/") ? <FileImage className="h-4 w-4 shrink-0" /> : <FileText className="h-4 w-4 shrink-0" />}<span className="min-w-0 flex-1 truncate">{attachmentFile.name}</span>
            <span className="shrink-0 text-muted-foreground">{(attachmentFile.size / 1024 / 1024).toFixed(1)} Mo</span>
            <button type="button" onClick={() => { setAttachmentFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} aria-label="Retirer la pièce jointe"><X className="h-4 w-4" /></button>
          </div>}
          <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-end gap-2">
            <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" disabled={sending || starting} onClick={() => fileInputRef.current?.click()} aria-label="Joindre une image ou un document"><Paperclip className="h-4 w-4" /></Button>
            <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={2} maxLength={2000} placeholder="Écrire votre message…" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className="min-h-11 max-h-28 w-full min-w-0 resize-y rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            <Button type="submit" size="icon" disabled={(!body.trim() && !attachmentFile) || sending || starting} aria-label="Envoyer le message" style={{ backgroundColor: accent }} className="h-11 w-11 shrink-0 text-white hover:opacity-90">{sending || starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
          </div>
          <p className="mt-1 text-right text-[10px] text-muted-foreground">Images et documents PDF, Word, Excel, PowerPoint, TXT ou CSV · 5 Mo max · Messages protégés par ElooGo</p>
        </form>
      </section>}
      {mode !== "page" && !open && <Button onClick={() => void openChat()} className="pointer-events-auto relative h-14 w-14 rounded-full p-0 text-white shadow-xl transition hover:scale-105" aria-label="Ouvrir le chat" aria-expanded={open} style={{ backgroundColor: accent }}><MessageCircle className="h-6 w-6" /></Button>}
    </div>
  );
}
