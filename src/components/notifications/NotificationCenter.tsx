import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Bell, CheckCheck, LoaderCircle, Mail, Smartphone, X } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { sanitizeTechnicalReferences } from "@/lib/i18n";

type NotificationItem = {
  id: string;
  tenant_id: string;
  user_id: string;
  title: string;
  body: string;
  action_url: string;
  event_key?: string;
  entity_id?: string | null;
  created_at: string;
  read_at: string | null;
};

type Props = { tenantId: string; slug: string; locale?: string; variant?: "desktop" | "mobile" };

function dedupeRecentNotifications<T extends { id: string; event_key?: string; title: string; body: string; action_url: string; created_at: string; entity_id?: string | null }>(rows: T[]) {
  const seen = new Map<string, number>();
  return [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).filter((row) => {
    const key = [row.event_key || "", row.entity_id || "", row.title, row.body, row.action_url].join("|");
    const timestamp = Date.parse(row.created_at);
    const previous = seen.get(key);
    if (previous !== undefined && Number.isFinite(timestamp) && Math.abs(previous - timestamp) <= 2000) return false;
    seen.set(key, timestamp);
    return true;
  });
}

function base64UrlToBytes(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function timeLabel(value: string, locale = "fr") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale.toLowerCase().startsWith("en") ? "en" : "fr-FR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

export function NotificationCenter({ tenantId, slug, locale = "fr", variant = "desktop" }: Props) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [userId, setUserId] = useState("");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [message, setMessage] = useState("");
  const [desktopViewport, setDesktopViewport] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const syncViewport = () => setDesktopViewport(media.matches);
    syncViewport();
    media.addEventListener("change", syncViewport);
    return () => media.removeEventListener("change", syncViewport);
  }, []);

  async function refresh() {
    setLoading(true);
    try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    setUserId(auth.user.id);
    const { data, error } = await db.from("notifications").select("id,tenant_id,user_id,event_key,entity_id,title,body,action_url,created_at,read_at")
      .eq("tenant_id", tenantId).eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(30);
    if (!error) setItems(dedupeRecentNotifications((data || []) as NotificationItem[]));
    const { data: prefs } = await db.from("notification_preferences").select("email_enabled,push_enabled,in_app_enabled")
      .eq("tenant_id", tenantId).eq("user_id", auth.user.id).maybeSingle();
    setEmailEnabled(prefs?.email_enabled ?? true);
    if ("serviceWorker" in navigator && "PushManager" in window && Notification.permission === "granted") {
      const registration = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
      const subscription = await registration?.pushManager.getSubscription().catch(() => null);
      const saved = auth.user ? await db.from("push_subscriptions").select("id").eq("user_id", auth.user.id).eq("tenant_id", tenantId).limit(1) : { data: [] };
      setPushEnabled(Boolean(subscription && saved.data?.length && (prefs?.push_enabled ?? true)));
    } else {
      setPushEnabled(false);
    }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let alive = true;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!alive || !auth.user) return;
      setUserId(auth.user.id);
      await refresh();
      const isVisibleInstance = variant === "desktop" ? desktopViewport : !desktopViewport;
      if (isVisibleInstance && typeof window !== "undefined" && "Notification" in window && Notification.permission !== "denied") {
        try {
          // Browser permission must be requested from a user gesture. We may show our own
          // opt-in panel on first visit, then remind at most every 30 days until push is active.
          let pushIsActive = false;
          if (Notification.permission === "granted" && "serviceWorker" in navigator && "PushManager" in window) {
            const registration = await navigator.serviceWorker.getRegistration("/");
            const subscription = await registration?.pushManager.getSubscription().catch(() => null);
            const [{ data: saved }, { data: prefs }] = await Promise.all([
              db.from("push_subscriptions").select("id").eq("user_id", auth.user.id).eq("tenant_id", tenantId).limit(1),
              db.from("notification_preferences").select("push_enabled").eq("user_id", auth.user.id).eq("tenant_id", tenantId).maybeSingle(),
            ]);
            pushIsActive = Boolean(subscription && saved?.length && (prefs?.push_enabled ?? true));
          }
          const promptKey = `eloogo:push-prompt-at:${tenantId}:${auth.user.id}`;
          const lastPrompt = Number(window.localStorage.getItem(promptKey) ?? 0);
          const reminderInterval = 30 * 24 * 60 * 60 * 1000;
          const due = !lastPrompt || Date.now() - lastPrompt >= reminderInterval;
          if (!pushIsActive && due && Notification.permission !== "denied") {
            window.localStorage.setItem(promptKey, String(Date.now()));
            setOpen(true);
          }
        } catch { /* Storage may be disabled; notification settings remain available from the bell. */ }
      }
      // The shell mounts desktop and mobile bells together for responsive layout.
      // Only the currently visible bell may own the realtime subscription, otherwise
      // every database event is delivered twice to the same browser session.
      if (!isVisibleInstance) return;
      channel = supabase.channel(`eloogo-notifications-${auth.user.id}-${tenantId}`)
        .on("postgres_changes", {
          event: "INSERT", schema: "public", table: "notifications",
          filter: `user_id=eq.${auth.user.id}`,
        }, (payload) => {
          const item = payload.new as NotificationItem;
          if (item.tenant_id !== tenantId) return;
          setItems((previous) => dedupeRecentNotifications([item, ...previous.filter((x) => x.id !== item.id)]).slice(0, 30));
        })
        .on("postgres_changes", {
          event: "UPDATE", schema: "public", table: "notifications",
          filter: `user_id=eq.${auth.user.id}`,
        }, (payload) => {
          const item = payload.new as NotificationItem;
          if (item.tenant_id !== tenantId) return;
          setItems((previous) => previous.map((x) => x.id === item.id ? item : x));
        })
        .subscribe();
    })();
    return () => {
      alive = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [tenantId, variant, desktopViewport]);

  const unread = items.filter((item) => !item.read_at).length;

  async function markRead(item: NotificationItem) {
    const target = item.action_url;
    let safeInternal = false;
    if (typeof target === "string" && target.startsWith("/") && !target.startsWith("//")) {
      try {
        const url = new URL(target, window.location.origin);
        const pathAllowed =
          /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname)
          || /^\/track\/[a-f0-9]{32}$/.test(url.pathname)
          || /^\/s\/[a-z0-9-]+$/.test(url.pathname)
          || /^\/admin(?:\/[a-z0-9_-]+)*$/.test(url.pathname)
          || /^\/support(?:\/[a-z0-9_-]+)*$/.test(url.pathname);
        const params = [...url.searchParams];
        const validConversation = (value: string) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
        const validParams = params.length === 0 || (
          params.length === 1 &&
          ((params[0][0] === "conversation" && validConversation(params[0][1]) &&
            (/\/messages$|\/chat-clients$|\/customer-email$/.test(url.pathname) || url.pathname.startsWith("/support/"))) ||
           (params[0][0] === "supportConversation" && validConversation(params[0][1]) &&
            /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname)))
        );
        safeInternal = url.origin === window.location.origin && !url.hash && pathAllowed && validParams;
      } catch {
        safeInternal = false;
      }
    }
    if (!safeInternal) {
      toast.error("Cette notification ne contient pas de destination valide. Elle n’a pas été marquée comme lue.");
      return;
    }
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      const { error } = await db.from("notifications").update({ read_at: readAt }).eq("id", item.id).eq("user_id", userId);
      if (!error) setItems((previous) => previous.map((x) => x.id === item.id ? { ...x, read_at: readAt } : x));
    }
    setOpen(false);
    // SPA navigation preserves authentication and prevents a full-page route crash on notification clicks.
    void navigate({ to: target as never });
  }

  async function markAllRead() {
    const { error } = await db.from("notifications").update({ read_at: new Date().toISOString() })
      .eq("tenant_id", tenantId).eq("user_id", userId).is("read_at", null);
    if (!error) setItems((previous) => previous.map((x) => x.read_at ? x : { ...x, read_at: new Date().toISOString() }));
  }

  async function saveChannelPreference(channel: "email_enabled" | "push_enabled", enabled: boolean) {
    const { data: existing, error: readError } = await db.from("notification_preferences").select("user_id")
      .eq("tenant_id", tenantId).eq("user_id", userId).maybeSingle();
    if (readError) throw readError;
    if (existing) {
      const { error } = await db.from("notification_preferences")
        .update({ [channel]: enabled, updated_at: new Date().toISOString() })
        .eq("tenant_id", tenantId).eq("user_id", userId);
      if (error) throw error;
    } else {
      const { error } = await db.from("notification_preferences").insert({
        user_id: userId,
        tenant_id: tenantId,
        email_enabled: channel === "email_enabled" ? enabled : true,
        push_enabled: channel === "push_enabled" ? enabled : true,
        in_app_enabled: true,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    }
  }

  async function enablePush() {
    setMessage("");
    setPushBusy(true);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("Les notifications push ne sont pas prises en charge par ce navigateur.");
      }
      if (Notification.permission === "denied") {
        throw new Error("Les notifications sont bloquées par le navigateur. Autorisez-les dans les réglages du site, puis réessayez.");
      }
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Autorisez les notifications dans les réglages du navigateur.");
      const registration = await navigator.serviceWorker.register("/eloogo-sw.js");
      const current = await registration.pushManager.getSubscription();
      let subscription = current;
      if (!subscription) {
        const supabaseUrl = import.meta.env["VITE_SUPABASE_URL"] || "";
        const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || "";
        if (!supabaseUrl || !publicKey) throw new Error("Configuration push indisponible. Réessayez plus tard.");
        const response = await fetch(`${supabaseUrl}/functions/v1/eloogo-notification-dispatch?publicKey=1`, { headers: { apikey: publicKey } });
        if (!response.ok) throw new Error("Impossible de préparer les notifications. Réessayez plus tard.");
        const result = await response.json() as { publicKey?: string };
        if (!result.publicKey) throw new Error("La clé de notification est indisponible.");
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(result.publicKey) });
      }
      const { error } = await db.from("push_subscriptions").upsert({
        user_id: userId, tenant_id: tenantId, endpoint: subscription.endpoint, subscription: subscription.toJSON(),
      }, { onConflict: "user_id,tenant_id,endpoint" });
      if (error) throw error;
      await saveChannelPreference("push_enabled", true);
      setPushEnabled(true);
      setMessage("Notifications téléphone activées pour cet espace.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible d'activer les notifications.");
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    setMessage("");
    setPushBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const { error } = await db.from("push_subscriptions").delete()
          .eq("user_id", userId).eq("tenant_id", tenantId).eq("endpoint", subscription.endpoint);
        if (error) throw error;
        const { data: remaining, error: remainingError } = await db.from("push_subscriptions").select("id")
          .eq("user_id", userId).limit(1);
        if (!remainingError && !remaining?.length) await subscription.unsubscribe();
      }
      await saveChannelPreference("push_enabled", false);
      setPushEnabled(false);
      setMessage("Les notifications téléphone sont désactivées pour cet espace.");
    } catch {
      setMessage("Impossible de désactiver les notifications. Réessayez.");
    } finally {
      setPushBusy(false);
    }
  }

  async function toggleEmail() {
    const next = !emailEnabled;
    try {
      await saveChannelPreference("email_enabled", next);
      setEmailEnabled(next);
      setMessage(next ? "Les emails de notification sont activés." : "Les emails de notification sont désactivés.");
    } catch {
      setMessage("Impossible d'enregistrer vos préférences.");
    }
  }

  return (
    <div className="relative">
      <Button type="button" variant="outline" size="icon" className="relative rounded-full" aria-label={`Notifications ${unread ? `(${unread} non lues)` : ""}`} onClick={() => { setOpen((value) => !value); if (!open) void refresh(); }}>
        <Bell className="h-4 w-4" />
        {unread > 0 && <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unread > 99 ? "99+" : unread}</span>}
      </Button>
      {open && (
        <div className="fixed right-2 top-16 z-[100] flex max-h-[calc(100dvh-5.5rem)] w-[min(96vw,390px)] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl sm:right-4">
          <div className="flex items-center justify-between gap-3 border-b p-4">
            <div><h2 className="font-semibold">Notifications</h2><p className="mt-0.5 text-xs text-muted-foreground">{unread ? `${unread} non lue(s)` : "Vous êtes à jour"}</p></div>
            <div className="flex items-center gap-1">
              {unread > 0 && <Button type="button" variant="ghost" size="icon" aria-label="Tout marquer comme lu" title="Tout marquer comme lu" onClick={() => void markAllRead()}><CheckCheck className="h-4 w-4" /></Button>}
              <Button type="button" variant="ghost" size="icon" aria-label="Fermer les notifications" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="border-b p-3">
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={pushEnabled ? "outline" : "default"} disabled={pushBusy} onClick={() => void (pushEnabled ? disablePush() : enablePush())}>
                {pushBusy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Smartphone className="mr-2 h-4 w-4" />}
                {pushEnabled ? "Désactiver sur le téléphone" : "Autoriser sur cet appareil"}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void toggleEmail()}><Mail className="mr-2 h-4 w-4" />Email : {emailEnabled ? "activé" : "désactivé"}</Button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">Les notifications e-mail, push et dans l’espace sont activées par défaut. Pour recevoir les alertes sur ce téléphone, le navigateur exige une autorisation explicite une seule fois ; ElooGo ne peut pas contourner ce réglage de sécurité. Vous pourrez ensuite désactiver les alertes ici.</p>
            {message && <p role="status" className="mt-2 text-xs text-muted-foreground">{message}</p>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {loading && <div className="p-5 text-center text-sm text-muted-foreground">Chargement…</div>}
            {!loading && items.length === 0 && <div className="p-8 text-center"><Bell className="mx-auto h-8 w-8 text-muted-foreground/50" /><p className="mt-3 text-sm font-medium">Aucune notification pour le moment</p><p className="mt-1 text-xs text-muted-foreground">Les nouvelles commandes, demandes et changements importants apparaîtront ici.</p></div>}
            {items.map((item) => (
              <button key={item.id} type="button" onClick={() => void markRead(item)} className={`flex w-full gap-3 border-b p-4 text-left transition hover:bg-muted/60 ${item.read_at ? "" : "bg-primary/[0.045]"}`}>
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`} />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{sanitizeTechnicalReferences(item.title, locale)}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{sanitizeTechnicalReferences(item.body, locale)}</span><span className="mt-2 block text-[10px] text-muted-foreground">{timeLabel(item.created_at, locale)}</span></span>
              </button>
            ))}
          </div>
          <div className="border-t p-3 text-center"><Button type="button" variant="link" size="sm" onClick={() => { setOpen(false); void navigate({ to: `/app/${slug}/notifications` as never }); }}>Voir toutes les notifications</Button><p className="text-[10px] text-muted-foreground">Espace {slug} · notifications protégées par votre compte</p></div>
        </div>
      )}
    </div>
  );
}
