import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bell, CheckCheck, LoaderCircle, ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { MfaGate } from "@/components/security/MfaGate";
import { dedupeRecentNotifications } from "@/lib/notification-dedupe";

export const Route = createFileRoute("/_authenticated/staff/notifications")({
  head: () => ({ meta: [{ title: "Notifications équipe — ElooGo" }, { name: "description", content: "Toutes les notifications destinées aux collaborateurs ElooGo." }] }),
  component: () => <MfaGate><PlatformNotificationsPage /></MfaGate>,
});

type Item = { id: string; user_id: string; event_key: string; title: string; body: string; action_url: string; created_at: string; read_at: string | null };
const isSupportNotification = (item: Pick<Item, "event_key" | "action_url">) => {
  const path = (item.action_url || "").split("?")[0];
  if (path === "/support" || path.startsWith("/support/")) return true;
  if (path === "/admin" || path.startsWith("/admin/")) return false;
  return /^(support\.|platform\.support\.|public\.support\.|platform\.public\.)/i.test(item.event_key || "");
};

function PlatformNotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const [notificationScope, setNotificationScope] = useState<"all" | "support" | "admin">("all");
  const [scopeReady, setScopeReady] = useState(false);
  const supportScope = notificationScope === "support";
  const adminScope = notificationScope === "admin";
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("scope");
    setNotificationScope(requested === "support" || requested === "admin" ? requested : "all");
    setScopeReady(true);
  }, []);
  useEffect(() => {
    if (!scopeReady) return;
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!active || !auth.user) { setLoading(false); return; }
      setUserId(auth.user.id);
      const { data, error } = await db.from("platform_notifications").select("id,user_id,event_key,title,body,action_url,created_at,read_at").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(200);
      if (active && !error) setItems(dedupeRecentNotifications(((data || []) as Item[]).filter(item => supportScope ? isSupportNotification(item) : adminScope ? !isSupportNotification(item) : true)));
      setLoading(false);
      channel = supabase.channel(`platform-notifications-page-${auth.user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "platform_notifications", filter: `user_id=eq.${auth.user.id}` }, payload => {
          if (payload.eventType === "DELETE") {
            const old = payload.old as { id?: string };
            setItems(previous => previous.filter(item => item.id !== old.id));
          } else {
            const row = payload.new as Item;
            if (supportScope ? isSupportNotification(row) : adminScope ? !isSupportNotification(row) : true) setItems(previous => dedupeRecentNotifications([row, ...previous.filter(item => item.id !== row.id)]).slice(0,200));
            else setItems(previous => previous.filter(item => item.id !== row.id));
          }
        }).subscribe();
    })();
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, [scopeReady, supportScope, adminScope]);
  const unread = items.filter(item => !item.read_at).length;
  async function markRead(item: Item) {
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      const { error } = await db.from("platform_notifications").update({ read_at: readAt }).eq("id", item.id).eq("user_id", userId);
      if (error) return;
      setItems(previous => previous.map(row => row.id === item.id ? { ...row, read_at: readAt } : row));
    }
    if (supportScope && isSupportNotification(item)) {
      const raw = item.action_url || "";
      if (raw.startsWith("/support") && !raw.startsWith("//")) {
        const destination = new URL(raw, window.location.origin);
        if (destination.pathname === "/support" && destination.searchParams.has("conversation") && !destination.searchParams.has("section")) destination.searchParams.set("section", "inbox");
        void navigate({ to: (destination.pathname + destination.search) as never });
      } else void navigate({ to: "/support?section=inbox" as never });
      return;
    }
    if (item.action_url?.startsWith("/") && !item.action_url.startsWith("//")) void navigate({ to: item.action_url as never });
  }
  async function markAll() {
    const readAt = new Date().toISOString();
    const baseUpdate = db.from("platform_notifications").update({ read_at: readAt }).eq("user_id", userId).is("read_at", null);
    const scopedUpdate = supportScope ? baseUpdate.like("action_url", "/support%") : adminScope ? baseUpdate.not("action_url", "like", "/support%") : baseUpdate;
    const { error } = await scopedUpdate;
    if (!error) setItems(previous => previous.map(item => item.read_at ? item : { ...item, read_at: readAt }));
  }
  return <main className="mx-auto w-full max-w-4xl space-y-6 p-4 pb-24 md:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Button variant="outline" size="icon" aria-label="Retour" onClick={() => void navigate({ to: supportScope ? "/support" : adminScope ? "/admin" : "/staff" })}><ArrowLeft className="h-4 w-4"/></Button><div><h1 className="text-2xl font-bold tracking-tight">{supportScope ? "Notifications du support" : adminScope ? "Notifications Superadmin" : "Toutes les notifications"}</h1><p className="text-sm text-muted-foreground">{unread} non lue(s) · notifications qui vous sont destinées</p></div></div>{unread > 0 && <Button onClick={() => void markAll()}><CheckCheck className="mr-2 h-4 w-4"/>Tout marquer comme lu</Button>}</div>
    <section className="border-y">
      {loading && <div className="grid place-items-center p-10"><LoaderCircle className="h-5 w-5 animate-spin"/></div>}
      {!loading && items.length === 0 && <div className="p-12 text-center"><Bell className="mx-auto h-9 w-9 text-muted-foreground/50"/><h2 className="mt-3 font-semibold">Aucune notification</h2><p className="mt-1 text-sm text-muted-foreground">Les alertes qui vous sont destinées apparaîtront ici.</p></div>}
      {items.map(item => <button key={item.id} type="button" onClick={() => void markRead(item)} className={`flex w-full gap-4 border-b p-4 text-left transition hover:bg-muted/50 last:border-0 ${item.read_at ? "" : "bg-primary/[0.045]"}`}><span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`}/><span className="min-w-0 flex-1"><span className="block font-semibold">{item.title}</span><span className="mt-1 block text-sm text-muted-foreground">{item.body}</span><span className="mt-2 block text-xs text-muted-foreground">{new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}{item.read_at ? " · Lue" : " · Non lue"}</span></span></button>)}
    </section>
  </main>;
}
