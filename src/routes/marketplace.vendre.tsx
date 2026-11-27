import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Building2, CheckCircle2, Store, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/marketplace/vendre")({ component: SellerApplicationPage });

type SellerType = "external" | "eloogo";
type TenantOption = { id: string; name: string; slug: string };

function SellerApplicationPage() {
  const navigate = useNavigate();
  const [sellerType, setSellerType] = useState<SellerType>("external");
  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("BJ");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        await navigate({ to: "/auth", search: { mode: "signup", next: "/marketplace/vendre" } });
        return;
      }
      const { data: memberships } = await supabase
        .from("tenant_members")
        .select("tenant_id, tenants!inner(id,name,slug)")
        .eq("user_id", userData.user.id)
        .eq("role", "owner");
      if (!active) return;
      const options = (memberships ?? []).flatMap((row: any) => {
        const tenant = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
        return tenant ? [{ id: String(tenant.id), name: String(tenant.name), slug: String(tenant.slug) }] : [];
      });
      setTenants(options);
      if (options.length) {
        setTenantId(options[0].id);
        setBusinessName(options[0].name);
        setSellerType("eloogo");
      }
      setEmail(userData.user.email ?? "");
      setLoading(false);
    })().catch(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [navigate]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!termsAccepted) { toast.error("Veuillez accepter les conditions du Marketplace."); return; }
    if (sellerType === "eloogo" && !tenantId) {
      toast.error("Sélectionnez votre entreprise ElooGo.");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await (supabase as any).rpc("submit_marketplace_seller_application", {
        p_seller_type: sellerType,
        p_business_name: businessName,
        p_contact_name: contactName,
        p_contact_phone: phone,
        p_email: email || null,
        p_country: country,
        p_city: city || null,
        p_description: description || null,
        p_existing_tenant_id: sellerType === "eloogo" ? tenantId : null,
        p_terms_accepted: termsAccepted,
      });
      if (error) throw error;
      setSubmitted(true);
      toast.success("Votre demande vendeur a été envoyée.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(message.includes("tenant_access_required") ? "Vous n’avez pas accès à cette entreprise." : "Impossible d’envoyer la demande. Vérifiez les informations et réessayez.");
    } finally { setSaving(false); }
  }

  if (loading) return <main className="marketplace-shell grid min-h-screen place-items-center bg-background text-foreground"><nav className="marketplace-page-nav" aria-label="Navigation Marketplace"><Link to="/marketplace"><ShoppingBag className="h-5 w-5"/><span>Découvrir</span></Link><Link to="/marketplace/panier"><ShoppingBag className="h-5 w-5"/><span>Panier</span></Link><Link to="/marketplace/vendeur"><Store className="h-5 w-5"/><span>Espace vendeur</span></Link></nav><p className="text-sm text-muted-foreground">Chargement sécurisé…</p></main>;
  return (
    <main className="marketplace-shell  min-h-screen bg-background px-4 py-8 text-foreground sm:py-12"><nav className="marketplace-page-nav" aria-label="Navigation Marketplace"><Link to="/marketplace"><ShoppingBag className="h-5 w-5"/><span>Découvrir</span></Link><Link to="/marketplace/panier"><ShoppingBag className="h-5 w-5"/><span>Panier</span></Link><Link to="/marketplace/vendeur"><Store className="h-5 w-5"/><span>Espace vendeur</span></Link></nav>
      <div className="mx-auto max-w-3xl">
        <Link to="/marketplace" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Retour au Marketplace</Link>
        <div className="mt-7 rounded-3xl border bg-card p-5 shadow-soft sm:p-9">
          {submitted ? (
            <div className="py-8 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary"><CheckCircle2 className="h-8 w-8" /></div>
              <h1 className="mt-5 text-2xl font-semibold">Demande bien reçue</h1>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground">Notre équipe va vérifier les informations de votre boutique. Vous pourrez publier vos produits après validation du compte vendeur.</p>
              <Button asChild className="mt-6 rounded-full"><Link to="/marketplace">Explorer le Marketplace</Link></Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Store className="h-6 w-6" /></div><div><p className="text-sm font-medium text-primary">ElooGo Marketplace</p><h1 className="text-2xl font-semibold tracking-tight">Devenir vendeur</h1></div></div>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Développez votre activité auprès de nouveaux clients. Les boutiques ElooGo conservent leur catalogue existant ; les vendeurs externes disposent d’un espace vendeur dédié après validation.</p>
              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => setSellerType("eloogo")} disabled={!tenants.length} className={`rounded-2xl border p-4 text-left transition ${sellerType === "eloogo" ? "border-primary bg-primary/5" : "hover:bg-muted/50"} ${!tenants.length ? "opacity-50" : ""}`}>
                  <Building2 className="h-5 w-5 text-primary" /><p className="mt-3 font-semibold">Entreprise ElooGo</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Reliez votre boutique et votre catalogue déjà existants.</p>
                  {!tenants.length && <p className="mt-2 text-xs text-muted-foreground">Aucune entreprise associée à ce compte.</p>}
                </button>
                <button type="button" onClick={() => setSellerType("external")} className={`rounded-2xl border p-4 text-left transition ${sellerType === "external" ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}>
                  <Store className="h-5 w-5 text-primary" /><p className="mt-3 font-semibold">Vendeur indépendant</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Créez une boutique Marketplace sans abonnement ElooGo préalable.</p>
                </button>
              </div>
              <form onSubmit={submit} className="mt-7 space-y-5">
                {sellerType === "eloogo" && <div className="space-y-2"><Label>Entreprise à connecter</Label><select value={tenantId} onChange={(e) => { setTenantId(e.target.value); const found = tenants.find(t => t.id === e.target.value); if (found) setBusinessName(found.name); }} className="h-11 w-full rounded-xl border bg-background px-3 text-sm">{tenants.map(t => <option key={t.id} value={t.id}>{t.name} · /{t.slug}</option>)}</select></div>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2"><Label>Nom de la boutique / entreprise</Label><Input required minLength={2} maxLength={120} value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="Ex. Boutique A..." /></div>
                  <div className="space-y-2"><Label>Nom du responsable</Label><Input required minLength={2} maxLength={120} value={contactName} onChange={e => setContactName(e.target.value)} placeholder="Votre nom complet" /></div>
                  <div className="space-y-2"><Label>Téléphone professionnel</Label><Input required value={phone} onChange={e => setPhone(e.target.value)} placeholder="+229 ..." /></div>
                  <div className="space-y-2"><Label>E-mail</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="contact@entreprise.com" /></div>
                  <div className="space-y-2"><Label>Pays (code ISO)</Label><Input required maxLength={2} value={country} onChange={e => setCountry(e.target.value.toUpperCase())} /></div>
                  <div className="space-y-2"><Label>Ville</Label><Input value={city} onChange={e => setCity(e.target.value)} placeholder="Cotonou, Porto-Novo…" /></div>
                </div>
                <div className="space-y-2"><Label>Présentez votre activité</Label><Textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1200} rows={4} placeholder="Produits proposés, expérience, zone de livraison…" /></div>
                <label className="flex items-start gap-3 rounded-xl border p-4 text-sm leading-5"><input type="checkbox" checked={termsAccepted} onChange={e=>setTermsAccepted(e.target.checked)} className="mt-1 h-4 w-4 accent-primary" required/><span>Je reconnais que ma demande est soumise à validation, que les produits doivent respecter les règles de publication ElooGo et que le taux de commission sera communiqué avant l’activation de ma boutique.</span></label>
                <div className="rounded-xl bg-muted/50 p-4 text-xs leading-5 text-muted-foreground"><BadgeCheck className="mr-1 inline h-4 w-4 text-primary" /> Chaque demande est vérifiée avant activation. La validation protège les acheteurs et la qualité du Marketplace.</div>
                <Button type="submit" disabled={saving} className="h-12 w-full rounded-full">{saving ? "Envoi en cours…" : "Soumettre ma demande vendeur"}</Button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
