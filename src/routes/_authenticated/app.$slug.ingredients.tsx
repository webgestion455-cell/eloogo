import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Boxes, ChefHat, CircleAlert, Pencil, Plus, Save, TrendingUp } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney, formatDateTime } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/app/$slug/ingredients")({
  head: () => ({ meta: [{ title: "Stock & fiches techniques — ElooGo" }, { name: "description", content: "Gérez les ingrédients, les mouvements de stock et le coût matière de chaque plat." }] }),
  component: RestaurantIngredients,
});

type Ingredient = { id: string; name: string; unit: string; stock_quantity: number; min_stock_quantity: number; unit_cost: number; supplier: string | null; active: boolean };
type Recipe = { id: string; menu_item_id: string; instructions: string };
type RecipeLine = { id: string; recipe_id: string; ingredient_id: string; quantity: number };
type MenuItem = { id: string; name: string; price: number };

function RestaurantIngredients() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [editId, setEditId] = useState("");
  const [ingredient, setIngredient] = useState({ name: "", unit: "kg", min_stock_quantity: "1", unit_cost: "0", supplier: "" });
  const [movement, setMovement] = useState({ ingredient_id: "", direction: "in", quantity: "1", unit_cost: "0", reason: "" });
  const [menuItemId, setMenuItemId] = useState("");
  const [instructions, setInstructions] = useState("");
  const [line, setLine] = useState({ ingredient_id: "", quantity: "0.1" });

  const { data, isLoading } = useQuery({
    queryKey: ["restaurant-inventory", tenant.id],
    queryFn: async () => {
      const [ingredients, items, recipes, lines, movements] = await Promise.all([
        db.from("restaurant_ingredients").select("*").eq("tenant_id", tenant.id).order("name"),
        db.from("menu_items").select("id, name, price").eq("tenant_id", tenant.id).order("name"),
        db.from("restaurant_recipes").select("*").eq("tenant_id", tenant.id),
        db.from("restaurant_recipe_lines").select("*").eq("tenant_id", tenant.id),
        db.from("restaurant_ingredient_movements").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(15),
      ]);
      const firstError = ingredients.error || items.error || recipes.error || lines.error || movements.error;
      if (firstError) throw firstError;
      return {
        ingredients: (ingredients.data ?? []) as Ingredient[],
        items: (items.data ?? []) as MenuItem[],
        recipes: (recipes.data ?? []) as Recipe[],
        lines: (lines.data ?? []) as RecipeLine[],
        movements: movements.data ?? [],
      };
    },
  });

  const ingredients = data?.ingredients ?? [];
  const items = data?.items ?? [];
  const recipes = data?.recipes ?? [];
  const lines = data?.lines ?? [];
  const movements = data?.movements ?? [];
  const activeIngredients = ingredients.filter((x) => x.active);
  const activeRecipe = recipes.find((r) => r.menu_item_id === menuItemId);
  const recipeLines = lines.filter((x) => x.recipe_id === activeRecipe?.id);
  const ingredientById = useMemo(() => new Map(ingredients.map((x) => [x.id, x])), [ingredients]);
  const itemById = useMemo(() => new Map(items.map((x) => [x.id, x])), [items]);
  const recipeCost = recipeLines.reduce((sum, row) => sum + Number(row.quantity) * Number(ingredientById.get(row.ingredient_id)?.unit_cost ?? 0), 0);
  const lowStock = ingredients.filter((x) => x.active && Number(x.stock_quantity) <= Number(x.min_stock_quantity));
  const stockValue = ingredients.reduce((sum, x) => sum + Number(x.stock_quantity) * Number(x.unit_cost), 0);
  const money = (amount: number) => formatMoney(amount, tenant.currency, tenant.locale);

  if (!can("inventory.manage")) return <Forbidden />;

  const refresh = () => qc.invalidateQueries({ queryKey: ["restaurant-inventory", tenant.id] });

  async function saveIngredient() {
    if (ingredient.name.trim().length < 2 || !ingredient.unit.trim()) return toast.error("Renseignez le nom et l'unité de l'ingrédient.");
    const payload = {
      tenant_id: tenant.id,
      name: ingredient.name.trim(),
      unit: ingredient.unit.trim(),
      min_stock_quantity: Math.max(0, Number(ingredient.min_stock_quantity) || 0),
      unit_cost: Math.max(0, Number(ingredient.unit_cost) || 0),
      supplier: ingredient.supplier.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const result = editId
      ? await db.from("restaurant_ingredients").update(payload).eq("id", editId).eq("tenant_id", tenant.id)
      : await db.from("restaurant_ingredients").insert({ ...payload, stock_quantity: 0, active: true });
    if (result.error) return toast.error(friendlyError(result.error));
    toast.success(editId ? "Ingrédient mis à jour." : "Ingrédient ajouté. Enregistrez ensuite son stock initial.");
    setEditId("");
    setIngredient({ name: "", unit: "kg", min_stock_quantity: "1", unit_cost: "0", supplier: "" });
    refresh();
  }

  async function recordMovement() {
    const qty = Number(movement.quantity);
    if (!movement.ingredient_id || !Number.isFinite(qty) || qty <= 0 || movement.reason.trim().length < 2) {
      return toast.error("Choisissez un ingrédient, une quantité positive et un motif.");
    }
    const selected = ingredientById.get(movement.ingredient_id);
    const { error } = await db.from("restaurant_ingredient_movements").insert({
      tenant_id: tenant.id,
      ingredient_id: movement.ingredient_id,
      direction: movement.direction,
      quantity: qty,
      unit_cost: movement.direction === "in" ? Math.max(0, Number(movement.unit_cost) || 0) : Number(selected?.unit_cost ?? 0),
      reason: movement.reason.trim(),
    });
    if (error) return toast.error(friendlyError(error));
    toast.success("Mouvement de stock enregistré.");
    setMovement({ ...movement, quantity: "1", unit_cost: String(selected?.unit_cost ?? 0), reason: "" });
    refresh();
  }

  async function saveRecipe() {
    if (!menuItemId) return toast.error("Choisissez un plat de la carte.");
    const { error } = await db.from("restaurant_recipes").upsert({
      tenant_id: tenant.id, menu_item_id: menuItemId, instructions: instructions.trim(), updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id,menu_item_id" });
    if (error) return toast.error(friendlyError(error));
    toast.success("Fiche technique enregistrée.");
    refresh();
  }

  async function addRecipeLine() {
    if (!menuItemId || !line.ingredient_id || Number(line.quantity) <= 0) return toast.error("Choisissez un plat, un ingrédient et une quantité positive.");
    const { data: recipe, error: recipeError } = await db.from("restaurant_recipes").upsert({
      tenant_id: tenant.id, menu_item_id: menuItemId, instructions: instructions.trim(), updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id,menu_item_id" }).select("id").single();
    if (recipeError || !recipe) return toast.error(friendlyError(recipeError ?? new Error("recipe_not_found")));
    const { error } = await db.from("restaurant_recipe_lines").upsert({
      tenant_id: tenant.id, recipe_id: recipe.id, ingredient_id: line.ingredient_id, quantity: Number(line.quantity),
    }, { onConflict: "recipe_id,ingredient_id" });
    if (error) return toast.error(friendlyError(error));
    toast.success("Ingrédient ajouté à la fiche technique.");
    setLine({ ...line, quantity: "0.1" });
    refresh();
  }

  async function removeRecipeLine(id: string) {
    const { error } = await db.from("restaurant_recipe_lines").delete().eq("id", id).eq("tenant_id", tenant.id);
    if (error) return toast.error(friendlyError(error));
    refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Stock & fiches techniques" desc="Suivez vos matières premières, enregistrez les entrées et pertes, puis calculez le coût matière et la marge brute de chaque plat." />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Boxes className="h-4 w-4" /> Ingrédients actifs</div><p className="mt-2 text-2xl font-bold">{activeIngredients.length}</p></div>
        <div className="rounded-2xl border bg-card p-4"><div className="flex items-center gap-2 text-sm text-muted-foreground"><CircleAlert className="h-4 w-4" /> Stocks à réapprovisionner</div><p className="mt-2 text-2xl font-bold">{lowStock.length}</p></div>
        <div className="rounded-2xl border bg-card p-4"><div className="flex items-center gap-2 text-sm text-muted-foreground"><TrendingUp className="h-4 w-4" /> Valeur estimée du stock</div><p className="mt-2 text-2xl font-bold">{money(stockValue)}</p></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="space-y-4 rounded-2xl border bg-card p-5">
          <div><h2 className="text-lg font-semibold">Matières premières</h2><p className="text-sm text-muted-foreground">Le coût unitaire sert au calcul de la rentabilité. Le stock initial se saisit dans les mouvements.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="ingredient-name">Nom</Label><Input id="ingredient-name" maxLength={120} value={ingredient.name} onChange={(e) => setIngredient({ ...ingredient, name: e.target.value })} placeholder="Riz, huile, poulet…" /></div>
            <div className="space-y-1.5"><Label htmlFor="ingredient-unit">Unité</Label><Input id="ingredient-unit" maxLength={24} value={ingredient.unit} onChange={(e) => setIngredient({ ...ingredient, unit: e.target.value })} placeholder="kg, L, pièce…" /></div>
            <div className="space-y-1.5"><Label htmlFor="ingredient-min">Seuil d'alerte</Label><Input id="ingredient-min" type="number" min={0} step="0.001" value={ingredient.min_stock_quantity} onChange={(e) => setIngredient({ ...ingredient, min_stock_quantity: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="ingredient-cost">Coût par unité ({tenant.currency})</Label><Input id="ingredient-cost" type="number" min={0} step="0.01" value={ingredient.unit_cost} onChange={(e) => setIngredient({ ...ingredient, unit_cost: e.target.value })} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ingredient-supplier">Fournisseur (optionnel)</Label><Input id="ingredient-supplier" maxLength={120} value={ingredient.supplier} onChange={(e) => setIngredient({ ...ingredient, supplier: e.target.value })} /></div>
          </div>
          <div className="flex gap-2"><Button onClick={saveIngredient}><Plus className="mr-2 h-4 w-4" />{editId ? "Enregistrer" : "Ajouter l'ingrédient"}</Button>{editId && <Button variant="outline" onClick={() => { setEditId(""); setIngredient({ name: "", unit: "kg", min_stock_quantity: "1", unit_cost: "0", supplier: "" }); }}>Annuler</Button>}</div>
          <div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-3 text-left">Ingrédient</th><th className="p-3 text-right">Stock</th><th className="p-3 text-right">Coût / unité</th><th className="p-3 text-right">Action</th></tr></thead><tbody>
            {ingredients.map((x) => <tr key={x.id} className="border-t"><td className="p-3"><p className="font-medium">{x.name}</p><p className="text-xs text-muted-foreground">{x.supplier || "Sans fournisseur"} · seuil {x.min_stock_quantity} {x.unit}</p>{Number(x.stock_quantity) <= Number(x.min_stock_quantity) && <p className="mt-1 text-xs font-semibold text-destructive">Stock faible</p>}</td><td className="p-3 text-right tabular-nums">{x.stock_quantity} {x.unit}</td><td className="p-3 text-right">{money(Number(x.unit_cost))}</td><td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => { setEditId(x.id); setIngredient({ name: x.name, unit: x.unit, min_stock_quantity: String(x.min_stock_quantity), unit_cost: String(x.unit_cost), supplier: x.supplier ?? "" }); }}><Pencil className="h-4 w-4" /><span className="sr-only">Modifier {x.name}</span></Button></td></tr>)}
            {ingredients.length === 0 && <tr><td colSpan={4} className="p-5 text-center text-muted-foreground">Ajoutez votre premier ingrédient.</td></tr>}
          </tbody></table></div>
        </section>

        <section className="space-y-4 rounded-2xl border bg-card p-5">
          <div><h2 className="text-lg font-semibold">Mouvements de stock</h2><p className="text-sm text-muted-foreground">Les entrées augmentent le stock ; les sorties et pertes le diminuent. Un stock négatif est refusé.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="movement-ingredient">Ingrédient</Label><select id="movement-ingredient" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={movement.ingredient_id} onChange={(e) => { const selected = ingredientById.get(e.target.value); setMovement({ ...movement, ingredient_id: e.target.value, unit_cost: String(selected?.unit_cost ?? 0) }); }}><option value="">Choisir…</option>{activeIngredients.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}</select></div>
            <div className="space-y-1.5"><Label htmlFor="movement-direction">Type</Label><select id="movement-direction" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={movement.direction} onChange={(e) => setMovement({ ...movement, direction: e.target.value })}><option value="in">Entrée / achat</option><option value="out">Sortie</option><option value="waste">Perte / gaspillage</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="movement-quantity">Quantité</Label><Input id="movement-quantity" type="number" min="0.001" step="0.001" value={movement.quantity} onChange={(e) => setMovement({ ...movement, quantity: e.target.value })} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="movement-unit-cost">Coût d'achat par unité ({tenant.currency})</Label><Input id="movement-unit-cost" type="number" min="0" step="0.01" disabled={movement.direction !== "in"} value={movement.unit_cost} onChange={(e) => setMovement({ ...movement, unit_cost: e.target.value })} /><p className="text-xs text-muted-foreground">Le coût moyen pondéré est recalculé à chaque entrée.</p></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="movement-reason">Motif / référence</Label><Input id="movement-reason" maxLength={240} value={movement.reason} onChange={(e) => setMovement({ ...movement, reason: e.target.value })} placeholder="Achat fournisseur, inventaire, casse…" /></div>
          </div>
          <Button onClick={recordMovement}><Save className="mr-2 h-4 w-4" />Enregistrer le mouvement</Button>
          <div><h3 className="mb-2 font-semibold">Historique récent</h3><div className="space-y-2">{movements.map((m: any) => <div key={m.id} className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm"><div><p className="font-medium">{ingredientById.get(m.ingredient_id)?.name ?? "Ingrédient"}</p><p className="text-xs text-muted-foreground">{m.reason} · {formatDateTime(m.created_at)}</p></div><p className={`shrink-0 font-semibold ${m.direction === "in" ? "text-success" : "text-destructive"}`}>{m.direction === "in" ? "+" : "−"}{m.quantity} {ingredientById.get(m.ingredient_id)?.unit ?? ""}</p></div>)}{movements.length === 0 && <p className="text-sm text-muted-foreground">Aucun mouvement enregistré.</p>}</div></div>
        </section>
      </div>

      <section className="space-y-4 rounded-2xl border bg-card p-5">
        <div className="flex items-center gap-2"><ChefHat className="h-5 w-5" /><div><h2 className="text-lg font-semibold">Fiches techniques & coût matière</h2><p className="text-sm text-muted-foreground">Les quantités sont indiquées pour une portion. Le coût est calculé à partir du coût unitaire de chaque ingrédient.</p></div></div>
        {items.length === 0 ? <p className="text-sm text-muted-foreground">Ajoutez d'abord les plats dans Menu & Carte.</p> : <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-3"><div className="space-y-1.5"><Label htmlFor="recipe-menu-item">Plat</Label><select id="recipe-menu-item" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={menuItemId} onChange={(e) => { setMenuItemId(e.target.value); setInstructions(recipes.find((r) => r.menu_item_id === e.target.value)?.instructions ?? ""); }}><option value="">Choisir un plat…</option>{items.map((x) => <option key={x.id} value={x.id}>{x.name} — {money(Number(x.price))}</option>)}</select></div><div className="space-y-1.5"><Label htmlFor="recipe-instructions">Préparation / remarques</Label><Textarea id="recipe-instructions" maxLength={2000} rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions de préparation…" /></div><Button onClick={saveRecipe} disabled={!menuItemId}>Enregistrer la fiche</Button></div>
          <div className="space-y-3"><div className="space-y-1.5"><Label htmlFor="recipe-ingredient">Ingrédient</Label><select id="recipe-ingredient" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={line.ingredient_id} onChange={(e) => setLine({ ...line, ingredient_id: e.target.value })}><option value="">Choisir…</option>{activeIngredients.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}</select></div><div className="space-y-1.5"><Label htmlFor="recipe-quantity">Quantité par portion</Label><Input id="recipe-quantity" type="number" min="0.001" step="0.001" value={line.quantity} onChange={(e) => setLine({ ...line, quantity: e.target.value })} /></div><Button variant="outline" onClick={addRecipeLine} disabled={!menuItemId || !line.ingredient_id}><Plus className="mr-2 h-4 w-4" />Ajouter / mettre à jour</Button></div>
          <div className="rounded-xl border bg-muted/20 p-4"><p className="text-sm text-muted-foreground">Coût matière / portion</p><p className="mt-1 text-2xl font-bold">{activeRecipe && recipeLines.length > 0 ? money(recipeCost) : "Non calculé"}</p>{activeRecipe && recipeLines.length === 0 && <p className="mt-3 text-xs text-muted-foreground">Ajoutez les ingrédients de la portion pour calculer le coût et la marge.</p>}{activeRecipe && recipeLines.length > 0 && itemById.get(menuItemId) && <><p className="mt-3 text-sm">Prix de vente : {money(Number(itemById.get(menuItemId)?.price))}</p><p className={`mt-1 text-sm font-semibold ${Number(itemById.get(menuItemId)?.price) - recipeCost >= 0 ? "text-success" : "text-destructive"}`}>Marge brute indicative : {money(Number(itemById.get(menuItemId)?.price) - recipeCost)}</p><p className="mt-1 text-xs text-muted-foreground">Hors main-d'œuvre, énergie, emballage, taxes et frais de paiement.</p></>}</div>
        </div>}
        {menuItemId && <div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-3 text-left">Ingrédient</th><th className="p-3 text-right">Quantité / portion</th><th className="p-3 text-right">Coût estimé</th><th className="p-3 text-right">Action</th></tr></thead><tbody>{recipeLines.map((row) => { const ing = ingredientById.get(row.ingredient_id); return <tr key={row.id} className="border-t"><td className="p-3">{ing?.name ?? "Ingrédient archivé"}</td><td className="p-3 text-right">{row.quantity} {ing?.unit ?? ""}</td><td className="p-3 text-right">{money(Number(row.quantity) * Number(ing?.unit_cost ?? 0))}</td><td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => removeRecipeLine(row.id)}>Retirer</Button></td></tr>; })}{recipeLines.length === 0 && <tr><td colSpan={4} className="p-5 text-center text-muted-foreground">Aucun ingrédient lié à ce plat.</td></tr>}</tbody></table></div>}
      </section>
      {isLoading && <p className="text-sm text-muted-foreground">Chargement du stock…</p>}
      <p className="text-xs text-muted-foreground">Le stock est réservé dès la création de la commande. Si elle est annulée avant la préparation, les quantités réservées sont restituées automatiquement. Les mouvements sont historisés ; un stock insuffisant empêche la commande d'être créée.</p>
    </div>
  );
}
