import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { BellRing, CheckCheck, LoaderCircle, Mail, Smartphone, X } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { sanitizeTechnicalReferences } from "@/lib/i18n";

type PlatformNotification = {
  id: string;
  user_id: string;
  event_key: string;
  title: string;
  body: string;
  action_url: string;
  created_at: string;
  read_at: string | null;
};

function base64UrlToBytes(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}
function dedupeRecentPlatformNotifications(rows: PlatformNotification[]) {
  const seen = new Map<string, number>();
  return [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).filter((row) => {
    const key = [row.event_key, row.title, row.body, row.action_url].join("|");
    const timestamp = Date.parse(row.created_at);
    const previous = seen.get(key);
    if (previous !== undefined && Number.isFinite(timestamp) && Math.abs(previous - timestamp) <= 2000) return false;
    seen.set(key, timestamp);
    return true;
  });
}

function timeLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

type PlatformAdminSection = "overview" | "monitoring" | "operations-center" | "tenants" | "users" | "staff" | "payouts" | "billing" | "plans" | "templates" | "appearance" | "flags" | "business-discussions" | "site-visitors" | "contact-forms" | "outreach" | "mailboxes" | "logs" | "payments" | "maintenance" | "email-brand";
type PlatformNotificationCenterProps = { onNavigateToSection: (section: PlatformAdminSection, conversationId?: string) => void };
const isSupportNotification = (item: Pick<PlatformNotification, "event_key" | "action_url">) => {
  const path = (item.action_url || "").split("?")[0];
  if (path === "/support" || path.startsWith("/support/")) return true;
  if (path === "/admin" || path.startsWith("/admin/")) return false;
  return /^(support\.|platform\.support\.|public\.support\.|platform\.public\.)/i.test(item.event_key || "");
};

function sectionForNotification(eventKey: string): PlatformAdminSection {
  const key = eventKey.toLowerCase();
  if (key.startsWith("platform.public.") || key.startsWith("public.support.")) return "site-visitors";
  if (key.startsWith("support.") || key.startsWith("platform.support.")) return "business-discussions";
  if (key.startsWith("payout.")) return "payouts";
  if (key.startsWith("platform.subscription.") || key.startsWith("subscription.")) return "billing";
  if (key.startsWith("platform.domain.") || key.startsWith("platform.live_messages.")) return "billing";
  if (key.startsWith("platform.tenant.") || key.startsWith("tenant.")) return "tenants";
  if (key.startsWith("platform.contact.") || key.startsWith("contact.")) return "contact-forms";
  if (key.startsWith("platform.email.") || key.startsWith("email.reply.")) return "outreach";
  if (key.startsWith("platform.security.") || key.startsWith("security.")) return "monitoring";
  if (key.startsWith("platform.workflow.")) return "operations-center";
  if (key.startsWith("platform.user.") || key.startsWith("user.")) return "users";
  if (key.startsWith("platform.payment.") || key.startsWith("payment.")) return "payments";
  return "overview";
}

export function PlatformNotificationCenter({ onNavigateToSection }: PlatformNotificationCenterProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PlatformNotification[]>([]);
  const [userId, setUserId] = useState("");
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [pushActive, setPushActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session || sessionData.session.user.id !== auth.user.id) return;
      setUserId(auth.user.id);
      const [{ data, error }, { data: prefs }] = await Promise.all([
        db.from("platform_notifications").select("id,user_id,event_key,title,body,action_url,created_at,read_at")
          .eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(100),
        db.from("platform_notification_preferences").select("email_enabled,push_enabled")
          .eq("user_id", auth.user.id).maybeSingle(),
      ]);
      if (!error) setItems(dedupeRecentPlatformNotifications(((data || []) as PlatformNotification[]).filter((item) => !isSupportNotification(item))).slice(0,30));
      setEmailEnabled(prefs?.email_enabled ?? true);
      const registration = "serviceWorker" in navigator && "PushManager" in window ? await navigator.serviceWorker.getRegistration("/") : undefined;
      const subscription = await registration?.pushManager.getSubscription().catch(() => null);
      if (subscription && (prefs?.push_enabled ?? true)) {
        const { data: saved } = await db.from("platform_push_subscriptions").select("id")
          .eq("user_id", auth.user.id).eq("endpoint", subscription.endpoint).limit(1);
        setPushActive(Boolean(saved?.length));
      } else setPushActive(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!alive || !auth.user) return;
      setUserId(auth.user.id);
      await refresh();
      if (!alive) return;
      channel = supabase.channel(`eloogo-platform-notifications-${auth.user.id}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "platform_notifications", filter: `user_id=eq.${auth.user.id}` }, (payload) => {
          const item = payload.new as PlatformNotification;
          if (!isSupportNotification(item)) setItems((previous) => dedupeRecentPlatformNotifications([item, ...previous.filter((x) => x.id !== item.id)]).slice(0, 30));
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "platform_notifications", filter: `user_id=eq.${auth.user.id}` }, (payload) => {
          const item = payload.new as PlatformNotification;
          if (isSupportNotification(item)) setItems((previous) => previous.filter((x) => x.id !== item.id));
          else setItems((previous) => previous.map((x) => x.id === item.id ? item : x));
        })
        .subscribe();
    })();
    return () => { alive = false; if (channel) void supabase.removeChannel(channel); };
  }, []);

  const unread = items.filter((item) => !item.read_at).length;

  async function markRead(item: PlatformNotification) {
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      const { error } = await db.from("platform_notifications").update({ read_at: readAt }).eq("id", item.id).eq("user_id", userId);
      if (error) {
        setMessage("Impossible de mettre cette alerte à jour. Réessayez.");
        return;
      }
      setItems((previous) => previous.map((x) => x.id === item.id ? { ...x, read_at: readAt } : x));
    }
    setOpen(false);
    // Platform notification URLs are constrained to validated internal inbox routes in the database.
    // Use the event type to open the relevant Super Admin section instead of always landing on overview.
    const conversationId = item.action_url.match(/[?&](?:conversation|contact)=([0-9a-f-]{36})/i)?.[1];
    if (item.event_key === "platform.opportunity.new" || item.action_url === "/admin-opportunites") {
      void navigate({ to: "/admin-opportunites" });
      return;
    }
    // Prefer the explicit, validated Super Admin destination stored with the alert.
    // Event-key inference remains a safe fallback for older notifications.
    let destination = sectionForNotification(item.event_key);
    try {
      const url = new URL(item.action_url, window.location.origin);
      const candidate = url.searchParams.get("section") || "";
      const allowed: PlatformAdminSection[] = ["overview", "monitoring", "operations-center", "tenants", "users", "staff", "payouts", "billing", "plans", "templates", "appearance", "flags", "business-discussions", "site-visitors", "contact-forms", "outreach", "mailboxes", "logs", "payments", "maintenance", "email-brand"];
      if (url.origin === window.location.origin && url.pathname === "/admin" && allowed.includes(candidate as PlatformAdminSection)) destination = candidate as PlatformAdminSection;
    } catch { /* Keep event-key fallback. */ }
    onNavigateToSection(destination, conversationId);
  }

  async function markAllRead() {
    const unreadItems = items.filter((item) => !item.read_at);
    if (!unreadItems.length || !userId) return;
    const readAt = new Date().toISOString();
    const { error } = await db.from("platform_notifications").update({ read_at: readAt })
      .eq("user_id", userId).not("action_url", "like", "/support%").is("read_at", null);
    if (error) {
      setMessage("Impossible de marquer toutes les alertes comme lues. Réessayez.");
      return;
    }
    setItems((previous) => previous.map((item) => item.read_at ? item : { ...item, read_at: readAt }));
    // Marking all read is not a navigation action: stay on the current section.
  }

  async function savePreference(channel: "email_enabled" | "push_enabled", enabled: boolean) {
    const { data: existing, error: readError } = await db.from("platform_notification_preferences")
      .select("user_id").eq("user_id", userId).maybeSingle();
    if (readError) throw readError;
    if (existing) {
      const { error } = await db.from("platform_notification_preferences")
        .update({ [channel]: enabled, updated_at: new Date().toISOString() }).eq("user_id", userId);
      if (error) throw error;
    } else {
      const { error } = await db.from("platform_notification_preferences").insert({
        user_id: userId, email_enabled: channel === "email_enabled" ? enabled : true,
        push_enabled: channel === "push_enabled" ? enabled : true, in_app_enabled: true,
      });
      if (error) throw error;
    }
  }

  async function toggleEmail() {
    setMessage("");
    try {
      await savePreference("email_enabled", !emailEnabled);
      setEmailEnabled(!emailEnabled);
      setMessage(!emailEnabled ? "Les emails de la plateforme sont activés." : "Les emails de la plateforme sont désactivés.");
    } catch {
      setMessage("Impossible d'enregistrer cette préférence.");
    }
  }

  async function togglePush() {
    setBusy(true);
    setMessage("");
    try {
      if (!( "serviceWorker" in navigator) || !( "PushManager" in window) || !( "Notification" in window)) {
        throw new Error("Les notifications ne sont pas prises en charge par ce navigateur.");
      }
      const registration = await navigator.serviceWorker.register("/eloogo-sw.js");
      let subscription = await registration.pushManager.getSubscription();
      if (pushActive) {
        if (subscription) {
          const { error } = await db.from("platform_push_subscriptions").delete()
            .eq("user_id", userId).eq("endpoint", subscription.endpoint);
          if (error) throw error;
        }
        await savePreference("push_enabled", false);
        setPushActive(false);
        setMessage("Les alertes téléphone du Super Admin sont désactivées.");
        return;
      }
      if (!( "Notification" in window) || !( "PushManager" in window)) throw new Error("Les notifications ne sont pas prises en charge par ce navigateur.");
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Autorisez les notifications dans les réglages du navigateur.");
      if (!subscription) {
        const supabaseUrl = import.meta.env["VITE_SUPABASE_URL"] || "";
        const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || "";
        if (!supabaseUrl || !publicKey) throw new Error("Configuration des notifications indisponible.");
        const response = await fetch(`${supabaseUrl}/functions/v1/eloogo-notification-dispatch?publicKey=1`, { headers: { apikey: publicKey } });
        if (!response.ok) throw new Error("Impossible de préparer les notifications. Réessayez.");
        const result = await response.json() as { publicKey?: string };
        if (!result.publicKey) throw new Error("La clé de notification est indisponible.");
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(result.publicKey) });
      }
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("L'inscription de notification de cet appareil est invalide.");
      const { error } = await db.from("platform_push_subscriptions").upsert({
        user_id: userId, endpoint: json.endpoint, subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
      }, { onConflict: "user_id,endpoint" });
      if (error) throw error;
      await savePreference("push_enabled", true);
      setPushActive(true);
      setMessage("Les alertes téléphone du Super Admin sont activées.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible de modifier les notifications.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <Button type="button" variant="outline" size="icon" className="relative rounded-full" aria-label={`Notifications plateforme ${unread ? `(${unread} non lues)` : ""}`} onClick={() => { setOpen((value) => !value); if (!open) void refresh(); }}>
        <BellRing className="h-5 w-5" strokeWidth={1.9} />
        {unread > 0 && <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unread > 99 ? "99+" : unread}</span>}
      </Button>
      {open && <div className="fixed inset-x-3 top-[4.5rem] z-[100] mx-auto flex max-h-[calc(100dvh-5.5rem)] w-auto max-w-[410px] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl sm:inset-x-auto sm:right-4 sm:mx-0 sm:w-[min(96vw,410px)]">
        <div className="flex items-center justify-between gap-3 border-b p-4">
          <div><h2 className="font-semibold">Alertes de la plateforme</h2><p className="mt-0.5 text-xs text-muted-foreground">{unread ? `${unread} non lue(s)` : "Vous êtes à jour"}</p></div>
          <div className="flex items-center gap-1">
            {unread > 0 && <Button type="button" variant="ghost" size="icon" aria-label="Tout marquer comme lu" onClick={() => void markAllRead()}><CheckCheck className="h-4 w-4" /></Button>}
            <Button type="button" variant="ghost" size="icon" aria-label="Fermer" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="border-b p-3"><div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={pushActive ? "outline" : "default"} disabled={busy} onClick={() => void togglePush()}>
            {busy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Smartphone className="mr-2 h-4 w-4" />}{pushActive ? "Désactiver sur téléphone" : "Activer sur téléphone"}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void toggleEmail()}><Mail className="mr-2 h-4 w-4" />Email : {emailEnabled ? "activé" : "désactivé"}</Button>
        </div><p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">Les alertes téléphone nécessitent l'autorisation explicite du navigateur.</p>
        {message && <p role="status" className="mt-2 text-xs text-muted-foreground">{message}</p>}</div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {loading && <div className="p-5 text-center text-sm text-muted-foreground">Chargement…</div>}
          {!loading && items.length === 0 && <div className="p-8 text-center"><Bell className="mx-auto h-8 w-8 text-muted-foreground/50" /><p className="mt-3 text-sm font-medium">Aucune alerte pour le moment</p><p className="mt-1 text-xs text-muted-foreground">Les nouvelles entreprises et les abonnements nécessitant une vérification apparaîtront ici.</p></div>}
          {items.map((item) => <button key={item.id} type="button" onClick={() => void markRead(item)} className={`flex w-full gap-3 border-b p-4 text-left transition hover:bg-muted/60 ${item.read_at ? "" : "bg-primary/[0.045]"}`}>
            <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`} />
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{sanitizeTechnicalReferences(item.title, "fr")}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{sanitizeTechnicalReferences(item.body, "fr")}</span><span className="mt-2 block text-[10px] text-muted-foreground">{timeLabel(item.created_at)}</span></span>
          </button>)}
        </div>
        <div className="flex items-center justify-between gap-2 border-t p-3"><span className="text-[10px] text-muted-foreground">Alertes système ElooGo · accès Super Admin</span><Button type="button" variant="link" size="sm" onClick={() => void navigate({ to: "/staff/notifications?scope=admin" as never })}>Voir toutes</Button></div>
      </div>}
    </div>
  );
}
