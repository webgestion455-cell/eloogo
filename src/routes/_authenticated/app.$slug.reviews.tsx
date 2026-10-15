import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, Clock3, EyeOff, MessageSquareText, Star, Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/_authenticated/app/$slug/reviews")({
  head: () => ({ meta: [{ title: "Avis clients — ElooGo" }, { name: "description", content: "Modérez les avis reçus sur votre site public." }] }),
  component: ReviewsManagement,
});

type Review = {
  id: string;
  author: string;
  rating: number;
  comment: string | null;
  approved: boolean;
  created_at: string;
};

function ReviewsManagement() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "pending" | "published">("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["reviews-moderation", tenant.id],
    queryFn: async () => {
      const { data, error } = await db.from("reviews").select("id,author,rating,comment,approved,created_at")
        .eq("tenant_id", tenant.id).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Review[];
    },
  });
  if (!can("site.edit") && !can("marketing.manage")) return <Forbidden />;

  const reviews = (data ?? []).filter((review) => filter === "all" || (filter === "pending" ? !review.approved : review.approved));
  const pendingCount = (data ?? []).filter((review) => !review.approved).length;
  const refresh = () => qc.invalidateQueries({ queryKey: ["reviews-moderation", tenant.id] });

  async function moderate(review: Review, approved: boolean) {
    setBusyId(review.id);
    const { error } = await db.from("reviews").update({ approved }).eq("id", review.id).eq("tenant_id", tenant.id);
    setBusyId(null);
    if (error) return toast.error(friendlyError(error));
    toast.success(approved ? "Avis publié sur le site public." : "Avis masqué du site public.");
    refresh();
  }

  async function remove(review: Review) {
    if (!window.confirm(`Supprimer définitivement l'avis de ${review.author} ?`)) return;
    setBusyId(review.id);
    const { error } = await db.from("reviews").delete().eq("id", review.id).eq("tenant_id", tenant.id);
    setBusyId(null);
    if (error) return toast.error(friendlyError(error));
    toast.success("Avis supprimé.");
    refresh();
  }

  return (
    <>
      <PageHeader title="Avis clients" desc="Examinez les avis reçus et choisissez ceux qui apparaissent sur votre site public." />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">Total des avis</p><p className="mt-1 text-2xl font-bold">{data?.length ?? 0}</p></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">À examiner</p><p className="mt-1 text-2xl font-bold">{pendingCount}</p></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">Publiés</p><p className="mt-1 text-2xl font-bold">{(data ?? []).length - pendingCount}</p></div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {([{ id: "pending", label: "À examiner" }, { id: "published", label: "Publiés" }, { id: "all", label: "Tous les avis" }] as const).map((item) =>
          <Button key={item.id} size="sm" variant={filter === item.id ? "default" : "outline"} onClick={() => setFilter(item.id)}>{item.label}</Button>
        )}
      </div>
      {isLoading ? <div className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">Chargement des avis…</div>
        : error ? <div className="rounded-2xl border border-destructive/30 bg-card p-6 text-sm text-destructive">Impossible de charger les avis. Actualisez la page ou réessayez plus tard.</div>
        : reviews.length === 0 ? <div className="rounded-2xl border border-dashed bg-card p-10 text-center"><MessageSquareText className="mx-auto h-8 w-8 text-muted-foreground" /><h2 className="mt-3 font-semibold">{filter === "pending" ? "Aucun avis à examiner" : "Aucun avis dans cette vue"}</h2><p className="mt-1 text-sm text-muted-foreground">Les nouveaux avis envoyés depuis le site public apparaîtront ici en attente de validation.</p></div>
        : <div className="grid gap-3 lg:grid-cols-2">
          {reviews.map((review) => <article key={review.id} className="rounded-2xl border bg-card p-5 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="truncate font-semibold">{review.author}</p><div className="mt-1 flex items-center gap-1 text-amber-500" aria-label={`${review.rating} étoiles sur 5`}>{Array.from({ length: review.rating }).map((_, index) => <Star key={index} className="h-4 w-4 fill-current" />)}<span className="ml-1 text-xs text-muted-foreground">{review.rating}/5</span></div></div>
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${review.approved ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/10 text-amber-800 dark:text-amber-200"}`}>{review.approved ? <Check className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}{review.approved ? "Publié" : "À valider"}</span>
            </div>
            <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{review.comment?.trim() || "Aucun commentaire fourni."}</p>
            <p className="mt-4 text-xs text-muted-foreground">{new Intl.DateTimeFormat(tenant.locale === "en" ? "en" : "fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(review.created_at))}</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <div className="flex items-center gap-2"><Switch checked={review.approved} disabled={busyId === review.id} onCheckedChange={(checked) => void moderate(review, checked)} /><span className="text-xs text-muted-foreground">{review.approved ? "Visible publiquement" : "Masqué du site"}</span></div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={busyId === review.id} onClick={() => void moderate(review, !review.approved)}>{review.approved ? <><EyeOff className="mr-1.5 h-4 w-4" />Masquer</> : <><Check className="mr-1.5 h-4 w-4" />Valider et publier</>}</Button>
                <Button size="icon" variant="ghost" aria-label="Supprimer l'avis" disabled={busyId === review.id} onClick={() => void remove(review)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          </article>)}
        </div>}
    </>
  );
}
