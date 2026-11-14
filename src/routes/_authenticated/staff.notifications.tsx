import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bell, CheckCheck, LoaderCircle, ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { MfaGate } from "@/components/security/MfaGate";

export const Route = createFileRoute("/_authenticated/staff/notifications")({
  head: () => ({ meta: [{ title: "Notifications équipe — ElooGo" }, { name: "description", content: "Toutes les notifications destinées aux collaborateurs ElooGo." }] }),
  component: () => <MfaGate><PlatformNotificationsPage /></MfaGate>,
});

type Item = { id: string; user_id: string; event_key: string; title: string; body: string; action_url: string; created_at: string; read_at: string | null };
const SUPPORT_EVENT_FILTER = "event_key.like.support.%,event_key.like.platform.support.%,event_key.like.public.support.%,event_key.like.platform.public.%";
const isSupportNotification = (item: Pick<Item, "event_key">) => /^(support\.|platform\.support\.|public\.support\.|platform\.public\.)/i.test(item.event_key || "");

function PlatformNotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const supportScope = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("scope") === "support";
  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!active || !auth.user) { setLoading(false); return; }
      setUserId(auth.user.id);
      const { data, error } = await db.from("platform_notifications").select("id,user_id,event_key,title,body,action_url,created_at,read_at").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(200);
      const scopedQuery = supportScope ? await db.from("platform_notifications").select("id,user_id,event_key,title,body,action_url,created_at,read_at").eq("user_id", auth.user.id).or(SUPPORT_EVENT_FILTER).order("created_at", { ascending: false }).limit(200) : null;
      if (active && !error) setItems(((supportScope ? scopedQuery?.data : data) || []) as Item[]);
      setLoading(false);
      channel = supabase.channel(`platform-notifications-page-${auth.user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "platform_notifications", filter: `user_id=eq.${auth.user.id}` }, payload => {
          if (payload.eventType === "DELETE") {
            const old = payload.old as { id?: string };
            setItems(previous => previous.filter(item => item.id !== old.id));
          } else {
            const row = payload.new as Item;
            if (!supportScope || isSupportNotification(row)) setItems(previous => [row, ...previous.filter(item => item.id !== row.id)].sort((a,b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0,200));
            else setItems(previous => previous.filter(item => item.id !== row.id));
          }
        }).subscribe();
    })();
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, []);
  const unread = items.filter(item => !item.read_at).length;
  async function markRead(item: Item) {
    if (!item.read_at) {
      const readAt = new Date().toISOString();
      const { error } = await db.from("platform_notifications").update({ read_at: readAt }).eq("id", item.id).eq("user_id", userId);
      if (error) return;
      setItems(previous => previous.map(row => row.id === item.id ? { ...row, read_at: readAt } : row));
    }
    if (supportScope && isSupportNotification(item)) {
      const conversationId = item.action_url?.match(/[?&](?:conversation|contact)=([0-9a-f-]{36})/i)?.[1];
      void navigate({ to: (conversationId ? `/support?section=inbox&conversation=${conversationId}` : "/support?section=inbox") as never });
      return;
    }
    if (item.action_url?.startsWith("/") && !item.action_url.startsWith("//")) void navigate({ to: item.action_url as never });
  }
  async function markAll() {
    const readAt = new Date().toISOString();
    const { error } = await db.from("platform_notifications").update({ read_at: readAt }).eq("user_id", userId).is("read_at", null);
    if (!error) setItems(previous => previous.map(item => item.read_at ? item : { ...item, read_at: readAt }));
  }
  return <main className="mx-auto w-full max-w-4xl space-y-6 p-4 pb-24 md:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Button variant="outline" size="icon" aria-label="Retour" onClick={() => void navigate({ to: supportScope ? "/support" : "/staff" })}><ArrowLeft className="h-4 w-4"/></Button><div><h1 className="text-2xl font-bold tracking-tight">{supportScope ? "Notifications du support" : "Toutes les notifications"}</h1><p className="text-sm text-muted-foreground">{unread} non lue(s) · notifications qui vous sont destinées</p></div></div>{unread > 0 && <Button onClick={() => void markAll()}><CheckCheck className="mr-2 h-4 w-4"/>Tout marquer comme lu</Button>}</div>
    <section className="border-y">
      {loading && <div className="grid place-items-center p-10"><LoaderCircle className="h-5 w-5 animate-spin"/></div>}
      {!loading && items.length === 0 && <div className="p-12 text-center"><Bell className="mx-auto h-9 w-9 text-muted-foreground/50"/><h2 className="mt-3 font-semibold">Aucune notification</h2><p className="mt-1 text-sm text-muted-foreground">Les alertes qui vous sont destinées apparaîtront ici.</p></div>}
      {items.map(item => <button key={item.id} type="button" onClick={() => void markRead(item)} className={`flex w-full gap-4 border-b p-4 text-left transition hover:bg-muted/50 last:border-0 ${item.read_at ? "" : "bg-primary/[0.045]"}`}><span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`}/><span className="min-w-0 flex-1"><span className="block font-semibold">{item.title}</span><span className="mt-1 block text-sm text-muted-foreground">{item.body}</span><span className="mt-2 block text-xs text-muted-foreground">{new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}{item.read_at ? " · Lue" : " · Non lue"}</span></span></button>)}
    </section>
  </main>;
}
