import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Boxes, ChefHat, Receipt, Plus, ArrowDownToLine, ArrowUpFromLine, AlertTriangle, Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/app/$slug/restaurant-stock")({
  head: () => ({ meta: [{ title: "Stocks & rentabilité — ElooGo" }, { name: "description", content: "Stocks d'ingrédients, fiches recettes, coût matière et dépenses du restaurant." }] }),
  component: RestaurantStock,
});

type Ingredient = { id: string; name: string; unit: string; on_hand: number; low_stock: number; cost_per_unit: number; supplier: string | null; active: boolean };
type MenuItem = { id: string; name: string; price: number; available: boolean };
type Recipe = { id: string; menu_item_id: string; instructions: string | null };
type RecipeItem = { id: string; recipe_id: string; ingredient_id: string; quantity: number };
type Expense = { id: string; category: string; description: string; amount: number; method: string; supplier: string | null; spent_at: string };

const EXPENSE_CATEGORIES = ["Achats alimentaires", "Boissons", "Énergie & eau", "Loyer", "Personnel", "Transport", "Entretien", "Emballages", "Autre"];
const METHODS = [{ value: "cash", label: "Espèces" }, { value: "mobile_money", label: "Mobile Money" }, { value: "card", label: "Carte" }, { value: "transfer", label: "Virement" }, { value: "credit", label: "À crédit" }];

function RestaurantStock() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"stock" | "recipes" | "expenses">("stock");
  const [ingredientForm, setIngredientForm] = useState({ name: "", unit: "kg", opening: "0", low: "1", cost: "0", supplier: "" });
  const [movementForm, setMovementForm] = useState({ ingredient_id: "", direction: "in", quantity: "1", reason: "" });
  const [recipeForm, setRecipeForm] = useState({ menu_item_id: "", ingredient_id: "", quantity: "0.1" });
  const [expenseForm, setExpenseForm] = useState({ category: EXPENSE_CATEGORIES[0], description: "", amount: "", method: "cash", supplier: "", spent_at: new Date().toISOString().slice(0, 10) });
  const manageStock = can("restaurant.inventory.manage");
  const viewStock = can("restaurant.inventory.view") || manageStock;
  const manageExpenses = can("restaurant.expenses.manage");

  const { data, isLoading } = useQuery({
    queryKey: ["restaurant-operations", tenant.id],
    queryFn: async () => {
      const [ing, menu, recipes, lines, moves, expenses] = await Promise.all([
        (db as any).from("restaurant_ingredients").select("*").eq("tenant_id", tenant.id).order("name"),
        db.from("menu_items").select("id,name,price,available").eq("tenant_id", tenant.id).order("name"),
        (db as any).from("restaurant_recipes").select("*").eq("tenant_id", tenant.id),
        (db as any).from("restaurant_recipe_items").select("*").eq("tenant_id", tenant.id),
        (db as any).from("restaurant_stock_movements").select("id,ingredient_id,direction,quantity,reason,created_at").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(8),
        (db as any).from("restaurant_expenses").select("*").eq("tenant_id", tenant.id).order("spent_at", { ascending: false }).limit(30),
      ]);
      for (const result of [ing, menu, recipes, lines, moves, expenses]) if (result.error) throw result.error;
      return {
        ingredients: (ing.data ?? []) as Ingredient[],
        menu: (menu.data ?? []) as MenuItem[],
        recipes: (recipes.data ?? []) as Recipe[],
        lines: (lines.data ?? []) as RecipeItem[],
        movements: moves.data ?? [],
        expenses: (expenses.data ?? []) as Expense[],
      };
    },
  });
  const ingredients = data?.ingredients ?? [];
  const menu = data?.menu ?? [];
  const recipes = data?.recipes ?? [];
  const lines = data?.lines ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ["restaurant-operations", tenant.id] });
  const lowStock = ingredients.filter((i) => i.active && Number(i.on_hand) <= Number(i.low_stock));
  const monthlyExpenses = (data?.expenses ?? []).filter((e) => e.spent_at.slice(0, 7) === new Date().toISOString().slice(0, 7)).reduce((n, e) => n + Number(e.amount), 0);
  const menuWithRecipe = new Set(recipes.map((r) => r.menu_item_id));
  const missingRecipes = menu.filter((m) => m.available && !menuWithRecipe.has(m.id));
  const recipeCost = (menuItemId: string) => {
    const recipe = recipes.find((r) => r.menu_item_id === menuItemId);
    if (!recipe) return null;
    return lines.filter((line) => line.recipe_id === recipe.id).reduce((sum, line) => {
      const ingredient = ingredients.find((i) => i.id === line.ingredient_id);
      return sum + (ingredient ? Number(line.quantity) * Number(ingredient.cost_per_unit) : 0);
    }, 0);
  };

  if (!viewStock && !manageExpenses) return <Forbidden />;

  async function addIngredient() {
    if (!ingredientForm.name.trim() || !ingredientForm.unit.trim()) return toast.error("Le nom et l'unité sont obligatoires.");
    const opening = Number(ingredientForm.opening), low = Number(ingredientForm.low), cost = Number(ingredientForm.cost);
    if (![opening, low, cost].every(Number.isFinite) || opening < 0 || low < 0 || cost < 0) return toast.error("Vérifiez les quantités et le coût.");
    const { data: created, error } = await (db as any).from("restaurant_ingredients").insert({
      tenant_id: tenant.id, name: ingredientForm.name.trim(), unit: ingredientForm.unit.trim(),
      on_hand: 0, low_stock: low, cost_per_unit: cost, supplier: ingredientForm.supplier.trim() || null,
    }).select("id").single();
    if (error) return toast.error(friendlyError(error));
    if (opening > 0) {
      const { error: movementError } = await (db as any).from("restaurant_stock_movements").insert({
        tenant_id: tenant.id, ingredient_id: created.id, direction: "in", quantity: opening, unit_cost: cost, reason: "Stock initial",
      });
      if (movementError) return toast.error("Ingrédient créé, mais le stock initial n'a pas été appliqué. Ajoutez une entrée de stock.");
    }
    setIngredientForm({ name: "", unit: "kg", opening: "0", low: "1", cost: "0", supplier: "" });
    toast.success("Ingrédient enregistré.");
    refresh();
  }

  async function addMovement() {
    const quantity = Number(movementForm.quantity);
    if (!movementForm.ingredient_id || !movementForm.reason.trim() || !Number.isFinite(quantity) || quantity <= 0) return toast.error("Choisissez l'ingrédient et saisissez une quantité et un motif.");
    const ingredient = ingredients.find((i) => i.id === movementForm.ingredient_id);
    if (!ingredient) return;
    const { error } = await (db as any).from("restaurant_stock_movements").insert({
      tenant_id: tenant.id, ingredient_id: ingredient.id, direction: movementForm.direction, quantity,
      unit_cost: ingredient.cost_per_unit, reason: movementForm.reason.trim(),
    });
    if (error) return toast.error(error.message.includes("restaurant_insufficient_stock") ? "Stock insuffisant : cette sortie dépasserait la quantité disponible." : friendlyError(error));
    setMovementForm({ ingredient_id: "", direction: "in", quantity: "1", reason: "" });
    toast.success("Mouvement de stock enregistré.");
    refresh();
  }

  async function addRecipeLine() {
    const quantity = Number(recipeForm.quantity);
    if (!recipeForm.menu_item_id || !recipeForm.ingredient_id || !Number.isFinite(quantity) || quantity <= 0) return toast.error("Choisissez un plat, un ingrédient et une quantité valide.");
    const { data: recipe, error: recipeError } = await (db as any).from("restaurant_recipes")
      .upsert({ tenant_id: tenant.id, menu_item_id: recipeForm.menu_item_id }, { onConflict: "tenant_id,menu_item_id" })
      .select("id").single();
    if (recipeError) return toast.error(friendlyError(recipeError));
    const { error } = await (db as any).from("restaurant_recipe_items").upsert({
      tenant_id: tenant.id, recipe_id: recipe.id, ingredient_id: recipeForm.ingredient_id, quantity,
    }, { onConflict: "recipe_id,ingredient_id" });
    if (error) return toast.error(friendlyError(error));
    setRecipeForm((v) => ({ ...v, ingredient_id: "", quantity: "0.1" }));
    toast.success("Fiche recette mise à jour.");
    refresh();
  }

  async function removeRecipeLine(id: string) {
    const { error } = await (db as any).from("restaurant_recipe_items").delete().eq("id", id).eq("tenant_id", tenant.id);
    if (error) return toast.error(friendlyError(error));
    refresh();
  }

  async function addExpense() {
    const amount = Number(expenseForm.amount);
    if (!expenseForm.description.trim() || !Number.isFinite(amount) || amount <= 0) return toast.error("Saisissez un libellé et un montant positif.");
    const { error } = await (db as any).from("restaurant_expenses").insert({
      tenant_id: tenant.id, category: expenseForm.category, description: expenseForm.description.trim(),
      amount, method: expenseForm.method, supplier: expenseForm.supplier.trim() || null, spent_at: expenseForm.spent_at,
    });
    if (error) return toast.error(friendlyError(error));
    setExpenseForm((v) => ({ ...v, description: "", amount: "", supplier: "" }));
    toast.success("Dépense enregistrée.");
    refresh();
  }

  return (
    <div className="animate-rise space-y-6">
      <PageHeader title="Stocks & rentabilité" desc="Ingrédients, mouvements traçables, fiches recettes, coût matière et dépenses opérationnelles." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Ingrédients actifs</p><p className="mt-2 text-2xl font-semibold">{ingredients.filter((i) => i.active).length}</p></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Alertes de stock</p><p className="mt-2 flex items-center gap-2 text-2xl font-semibold">{lowStock.length}{lowStock.length > 0 && <AlertTriangle className="h-5 w-5 text-amber-600" />}</p></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Plats avec recette</p><p className="mt-2 text-2xl font-semibold">{menuWithRecipe.size}/{menu.length}</p></div>
        <div className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">Dépenses du mois</p><p className="mt-2 text-xl font-semibold">{formatMoney(monthlyExpenses, tenant.currency)}</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant={tab === "stock" ? "default" : "outline"} onClick={() => setTab("stock")}><Boxes className="mr-2 h-4 w-4" />Ingrédients & stock</Button>
        <Button variant={tab === "recipes" ? "default" : "outline"} onClick={() => setTab("recipes")}><ChefHat className="mr-2 h-4 w-4" />Fiches recettes</Button>
        <Button variant={tab === "expenses" ? "default" : "outline"} onClick={() => setTab("expenses")}><Receipt className="mr-2 h-4 w-4" />Dépenses</Button>
      </div>
      {isLoading && <p className="text-sm text-muted-foreground">Chargement des données…</p>}
      {tab === "stock" && viewStock && <div className="grid gap-5 xl:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Stock des ingrédients</h2>
          <p className="mt-1 text-sm text-muted-foreground">Les quantités sont mises à jour par un journal de mouvements. Les sorties ne peuvent pas créer un stock négatif.</p>
          {lowStock.length > 0 && <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm"><AlertTriangle className="mr-2 inline h-4 w-4 text-amber-600" />À réapprovisionner : {lowStock.map((i) => i.name).join(", ")}</div>}
          <div className="mt-4 space-y-2">
            {ingredients.map((i) => <div key={i.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <div className="min-w-0"><p className="font-medium">{i.name}</p><p className="text-xs text-muted-foreground">{formatMoney(Number(i.cost_per_unit), tenant.currency)} / {i.unit}{i.supplier ? ` · ${i.supplier}` : ""}</p></div>
              <div className="text-right"><p className="font-semibold">{Number(i.on_hand).toLocaleString("fr-FR")} {i.unit}</p><p className={Number(i.on_hand) <= Number(i.low_stock) ? "text-xs text-amber-700" : "text-xs text-muted-foreground"}>Seuil : {Number(i.low_stock).toLocaleString("fr-FR")}</p></div>
            </div>)}
            {ingredients.length === 0 && <p className="py-5 text-sm text-muted-foreground">Ajoutez vos premiers ingrédients pour activer les alertes et le coût matière.</p>}
          </div>
          {manageStock && <form className="mt-5 space-y-3 border-t pt-4" onSubmit={(e) => { e.preventDefault(); void addIngredient(); }}>
            <h3 className="font-semibold">Nouvel ingrédient</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>Nom</Label><Input value={ingredientForm.name} onChange={(e) => setIngredientForm({ ...ingredientForm, name: e.target.value })} placeholder="Ex. Riz local" required /></div>
              <div className="space-y-1"><Label>Unité de mesure</Label><Input value={ingredientForm.unit} onChange={(e) => setIngredientForm({ ...ingredientForm, unit: e.target.value })} placeholder="kg, L, pièce…" required /></div>
              <div className="space-y-1"><Label>Stock initial</Label><Input type="number" min="0" step="0.001" value={ingredientForm.opening} onChange={(e) => setIngredientForm({ ...ingredientForm, opening: e.target.value })} required /></div>
              <div className="space-y-1"><Label>Seuil d'alerte</Label><Input type="number" min="0" step="0.001" value={ingredientForm.low} onChange={(e) => setIngredientForm({ ...ingredientForm, low: e.target.value })} required /></div>
              <div className="space-y-1"><Label>Coût par unité</Label><Input type="number" min="0" step="0.01" value={ingredientForm.cost} onChange={(e) => setIngredientForm({ ...ingredientForm, cost: e.target.value })} required /></div>
              <div className="space-y-1"><Label>Fournisseur (facultatif)</Label><Input value={ingredientForm.supplier} onChange={(e) => setIngredientForm({ ...ingredientForm, supplier: e.target.value })} /></div>
            </div>
            <Button type="submit"><Plus className="mr-2 h-4 w-4" />Ajouter l'ingrédient</Button>
          </form>}
        </section>
        {manageStock && <section className="rounded-2xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Entrée / sortie de stock</h2>
          <p className="mt-1 text-sm text-muted-foreground">Chaque opération est historisée et peut être auditée.</p>
          <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void addMovement(); }}>
            <div className="space-y-1"><Label>Ingrédient</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={movementForm.ingredient_id} onChange={(e) => setMovementForm({ ...movementForm, ingredient_id: e.target.value })} required><option value="">Sélectionner…</option>{ingredients.filter((i) => i.active).map((i) => <option key={i.id} value={i.id}>{i.name} — {i.on_hand} {i.unit}</option>)}</select></div>
            <div className="space-y-1"><Label>Type de mouvement</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={movementForm.direction} onChange={(e) => setMovementForm({ ...movementForm, direction: e.target.value })}><option value="in">Entrée / réception</option><option value="out">Sortie / consommation</option></select></div>
            <div className="space-y-1"><Label>Quantité</Label><Input type="number" min="0.001" step="0.001" value={movementForm.quantity} onChange={(e) => setMovementForm({ ...movementForm, quantity: e.target.value })} required /></div>
            <div className="space-y-1"><Label>Motif / référence</Label><Input value={movementForm.reason} onChange={(e) => setMovementForm({ ...movementForm, reason: e.target.value })} placeholder="Réception fournisseur, perte, inventaire…" required /></div>
            <Button type="submit" disabled={ingredients.length === 0}><ArrowDownToLine className="mr-2 h-4 w-4" />Enregistrer le mouvement</Button>
          </form>
          <div className="mt-6 border-t pt-4"><h3 className="font-semibold">Derniers mouvements</h3><div className="mt-2 space-y-2">{(data?.movements ?? []).map((m: any) => <div key={m.id} className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{m.reason}</span><span className={m.direction === "in" ? "shrink-0 text-emerald-700" : "shrink-0 text-rose-700"}>{m.direction === "in" ? "+" : "−"}{m.quantity}</span></div>)}{!data?.movements.length && <p className="text-sm text-muted-foreground">Aucun mouvement enregistré.</p>}</div></div>
        </section>}
      </div>}
      {tab === "recipes" && viewStock && <section className="rounded-2xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Fiches techniques & coût matière</h2>
        <p className="mt-1 text-sm text-muted-foreground">Définissez la quantité de chaque ingrédient nécessaire pour préparer un plat. Lorsqu'une commande passe en préparation, les ingrédients configurés sont déduits automatiquement.</p>
        {missingRecipes.length > 0 && <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm"><AlertTriangle className="mr-2 inline h-4 w-4 text-amber-600" />{missingRecipes.length} plat(s) disponible(s) n'ont pas encore de fiche recette : {missingRecipes.map((m) => m.name).join(", ")}. Leurs ingrédients ne seront pas déduits du stock tant que la fiche n'est pas créée.</div>}
        {manageStock && <form className="mt-4 grid gap-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); void addRecipeLine(); }}>
          <div className="space-y-1 sm:col-span-2"><Label>Plat du menu</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={recipeForm.menu_item_id} onChange={(e) => setRecipeForm({ ...recipeForm, menu_item_id: e.target.value })} required><option value="">Sélectionner un plat…</option>{menu.map((m) => <option key={m.id} value={m.id}>{m.name} — {formatMoney(Number(m.price), tenant.currency)}</option>)}</select></div>
          <div className="space-y-1"><Label>Ingrédient</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={recipeForm.ingredient_id} onChange={(e) => setRecipeForm({ ...recipeForm, ingredient_id: e.target.value })} required><option value="">Choisir…</option>{ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</select></div>
          <div className="space-y-1"><Label>Quantité / plat</Label><Input type="number" min="0.001" step="0.001" value={recipeForm.quantity} onChange={(e) => setRecipeForm({ ...recipeForm, quantity: e.target.value })} required /></div>
          <div className="sm:col-span-4"><Button type="submit" disabled={!menu.length || !ingredients.length}><Plus className="mr-2 h-4 w-4" />Ajouter / actualiser l'ingrédient de la recette</Button></div>
        </form>}
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {menu.map((m) => {
            const recipe = recipes.find((r) => r.menu_item_id === m.id);
            const recipeLines = lines.filter((line) => line.recipe_id === recipe?.id);
            const cost = recipeCost(m.id);
            const margin = cost === null ? null : Number(m.price) - cost;
            return <div key={m.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{m.name}</h3><p className="text-xs text-muted-foreground">Prix carte : {formatMoney(Number(m.price), tenant.currency)}</p></div><div className="text-right"><p className="font-semibold">{cost === null ? "Coût non défini" : formatMoney(cost, tenant.currency)}</p><p className={margin !== null && margin < 0 ? "text-xs text-rose-700" : "text-xs text-muted-foreground"}>{margin === null ? "Ajoutez une recette" : `Marge brute estimée : ${formatMoney(margin, tenant.currency)}`}</p></div></div>
              <div className="mt-3 space-y-2">{recipeLines.map((line) => { const ing = ingredients.find((i) => i.id === line.ingredient_id); return <div key={line.id} className="flex items-center justify-between gap-2 text-sm"><span>{ing?.name ?? "Ingrédient"} · {line.quantity} {ing?.unit ?? ""}</span>{manageStock && <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => void removeRecipeLine(line.id)} aria-label="Retirer l'ingrédient"><Trash2 className="h-3.5 w-3.5" /></Button>}</div>; })}{recipeLines.length === 0 && <p className="text-xs text-muted-foreground">Aucune ligne de recette.</p>}</div>
            </div>;
          })}
        </div>
      </section>}
      {tab === "expenses" && (manageExpenses || can("restaurant.expenses.view")) && <section className="rounded-2xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Dépenses du restaurant</h2><p className="mt-1 text-sm text-muted-foreground">Suivez les charges opérationnelles par catégorie et par date.</p>
        {manageExpenses && <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void addExpense(); }}>
          <div className="space-y-1"><Label>Catégorie</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="space-y-1"><Label>Libellé</Label><Input value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} required /></div>
          <div className="space-y-1"><Label>Montant</Label><Input type="number" min="0.01" step="0.01" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} required /></div>
          <div className="space-y-1"><Label>Mode de paiement</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={expenseForm.method} onChange={(e) => setExpenseForm({ ...expenseForm, method: e.target.value })}>{METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></div>
          <div className="space-y-1"><Label>Fournisseur / bénéficiaire</Label><Input value={expenseForm.supplier} onChange={(e) => setExpenseForm({ ...expenseForm, supplier: e.target.value })} /></div>
          <div className="space-y-1"><Label>Date</Label><Input type="date" value={expenseForm.spent_at} onChange={(e) => setExpenseForm({ ...expenseForm, spent_at: e.target.value })} required /></div>
          <div className="sm:col-span-2 lg:col-span-3"><Button type="submit"><Plus className="mr-2 h-4 w-4" />Enregistrer la dépense</Button></div>
        </form>}
        <div className="mt-5 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Catégorie</th><th className="py-2 pr-3">Libellé</th><th className="py-2 text-right">Montant</th></tr></thead><tbody>{(data?.expenses ?? []).map((e) => <tr key={e.id} className="border-b last:border-0"><td className="py-3 pr-3">{e.spent_at}</td><td className="py-3 pr-3">{e.category}</td><td className="py-3 pr-3">{e.description}</td><td className="py-3 text-right font-medium">{formatMoney(Number(e.amount), tenant.currency)}</td></tr>)}</tbody></table>{!data?.expenses.length && <p className="py-5 text-sm text-muted-foreground">Aucune dépense enregistrée.</p>}</div>
      </section>}
    </div>
  );
}
