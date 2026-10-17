import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Send, X, Loader2, Headset } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MessageBody } from "@/components/messaging/MessageBody";
import { Input } from "@/components/ui/input";
import { getPublicChatConfig, getPublicChatMessages, sendPublicChatMessage, startPublicChat } from "@/lib/customer-chat.functions";

type PublicMessage = { id: string; sender_type: "member" | "visitor"; body: string; created_at: string; edited_at: string | null; deleted_at: string | null };

export function PublicCustomerChatWidget({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const getConfig = useServerFn(getPublicChatConfig);
  const startSession = useServerFn(startPublicChat);
  const getMessages = useServerFn(getPublicChatMessages);
  const sendMessage = useServerFn(sendPublicChatMessage);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);

  const config = useQuery({
    queryKey: ["public-customer-chat-config", slug],
    queryFn: () => getConfig({ data: { slug } }),
    staleTime: 60000,
    retry: 1,
  });

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(`eloogo-chat-session:${slug}`);
      if (stored) setToken(stored);
    } catch { /* Private browsing may disable sessionStorage. */ }
    setSessionReady(true);
  }, [slug]);

  const messages = useQuery({
    queryKey: ["public-customer-chat-messages", slug, token],
    enabled: open && Boolean(token) && sessionReady,
    refetchInterval: 4000,
    queryFn: async () => {
      const result = await getMessages({ data: { slug, token: token! } });
      return result.messages as PublicMessage[];
    },
    retry: 1,
  });

  async function ensureSession() {
    if (starting) return null;
    setStarting(true);
    try {
      let storedToken = token;
      if (!storedToken) {
        try { storedToken = sessionStorage.getItem(`eloogo-chat-session:${slug}`); } catch { storedToken = null; }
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
      try { sessionStorage.setItem(`eloogo-chat-session:${slug}`, session.token); } catch { /* Session remains usable in memory. */ }
      setSessionReady(true);
      return session;
    } catch {
      toast.error("Le chat est momentanément indisponible. Réessayez dans un instant.");
      return null;
    } finally {
      setStarting(false);
    }
  }

  async function openChat() {
    setOpen(true);
    await ensureSession();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    if (config.data?.requireName && name.trim().length < 2) {
      toast.error("Indiquez votre nom pour commencer la discussion.");
      return;
    }
    setSending(true);
    try {
      const session = token ? null : await ensureSession();
      const activeToken = session?.token ?? token;
      if (!activeToken) throw new Error("chat_session_unavailable");
      await sendMessage({
        data: {
          slug, token: activeToken, body: text,
          name: name.trim() || undefined, email: email.trim() || undefined,
        },
      });
      setBody("");
      await qc.invalidateQueries({ queryKey: ["public-customer-chat-messages", slug, activeToken] });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("chat_rate_limited")) toast.error("Vous envoyez des messages trop rapidement. Patientez une minute.");
      else if (message.includes("chat_name_required")) toast.error("Indiquez votre nom pour commencer la discussion.");
      else toast.error("Le message n'a pas pu être envoyé. Vérifiez votre connexion et réessayez.");
    } finally {
      setSending(false);
    }
  }

  if (!config.data?.enabled) return null;
  const accent = config.data.accentColor || "#2563eb";

  return (
    <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-3 z-[90] sm:right-5 md:bottom-6 md:right-6">
      {open && <section aria-label="Discussion avec l'entreprise" className="mb-3 flex h-[min(65dvh,540px)] max-h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom))] w-[min(94vw,380px)] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl">
        <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ backgroundColor: accent }}>
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15"><Headset className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><p className="font-semibold">Contactez-nous</p><p className="text-xs text-white/80">Réponse directement ici</p></div>
          <button type="button" onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/15" aria-label="Fermer le chat"><X className="h-4 w-4" /></button>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3">
          <div className="rounded-xl border bg-background p-3 text-sm">{config.data.welcomeMessage}</div>
          {config.data.requireName && <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Votre nom *" maxLength={100} />}
          {!config.data.requireName && <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Votre nom (facultatif)" maxLength={100} />}
          <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Votre e-mail (facultatif)" maxLength={254} />
          {starting && <div className="flex justify-center p-2"><Loader2 className="h-4 w-4 animate-spin" /></div>}
          {messages.isError && <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">Impossible de récupérer les messages. Réessayez.</p>}
          {(messages.data ?? []).map((message) => {
            const mine = message.sender_type === "visitor";
            return <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[88%] rounded-2xl px-3 py-2.5 text-sm ${mine ? "rounded-br-md text-white" : "rounded-bl-md border bg-background"}`} style={mine ? { backgroundColor: accent } : undefined}>
                <MessageBody body={message.body} className={message.deleted_at ? "italic opacity-70" : ""} />
                <p className="mt-1 text-right text-[10px] opacity-70">{new Date(message.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</p>
              </div>
            </div>;
          })}
        </div>
        <form onSubmit={(event) => void submit(event)} className="border-t bg-background p-3">
          <div className="flex items-end gap-2"><textarea value={body} onChange={(event) => setBody(event.target.value)} rows={2} maxLength={2000} placeholder="Écrire votre message…" className="min-h-11 max-h-28 flex-1 resize-y rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            <Button type="submit" size="icon" disabled={!body.trim() || sending || starting} aria-label="Envoyer le message" style={{ backgroundColor: accent }} className="text-white hover:opacity-90">{sending || starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
          </div>
          <p className="mt-1 text-right text-[10px] text-muted-foreground">Messages protégés par ElooGo</p>
        </form>
      </section>}
      {!open && <Button onClick={() => void openChat()} className="h-14 w-14 rounded-full p-0 text-white shadow-xl transition hover:scale-105" aria-label="Ouvrir le chat" style={{ backgroundColor: accent }}><MessageCircle className="h-6 w-6" /></Button>}
    </div>
  );
}
