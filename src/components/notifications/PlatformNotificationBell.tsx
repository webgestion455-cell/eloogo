import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type Item = { id: string; user_id: string; title: string; body: string; action_url: string; created_at: string; read_at: string | null };

export function PlatformNotificationBell() {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!active || !auth.user) return;
      setUserId(auth.user.id);
      const { data } = await db.from("platform_notifications").select("id,user_id,title,body,action_url,created_at,read_at").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(30);
      if (active) setItems((data || []) as Item[]);
      channel = supabase.channel(`platform-notifications-${auth.user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "platform_notifications", filter: `user_id=eq.${auth.user.id}` }, payload => {
          const row = payload.new as Item;
          if (payload.eventType === "DELETE") {
            const old = payload.old as { id?: string };
            setItems(previous => previous.filter(item => item.id !== old.id));
          } else setItems(previous => [row, ...previous.filter(item => item.id !== row.id)].sort((a,b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0,30));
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
    if (item.action_url?.startsWith("/") && !item.action_url.startsWith("//")) window.location.assign(item.action_url);
  }
  async function markAll() {
    const readAt = new Date().toISOString();
    const { error } = await db.from("platform_notifications").update({ read_at: readAt }).eq("user_id", userId).is("read_at", null);
    if (!error) setItems(previous => previous.map(item => item.read_at ? item : { ...item, read_at: readAt }));
  }
  return <div className="relative">
    <Button type="button" variant="outline" size="icon" className="relative rounded-full" aria-label={`Notifications équipe ${unread}`} onClick={() => setOpen(value => !value)}><Bell className="h-4 w-4"/>{unread > 0 && <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unread > 99 ? "99+" : unread}</span>}</Button>
    {open && <div className="absolute right-0 top-12 z-50 flex max-h-[70vh] w-[min(92vw,360px)] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl">
      <div className="flex items-center justify-between border-b p-3"><div><h2 className="font-semibold">Notifications équipe</h2><p className="text-xs text-muted-foreground">{unread} non lue(s)</p></div>{unread > 0 && <Button size="icon" variant="ghost" aria-label="Tout marquer comme lu" onClick={() => void markAll()}><CheckCheck className="h-4 w-4"/></Button>}</div>
      <div className="overflow-y-auto">{items.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Aucune notification pour le moment.</p> : items.map(item => <button key={item.id} type="button" onClick={() => void markRead(item)} className={`flex w-full gap-3 border-b p-3 text-left hover:bg-muted/50 ${item.read_at ? "" : "bg-primary/[0.045]"}`}><span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`}/><span><span className="block text-sm font-semibold">{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.body}</span></span></button>)}</div>
      <div className="border-t p-2 text-center"><Button asChild variant="link" size="sm" onClick={() => setOpen(false)}><Link to="/staff/notifications">Voir toutes les notifications</Link></Button></div>
    </div>}
  </div>;
}
