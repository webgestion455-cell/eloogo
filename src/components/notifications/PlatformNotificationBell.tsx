import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck, X } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { dedupeRecentNotifications } from "@/lib/notification-dedupe";

type Item = { id: string; user_id: string; event_key: string; title: string; body: string; action_url: string; created_at: string; read_at: string | null };
function base64UrlToBytes(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

const isSupportNotification = (item: Pick<Item, "event_key" | "action_url">) => {
  const path = (item.action_url || "").split("?")[0];
  if (path === "/support" || path.startsWith("/support/")) return true;
  if (path === "/admin" || path.startsWith("/admin/")) return false;
  return /^(support\.|platform\.support\.|public\.support\.|platform\.public\.)/i.test(item.event_key || "");
};

export function PlatformNotificationBell() {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [pushActive, setPushActive] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState("");
  async function refreshNotifications(uid: string) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session || sessionData.session.user.id !== uid) return;
    const { data, error } = await db.from("platform_notifications")
      .select("id,user_id,event_key,title,body,action_url,created_at,read_at")
      .eq("user_id", uid).order("created_at", { ascending: false }).limit(100);
    if (!error) setItems(dedupeRecentNotifications(((data || []) as Item[]).filter(isSupportNotification)).slice(0, 30));
  }
  async function savePushPreference(uid: string, enabled: boolean) {
    const { data: existing, error: readError } = await db.from("platform_notification_preferences")
      .select("user_id").eq("user_id", uid).maybeSingle();
    if (readError) throw readError;
    if (existing) {
      const { error } = await db.from("platform_notification_preferences")
        .update({ push_enabled: enabled, updated_at: new Date().toISOString() }).eq("user_id", uid);
      if (error) throw error;
    } else {
      const { error } = await db.from("platform_notification_preferences").insert({
        user_id: uid, email_enabled: true, push_enabled: enabled, in_app_enabled: true,
      });
      if (error) throw error;
    }
  }
  async function togglePush() {
    if (!userId || pushBusy) return;
    setPushBusy(true); setPushMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("Les notifications sur cet appareil ne sont pas prises en charge.");
      }
      const registration = await navigator.serviceWorker.register("/eloogo-sw.js");
      let subscription = await registration.pushManager.getSubscription();
      if (pushActive) {
        if (subscription) {
          const { error } = await db.from("platform_push_subscriptions").delete()
            .eq("user_id", userId).eq("endpoint", subscription.endpoint);
          if (error) throw error;
        }
        await savePushPreference(userId, false);
        setPushActive(false);
        setPushMessage("Les alertes de cet appareil sont désactivées.");
        return;
      }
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
        user_id: userId, endpoint: json.endpoint,
        subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
      }, { onConflict: "user_id,endpoint" });
      if (error) throw error;
      await savePushPreference(userId, true);
      setPushActive(true);
      setPushMessage("Les alertes sur cet appareil sont activées.");
    } catch (error) {
      setPushMessage(error instanceof Error ? error.message : "Impossible de modifier les notifications.");
    } finally { setPushBusy(false); }
  }
  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let refreshTimer: number | undefined;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!active || !auth.user) return;
      setUserId(auth.user.id);
      await refreshNotifications(auth.user.id);
      if (!active) return;
      try {
        const [{ data: prefs }, registration] = await Promise.all([
          db.from("platform_notification_preferences").select("push_enabled").eq("user_id", auth.user.id).maybeSingle(),
          "serviceWorker" in navigator && "PushManager" in window ? navigator.serviceWorker.getRegistration("/") : Promise.resolve(undefined),
        ]);
        const subscription = await registration?.pushManager.getSubscription().catch(() => null);
        if (subscription && (prefs?.push_enabled ?? true)) {
          const { data: saved } = await db.from("platform_push_subscriptions").select("id")
            .eq("user_id", auth.user.id).eq("endpoint", subscription.endpoint).limit(1);
          if (active) setPushActive(Boolean(saved?.length));
        }
      } catch { /* In-app notifications remain available if push setup is unsupported. */ }
      refreshTimer = window.setInterval(() => { if (active) void refreshNotifications(auth.user!.id); }, 30000);
      channel = supabase.channel(`platform-notifications-${auth.user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "platform_notifications", filter: `user_id=eq.${auth.user.id}` }, payload => {
          const row = payload.new as Item;
          if (payload.eventType === "DELETE") {
            const old = payload.old as { id?: string };
            setItems(previous => previous.filter(item => item.id !== old.id));
          } else if (isSupportNotification(row)) setItems(previous => dedupeRecentNotifications([row, ...previous.filter(item => item.id !== row.id)]).slice(0,30));
          else setItems(previous => previous.filter(item => item.id !== row.id));
        }).subscribe();
    })();
    return () => { active = false; if (refreshTimer !== undefined) window.clearInterval(refreshTimer); if (channel) void supabase.removeChannel(channel); };
  }, []);
  const unread = items.filter(item => !item.read_at).length;
  async function markRead(item: Item) {
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      const { error } = await db.from("platform_notifications").update({ read_at: readAt }).eq("id", item.id).eq("user_id", userId);
      if (error) return;
      setItems(previous => previous.map(row => row.id === item.id ? { ...row, read_at: readAt } : row));
    }
    if (isSupportNotification(item)) {
      const raw = item.action_url || "";
      if (raw.startsWith("/support") && !raw.startsWith("//")) {
        const destination = new URL(raw, window.location.origin);
        if (destination.pathname === "/support" && destination.searchParams.has("conversation") && !destination.searchParams.has("section")) destination.searchParams.set("section", "inbox");
        window.location.assign(destination.pathname + destination.search);
      } else {
        window.location.assign("/support?section=inbox");
      }
      return;
    }
    if (item.action_url?.startsWith("/") && !item.action_url.startsWith("//")) window.location.assign(item.action_url);
  }
  async function markAll() {
    const readAt = new Date().toISOString();
    const visibleUnreadIds = items.filter(item => !item.read_at).map(item => item.id);
    if (!visibleUnreadIds.length) return;
    const { error } = await db.from("platform_notifications").update({ read_at: readAt }).eq("user_id", userId).in("id", visibleUnreadIds).is("read_at", null);
    if (!error) setItems(previous => previous.map(item => item.read_at ? item : { ...item, read_at: readAt }));
  }
  return <div className="relative">
    <Button type="button" variant="outline" size="icon" className="relative rounded-full" aria-label={`Notifications ElooGo ${unread}`} onClick={() => { setOpen(value => !value); if (userId) void refreshNotifications(userId); }}><Bell className="h-4 w-4"/>{unread > 0 && <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unread > 99 ? "99+" : unread}</span>}</Button>
    {open && <div className="fixed inset-x-3 top-[4.5rem] z-[100] mx-auto flex max-h-[calc(100dvh-5.5rem)] w-auto max-w-[360px] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl sm:inset-x-auto sm:right-4 sm:mx-0 sm:w-[min(92vw,360px)]">
      <div className="flex items-center justify-between gap-2 border-b p-3"><div><h2 className="font-semibold">Notifications du support</h2><p className="text-xs text-muted-foreground">{unread} non lue(s)</p></div><div className="flex items-center gap-1">{unread > 0 && <Button size="icon" variant="ghost" aria-label="Tout marquer comme lu" onClick={() => void markAll()}><CheckCheck className="h-4 w-4"/></Button>}<Button size="icon" variant="ghost" aria-label="Fermer les notifications" onClick={() => setOpen(false)}><X className="h-4 w-4"/></Button></div></div>
      <div className="overflow-y-auto">{items.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Aucune notification pour le moment.</p> : items.map(item => <button key={item.id} type="button" onClick={() => void markRead(item)} className={`flex w-full gap-3 border-b p-3 text-left hover:bg-muted/50 ${item.read_at ? "" : "bg-primary/[0.045]"}`}><span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`}/><span><span className="block text-sm font-semibold">{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.body}</span></span></button>)}</div>
      <div className="space-y-2 border-t p-3">
        <Button type="button" variant={pushActive ? "outline" : "default"} size="sm" className="w-full" onClick={() => void togglePush()} disabled={pushBusy}>
          {pushBusy ? "Activation…" : pushActive ? "Désactiver les alertes sur cet appareil" : "Activer les alertes sur cet appareil"}
        </Button>
        {pushMessage && <p role="status" className="text-center text-xs text-muted-foreground">{pushMessage}</p>}
        <div className="text-center"><Button asChild variant="link" size="sm" onClick={() => setOpen(false)}><Link to="/staff/notifications?scope=support">Voir toutes les notifications</Link></Button></div>
      </div>
    </div>}
  </div>;
}
