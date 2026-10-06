import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, Phone } from "lucide-react";
import { db } from "@/lib/db";
import { formatMoney, t } from "@/lib/i18n";
import { LiveMap, distanceKm } from "@/components/LiveMap";

export const Route = createFileRoute("/track/$token")({
  head: () => ({
    meta: [
      { title: "Suivi de commande" },
      { name: "description", content: "Suivez votre commande et votre livreur en temps réel." },
      { property: "og:title", content: "Suivi de commande" },
      { property: "og:description", content: "Suivi en temps réel." },
      { name: "robots", content: "noindex" },
    ],
  }),
  ssr: false,
  component: Track,
});

type Tracking = {
  number: number; type: string; status: string; items: { name: string; qty: number }[]; total: number; currency: string; restaurant: string; slug: string;
  restaurant_phone?: string; dest_lat?: number; dest_lng?: number; delivery_address?: string; driver_name?: string; driver_phone?: string;
  driver_lat?: number; driver_lng?: number; driver_path: [number, number][]; driver_updated_at?: string;
};

const FLOW: Record<string, string[]> = {
  delivery: ["received", "preparing", "ready", "out_for_delivery", "delivered"],
  takeaway: ["received", "preparing", "ready", "completed"],
  dine_in: ["received", "preparing", "ready", "completed"],
};

function Track() {
  const { token } = Route.useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["track", token],
    queryFn: async () => (await db.rpc("get_order_tracking", { p_token: token })).data as Tracking | null,
    refetchInterval: (q) => (["delivered", "completed", "cancelled"].includes(q.state.data?.status ?? "") ? false : 5000),
  });
  if (isLoading) return <div className="p-10 text-center text-muted-foreground">Chargement…</div>;
  if (!data) return <div className="p-10 text-center">Commande introuvable.</div>;
  const flow = FLOW[data.type] ?? FLOW.takeaway;
  const idx = flow.indexOf(data.status);
  const driver: [number, number] | null = data.driver_lat ? [data.driver_lat, data.driver_lng!] : null;
  const dest: [number, number] | null = data.dest_lat ? [data.dest_lat, data.dest_lng!] : null;
  const eta = driver && dest ? Math.max(1, Math.round((distanceKm(driver, dest) / 25) * 60)) : null;

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-5 py-8">
      <Link to="/s/$slug" params={{ slug: data.slug }} className="text-sm text-primary">← {data.restaurant}</Link>
      <h1 className="mt-4 text-3xl font-semibold">Commande #{data.number}</h1>
      <p className="text-muted-foreground">{data.status === "cancelled" ? "Commande annulée" : t(`status.${data.status}`)}</p>
      <ol className="mt-6 space-y-3">
        {flow.map((s, i) => (
          <li key={s} className="flex items-center gap-3">
            <span className={`grid h-7 w-7 place-items-center rounded-full text-xs ${i <= idx ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{i < idx || (i === idx && i === flow.length - 1) ? <Check className="h-4 w-4" /> : i + 1}</span>
            <span className={i <= idx ? "font-medium" : "text-muted-foreground"}>{t(`status.${s}`)}</span>
          </li>
        ))}
      </ol>
      {data.type === "delivery" && (
        <section className="mt-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{data.driver_name ? `Livreur : ${data.driver_name}` : "Livreur bientôt assigné"}</p>
            {eta && data.status === "out_for_delivery" && <p className="rounded-full bg-accent px-3 py-1 text-sm font-semibold text-accent-foreground">Arrivée estimée ≈ {eta} min</p>}
          </div>
          {driver || dest ? <LiveMap className="h-80 w-full overflow-hidden rounded-xl border" driver={driver} dest={dest} path={data.driver_path} /> : <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">La carte apparaîtra dès que le livreur démarrera la course.</p>}
          {data.driver_updated_at && <p className="mt-2 text-xs text-muted-foreground">Position mise à jour à {new Date(data.driver_updated_at).toLocaleTimeString("fr-FR")}</p>}
          {data.driver_phone && <a href={`tel:${data.driver_phone}`} className="mt-3 inline-flex items-center gap-2 text-primary"><Phone className="h-4 w-4" />Appeler le livreur</a>}
        </section>
      )}
      <section className="mt-8 rounded-xl border bg-card p-5 text-sm">
        <ul className="space-y-1">{data.items.map((i, k) => <li key={k}>{i.qty} × {i.name}</li>)}</ul>
        <p className="mt-3 border-t pt-3 font-semibold">Total : {formatMoney(Number(data.total), data.currency)}</p>
        {data.restaurant_phone && <a href={`tel:${data.restaurant_phone}`} className="mt-2 inline-flex items-center gap-2 text-primary"><Phone className="h-4 w-4" />Appeler le restaurant</a>}
      </section>
      <p className="mt-4 text-xs text-muted-foreground">Gardez ce lien pour suivre votre commande.</p>
    </div>
  );
}
