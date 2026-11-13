import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Image as ImageIcon } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageField } from "@/components/forms/ImageField";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/app/$slug/menu")({
  head: () => ({
    meta: [
      { title: "Menu & Carte — ElooGo" },
      { name: "description", content: "Gestion de la carte restaurant." },
      { property: "og:title", content: "Menu & Carte — ElooGo" },
      { property: "og:description", content: "Gestion de la carte restaurant." },
    ],
  }),
  component: MenuPage,
});

async function syncSocialMenuItem(tenantId: string, sourceId: string) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return;
  const response = await fetch("/api/social", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ action: "sync", tenantId, sourceType: "menu_item", sourceId }) });
  if (!response.ok) throw new Error("La synchronisation sociale n’a pas pu démarrer.");
  return await response.json() as { synced?: number; results?: { provider?: string; ok: boolean; status?: string; error?: string; message?: string }[] };
}

type Item = {
  id?: string;
  category_id: string | null;
  name: string;
  description: string;
  price: number;
  image_url: string;
  allergens: string[];
  available: boolean;
};

function MenuPage() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Item | null>(null);
  const [cat, setCat] = useState("");

  const { data } = useQuery({
    queryKey: ["menu", tenant.id],
    queryFn: async () => {
      const [c, i] = await Promise.all([
        db.from("menu_categories").select("*").eq("tenant_id", tenant.id).order("sort"),
        db.from("menu_items").select("*").eq("tenant_id", tenant.id).order("sort"),
      ]);
      return { cats: c.data ?? [], items: (i.data ?? []) as (Item & { id: string })[] };
    },
  });

  if (!can("menu.manage")) return <Forbidden />;

  const refresh = () => qc.invalidateQueries({ queryKey: ["menu", tenant.id] });

  async function addCat() {
    if (!cat.trim()) return;
    const { error } = await db
      .from("menu_categories")
      .insert({ tenant_id: tenant.id, name: cat.trim(), sort: (data?.cats.length ?? 0) + 1 });
    if (error) return toast.error(friendlyError(error));
    setCat("");
    refresh();
  }

  async function delCat(id: string) {
    if (!confirm("Supprimer cette catégorie ? Les plats rattachés passeront en 'Sans catégorie'.")) return;
    await db.from("menu_categories").delete().eq("id", id);
    refresh();
  }

  async function save(it: Item) {
    const row = {
      ...it,
      tenant_id: tenant.id,
      price: Number(it.price) || 0,
      image_url: it.image_url || null,
    };
    const { data: savedItem, error } = it.id
      ? await db.from("menu_items").update(row).eq("id", it.id).select("id").maybeSingle()
      : await db.from("menu_items").insert(row).select("id").maybeSingle();
    if (error) return toast.error(friendlyError(error));
    toast.success("Plat enregistré");
    if (row.available && savedItem?.id) {
      void syncSocialMenuItem(tenant.id, String(savedItem.id)).then((result) => {
        const outcomes = result?.results ?? [];
        const succeeded = outcomes.filter((item) => item.ok);
        const manual = outcomes.filter((item) => item.error === "manual_consent_required");
        const failed = outcomes.filter((item) => !item.ok && item.error !== "manual_consent_required");
        const names = (items: typeof outcomes) => items.map((item) => item.provider === "facebook" ? "Facebook" : item.provider === "instagram" ? "Instagram" : item.provider === "tiktok" ? "TikTok" : item.provider || "Réseau social").join(", ");
        if (failed.length) {
          const reasons = failed.map((item) => item.message || item.error || "échec").join(" ; ");
          toast.warning("Plat enregistré. Publication réussie : " + (names(succeeded) || "aucune") + " ; échec : " + names(failed) + " — " + reasons);
        } else if (manual.length) {
          toast.success("Plat enregistré. Publication automatique réussie : " + (names(succeeded) || "aucune") + ". TikTok : ouvrez Réseaux sociaux pour confirmer la publication.");
        } else if (succeeded.length) {
          toast.success("Plat publié automatiquement sur " + names(succeeded) + ".");
        }
      }).catch(() => toast.warning("Plat enregistré ; la synchronisation sociale sera à relancer."));
    }
    setEdit(null);
    refresh();
  }

  async function toggle(it: Item & { id: string }) {
    const { error } = await db.from("menu_items").update({ available: !it.available }).eq("id", it.id);
    if (error) return toast.error(friendlyError(error));
    if (!it.available) void syncSocialMenuItem(tenant.id, it.id).catch(() => toast.warning("Disponibilité mise à jour ; la synchronisation sociale n’a pas pu démarrer."));
    refresh();
  }

  async function del(id: string) {
    if (!confirm("Supprimer ce plat ?")) return;
    await db.from("menu_items").delete().eq("id", id);
    refresh();
  }

  const blank = (category_id: string | null): Item => ({
    category_id,
    name: "",
    description: "",
    price: 0,
    image_url: "",
    allergens: [],
    available: true,
  });

  return (
    <div className="max-w-full overflow-hidden animate-rise">
      <PageHeader
        title="Menu & Carte du Restaurant"
        desc="Gérez les catégories, les plats et la disponibilité en direct sur votre site et pour les commandes."
      />

      {/* Ajout rapide de catégorie */}
      <div className="mb-6 flex flex-col sm:flex-row max-w-md gap-2">
        <Input
          placeholder="Nouvelle catégorie (ex: Entrées, Grillades, Boissons)"
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="h-10 text-sm"
        />
        <Button onClick={addCat} disabled={!cat.trim()} className="h-10 shrink-0 font-medium">
          Ajouter catégorie
        </Button>
      </div>

      <div className="space-y-6">
        {[...(data?.cats ?? []), { id: null, name: "Sans catégorie" }].map((c) => {
          const items = data?.items.filter((i) => i.category_id === c.id) ?? [];
          if (c.id === null && items.length === 0) return null;

          return (
            <section key={c.id ?? "none"} className="rounded-2xl border bg-card p-4 sm:p-6 shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-foreground">{c.name}</h2>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                    {items.length} plat{items.length > 1 ? "s" : ""}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="default"
                    className="h-8 text-xs font-semibold gap-1"
                    onClick={() => setEdit(blank(c.id))}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter un plat
                  </Button>
                  {c.id && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                      onClick={() => delCat(c.id!)}
                      aria-label="Supprimer la catégorie"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Liste responsive des plats : grille sur mobile pour éviter le tassement vertical des noms */}
              <div className="mt-4 grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2">
                {items.map((i) => (
                  <div
                    key={i.id}
                    className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 rounded-xl border p-3.5 transition ${
                      i.available ? "bg-background hover:border-primary/40" : "bg-muted/30 opacity-70"
                    }`}
                  >
                    <div className="flex items-center gap-3 w-full sm:w-auto min-w-0">
                      {i.image_url ? (
                        /\.(mp4|mov|webm)(?:[?#]|$)/i.test(i.image_url)
                          ? <video src={i.image_url} className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl object-cover border" muted playsInline preload="metadata" />
                          : <img src={i.image_url} alt={i.name} className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl object-cover border" loading="lazy" />
                      ) : (
                        <div className="grid h-14 w-14 sm:h-16 sm:w-16 shrink-0 place-items-center rounded-xl bg-muted border text-muted-foreground">
                          <ImageIcon className="h-5 w-5 opacity-40" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p
                          className={`font-semibold text-sm sm:text-base leading-snug break-words ${
                            i.available ? "text-foreground" : "text-muted-foreground line-through"
                          }`}
                        >
                          {i.name}
                        </p>
                        {i.description && (
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground break-words">
                            {i.description}
                          </p>
                        )}
                        <p className="mt-1 font-bold text-sm text-primary">
                          {formatMoney(Number(i.price), tenant.currency)}
                        </p>
                      </div>
                    </div>

                    {/* Actions & Disponibilité toujours claires et sans écrasement */}
                    <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto border-t sm:border-t-0 pt-2 sm:pt-0 shrink-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground sm:hidden">
                          {i.available ? "Disponible" : "Épuisé"}
                        </span>
                        <Switch
                          checked={i.available}
                          onCheckedChange={() => toggle(i)}
                          aria-label="Disponible"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-foreground/80 hover:text-foreground"
                          onClick={() =>
                            setEdit({ ...i, description: i.description ?? "", image_url: i.image_url ?? "" })
                          }
                          aria-label="Modifier"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive hover:bg-destructive/10"
                          onClick={() => del(i.id)}
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}

                {items.length === 0 && (
                  <p className="py-4 text-xs sm:text-sm text-muted-foreground col-span-full">
                    Aucun plat dans cette catégorie pour le moment.
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Modal d'édition / création de plat */}
      {edit && (
        <Dialog open onOpenChange={(o) => !o && setEdit(null)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{edit.id ? "Modifier le plat" : "Ajouter un nouveau plat"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label>Nom du plat</Label>
                <Input
                  placeholder="Ex: Riz au gras royal, Poulet braisé..."
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Description & Ingrédients</Label>
                <Textarea
                  placeholder="Ex: Préparé avec nos épices maison, servi avec frites..."
                  value={edit.description}
                  onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                  rows={3}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Prix ({tenant.currency})</Label>
                  <Input
                    type="number"
                    min={0}
                    value={edit.price}
                    onChange={(e) => setEdit({ ...edit, price: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Catégorie</Label>
                  <select
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    value={edit.category_id ?? ""}
                    onChange={(e) => setEdit({ ...edit, category_id: e.target.value || null })}
                  >
                    <option value="">Aucune</option>
                    {data?.cats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <ImageField
                label="Photo ou vidéo du plat"
                tenantId={tenant.id}
                value={edit.image_url}
                onChange={(v) => setEdit({ ...edit, image_url: v })}
                socialCompatible
                allowVideo
              />

              <div className="space-y-1.5">
                <Label>Allergènes (optionnel, séparés par virgules)</Label>
                <Input
                  placeholder="Ex: Arachides, Gluten, Lactose"
                  value={edit.allergens.join(", ")}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      allergens: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </div>

              <Button
                className="w-full font-semibold"
                disabled={!edit.name.trim()}
                onClick={() => save(edit)}
              >
                Enregistrer le plat
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
