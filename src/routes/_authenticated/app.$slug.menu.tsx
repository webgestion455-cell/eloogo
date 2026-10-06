import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Pencil } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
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
  head: () => ({ meta: [{ title: "Menu — Vitrelo" }, { name: "description", content: "Gestion de la carte." }, { property: "og:title", content: "Menu — Vitrelo" }, { property: "og:description", content: "Gestion de la carte." }] }),
  component: MenuPage,
});

type Item = { id?: string; category_id: string | null; name: string; description: string; price: number; image_url: string; allergens: string[]; available: boolean };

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
    const { error } = await db.from("menu_categories").insert({ tenant_id: tenant.id, name: cat.trim(), sort: (data?.cats.length ?? 0) + 1 });
    if (error) return toast.error(friendlyError(error));
    setCat(""); refresh();
  }
  async function delCat(id: string) {
    if (!confirm("Supprimer cette catégorie ? Les plats resteront sans catégorie.")) return;
    await db.from("menu_categories").delete().eq("id", id); refresh();
  }
  async function save(it: Item) {
    const row = { ...it, tenant_id: tenant.id, price: Number(it.price) || 0, image_url: it.image_url || null };
    const { error } = it.id ? await db.from("menu_items").update(row).eq("id", it.id) : await db.from("menu_items").insert(row);
    if (error) return toast.error(friendlyError(error));
    toast.success("Enregistré"); setEdit(null); refresh();
  }
  async function toggle(it: Item & { id: string }) {
    await db.from("menu_items").update({ available: !it.available }).eq("id", it.id); refresh();
  }
  async function del(id: string) {
    if (!confirm("Supprimer ce plat ?")) return;
    await db.from("menu_items").delete().eq("id", id); refresh();
  }

  const blank = (category_id: string | null): Item => ({ category_id, name: "", description: "", price: 0, image_url: "", allergens: [], available: true });

  return (
    <>
      <PageHeader title="Menu" desc="Votre carte, visible sur votre site et pour la prise de commande." />
      <div className="mb-6 flex max-w-md gap-2"><Input placeholder="Nouvelle catégorie" value={cat} onChange={(e) => setCat(e.target.value)} /><Button onClick={addCat}>Ajouter</Button></div>
      <div className="space-y-6">
        {[...(data?.cats ?? []), { id: null, name: "Sans catégorie" }].map((c) => {
          const items = data?.items.filter((i) => i.category_id === c.id) ?? [];
          if (c.id === null && items.length === 0) return null;
          return (
            <section key={c.id ?? "none"} className="rounded-xl border bg-card p-5 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-foreground">{c.name}</h2>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => setEdit(blank(c.id))}><Plus className="mr-1 h-4 w-4" />Plat</Button>
                  {c.id && <Button size="sm" variant="ghost" onClick={() => delCat(c.id!)} aria-label="Supprimer"><Trash2 className="h-4 w-4" /></Button>}
                </div>
              </div>
              <ul className="mt-3 divide-y">
                {items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-3">
                    {i.image_url ? <img src={i.image_url} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" loading="lazy" /> : <div className="h-12 w-12 shrink-0 rounded-lg bg-muted" />}
                    <div className="min-w-0 flex-1"><p className={`font-medium ${i.available ? "text-foreground" : "text-muted-foreground line-through"}`}>{i.name}</p><p className="truncate text-xs text-muted-foreground">{i.description}</p></div>
                    <span className="shrink-0 text-sm font-medium">{formatMoney(Number(i.price), tenant.currency)}</span>
                    <Switch checked={i.available} onCheckedChange={() => toggle(i)} aria-label="Disponible" />
                    <Button size="icon" variant="ghost" onClick={() => setEdit({ ...i, description: i.description ?? "", image_url: i.image_url ?? "" })} aria-label="Modifier"><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => del(i.id)} aria-label="Supprimer"><Trash2 className="h-4 w-4" /></Button>
                  </li>
                ))}
                {items.length === 0 && <li className="py-3 text-sm text-muted-foreground">Aucun plat.</li>}
              </ul>
            </section>
          );
        })}
      </div>
      {edit && (
        <Dialog open onOpenChange={(o) => !o && setEdit(null)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{edit.id ? "Modifier le plat" : "Nouveau plat"}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5"><Label>Nom</Label><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Description</Label><Textarea value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label>Prix ({tenant.currency})</Label><Input type="number" min={0} value={edit.price} onChange={(e) => setEdit({ ...edit, price: Number(e.target.value) })} /></div>
                <div className="space-y-1.5"><Label>Catégorie</Label>
                  <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={edit.category_id ?? ""} onChange={(e) => setEdit({ ...edit, category_id: e.target.value || null })}>
                    <option value="">Aucune</option>{data?.cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>
              <ImageField label="Photo du plat" tenantId={tenant.id} value={edit.image_url} onChange={(v) => setEdit({ ...edit, image_url: v })} />
              <div className="space-y-1.5"><Label>Allergènes (séparés par des virgules)</Label><Input value={edit.allergens.join(", ")} onChange={(e) => setEdit({ ...edit, allergens: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></div>
              <Button className="w-full" disabled={!edit.name.trim()} onClick={() => save(edit)}>Enregistrer</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
