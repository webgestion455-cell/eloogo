import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bell, CheckCheck, LoaderCircle, ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useTenant } from "@/modules/tenant-context";
import { sanitizeTechnicalReferences } from "@/lib/i18n";
import { dedupeRecentNotifications } from "@/lib/notification-dedupe";

export const Route = createFileRoute("/_authenticated/app/$slug/notifications")({
  head: () => ({ meta: [{ title: "Toutes les notifications — ElooGo" }, { name: "description", content: "Historique de vos notifications ElooGo." }] }),
  component: TenantNotificationsPage,
});

type Item = {
  id: string; tenant_id: string; user_id: string; title: string; body: string;
  action_url: string; created_at: string; read_at: string | null; event_key?: string; entity_id?: string | null;
};

function TenantNotificationsPage() {
  const { slug } = Route.useParams();
  const { tenant } = useTenant();
  const navigate = useNavigate();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!active || !auth.user) { setLoading(false); return; }
      setUserId(auth.user.id);
      const { data, error } = await db.from("notifications")
        .select("id,tenant_id,user_id,title,body,action_url,created_at,read_at,event_key,entity_id")
        .eq("tenant_id", tenant.id).eq("user_id", auth.user.id)
        .order("created_at", { ascending: false }).limit(200);
      if (active && !error) setItems(dedupeRecentNotifications((data || []) as Item[]));
      setLoading(false);
      channel = supabase.channel(`eloogo-notifications-page-${auth.user.id}-${tenant.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${auth.user.id}` }, (payload) => {
          const row = payload.new as Item;
          if (row.tenant_id !== tenant.id) return;
          if (payload.eventType === "DELETE") {
            const old = payload.old as { id?: string };
            setItems(previous => previous.filter(item => item.id !== old.id));
          } else {
            setItems(previous => dedupeRecentNotifications([row, ...previous.filter(item => item.id !== row.id)]).slice(0,200));
          }
        }).subscribe();
    })();
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, [tenant.id]);

  const unread = items.filter(item => !item.read_at).length;

  async function markRead(item: Item) {
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      const { error } = await db.from("notifications").update({ read_at: readAt })
        .eq("id", item.id).eq("tenant_id", tenant.id).eq("user_id", userId);
      if (error) return;
      setItems(previous => previous.map(row => row.id === item.id ? { ...row, read_at: readAt } : row));
    }
    const target = item.action_url;
    if (typeof target === "string" && target.startsWith("/") && !target.startsWith("//")) {
      const url = new URL(target, window.location.origin);
      if (url.origin === window.location.origin && !url.hash) void navigate({ to: target as never });
    }
  }

  async function markAllRead() {
    if (!userId || unread === 0) return;
    const readAt = new Date().toISOString();
    const { error } = await db.from("notifications").update({ read_at: readAt })
      .eq("tenant_id", tenant.id).eq("user_id", userId).is("read_at", null);
    if (!error) setItems(previous => previous.map(item => item.read_at ? item : { ...item, read_at: readAt }));
  }

  return <main className="mx-auto w-full max-w-4xl space-y-6 p-4 pb-24 md:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <Button variant="outline" size="icon" aria-label="Retour" onClick={() => void navigate({ to: `/app/${slug}` as never })}><ArrowLeft className="h-4 w-4" /></Button>
        <div><h1 className="text-2xl font-bold tracking-tight">Toutes les notifications</h1><p className="text-sm text-muted-foreground">{unread} non lue(s) · Espace {tenant.name}</p></div>
      </div>
      {unread > 0 && <Button onClick={() => void markAllRead()}><CheckCheck className="mr-2 h-4 w-4" />Tout marquer comme lu</Button>}
    </div>
    <section className="overflow-hidden rounded-2xl border bg-card">
      {loading && <div className="flex justify-center p-10"><LoaderCircle className="h-5 w-5 animate-spin" /></div>}
      {!loading && items.length === 0 && <div className="p-12 text-center"><Bell className="mx-auto h-9 w-9 text-muted-foreground/50" /><h2 className="mt-3 font-semibold">Aucune notification</h2><p className="mt-1 text-sm text-muted-foreground">Vos nouvelles notifications apparaîtront ici automatiquement.</p></div>}
      {items.map(item => <button key={item.id} type="button" onClick={() => void markRead(item)} className={`flex w-full gap-4 border-b p-4 text-left transition hover:bg-muted/50 last:border-0 ${item.read_at ? "" : "bg-primary/[0.045]"}`}>
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`} />
        <span className="min-w-0 flex-1"><span className="block font-semibold">{sanitizeTechnicalReferences(item.title, tenant.locale || "fr")}</span><span className="mt-1 block text-sm text-muted-foreground">{sanitizeTechnicalReferences(item.body, tenant.locale || "fr")}</span><span className="mt-2 block text-xs text-muted-foreground">{new Intl.DateTimeFormat(tenant.locale || "fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}{item.read_at ? " · Lue" : " · Non lue"}</span></span>
      </button>)}
    </section>
  </main>;
}
