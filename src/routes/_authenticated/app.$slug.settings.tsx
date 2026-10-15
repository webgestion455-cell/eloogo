import { reopenGuide } from "@/components/onboarding/GettingStarted";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, ShieldCheck, Zap, Building2, Smartphone, CreditCard, Banknote, AlertCircle } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { PaymentLogo } from "@/components/payments/PaymentLogos";

export const Route = createFileRoute("/_authenticated/app/$slug/settings")({
  head: () => ({
    meta: [
      { title: "Paramètres — ElooGo" },
      { name: "description", content: "Paramètres de votre espace et encaissements." },
    ],
  }),
  component: Settings,
});

const SECTOR_MODULE: Record<string, string> = {
  restaurant: "Restaurant (menu, commandes, réservations)",
  school: "École (élèves, classes, notes, frais)",
  clinic: "Clinique (patients, rendez-vous, consultations)",
  hotel: "Hôtel (chambres, séjours, ménage)",
  construction: "BTP (chantiers, devis, équipes)",
  commerce: "Commerce (produits, stock, ventes)",
};

const modulesFor = (sector: string) => [
  { id: sector, label: SECTOR_MODULE[sector] ?? "Module métier" },
  ...(sector === "restaurant" ? [{ id: "delivery", label: "Livraison & suivi" }, { id: "marketing", label: "Promos & avis" }] : []),
  { id: "crm", label: "CRM (prospects, clients, devis, factures)" },
  { id: "cms", label: "Contenus du site (services, FAQ, articles)" },
  { id: "sites", label: "Site public" },
];

const CLIENT_PAYMENT_METHODS = [
  { id: "cash", label: "Espèces / sur place ou à la livraison", icon: Banknote, desc: "Paiement direct en main propre" },
  { id: "mobile_money", label: "Mobile Money (MTN, Moov, Wave)", icon: Smartphone, desc: "Paiement instantané par téléphone" },
  { id: "card", label: "Carte bancaire (Visa, Mastercard)", icon: CreditCard, desc: "Paiement sécurisé en ligne" },
  { id: "transfer", label: "Virement bancaire direct", icon: Building2, desc: "Paiement par transfert bancaire" },
];

function Settings() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [f, setF] = useState({ ...tenant, settings: { ...tenant.settings } });
  useEffect(() => {
    // Quand on change d'espace sans démonter la route, ne pas réutiliser les paramètres de l'entreprise précédente.
    setF({ ...tenant, settings: { ...tenant.settings } });
  }, [tenant.id]);
  const [paymentSecrets, setPaymentSecrets] = useState({
    fedapaySecretKey: "",
    fedapayPublicKey: "",
    stripeSecretKey: "",
    stripePublishableKey: "",
  });
  const [saving, setSaving] = useState(false);

  if (!can("settings.manage")) return <Forbidden />;

  const s = (f.settings ?? {}) as Record<string, any>;
  const collectionMode = (s.payment_collection_mode as "platform" | "direct") ?? "platform";
  const payoutMethod = (s.payout_method as "mobile_money" | "bank_transfer") ?? "mobile_money";
  const pm = Array.isArray(s.payment_methods) ? (s.payment_methods as string[]) : [];

  async function save() {
    setSaving(true);
    const hasPaymentSecrets = Object.values(paymentSecrets).some((value) => value.trim().length > 0);
    if (hasPaymentSecrets) {
      const { error: secretsError } = await db.rpc("set_tenant_payment_secrets", {
        p_tenant: tenant.id,
        p_fedapay_secret_key: paymentSecrets.fedapaySecretKey,
        p_fedapay_public_key: paymentSecrets.fedapayPublicKey,
        p_stripe_secret_key: paymentSecrets.stripeSecretKey,
        p_stripe_publishable_key: paymentSecrets.stripePublishableKey,
      });
      if (secretsError) {
        setSaving(false);
        return toast.error(friendlyError(secretsError));
      }
    }
    const safeSettings = { ...(f.settings ?? {}) } as Record<string, unknown>;
    safeSettings["payment_methods"] = Array.isArray(safeSettings["payment_methods"])
      ? safeSettings["payment_methods"]
      : [];
    delete safeSettings["direct_fedapay_secret_key"];
    delete safeSettings["direct_fedapay_public_key"];
    delete safeSettings["direct_stripe_secret_key"];
    delete safeSettings["direct_stripe_publishable_key"];

    const { error } = await db
      .from("tenants")
      .update({
        name: f.name,
        phone: f.phone,
        email: f.email,
        address: f.address,
        city: f.city,
        country: f.country,
        currency: f.currency,
        timezone: f.timezone,
        date_format: f.date_format,
        settings: safeSettings,
        enabled_modules: f.enabled_modules,
      })
      .eq("id", tenant.id);

    setSaving(false);
    if (error) return toast.error(friendlyError(error));
    if (hasPaymentSecrets) {
      setPaymentSecrets({ fedapaySecretKey: "", fedapayPublicKey: "", stripeSecretKey: "", stripePublishableKey: "" });
    }
    setF((previous) => ({ ...previous, settings: safeSettings }));
    toast.success("Paramètres et coordonnées de paiement enregistrés !");
    qc.invalidateQueries({ queryKey: ["tenant", tenant.slug] });
  }

  const updateSetting = (key: string, val: any) => {
    setF((previous) => ({
      ...previous,
      settings: { ...(previous.settings ?? {}), [key]: val },
    }));
  };
  const updatePaymentSecret = (key: keyof typeof paymentSecrets, val: string) => {
    setPaymentSecrets((previous) => ({ ...previous, [key]: val }));
  };

  const txt = (k: "name" | "phone" | "email" | "address" | "city" | "country" | "currency" | "timezone" | "date_format", label: string) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input value={(f[k] as string) ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );

  return (
    <>
      <PageHeader
        title="Paramètres de l'entreprise"
        desc="Gérez vos informations générales, vos modes d'encaissement et vos coordonnées de reversement."
        actions={<><Button variant="outline" onClick={() => { reopenGuide(tenant.id); toast.success("Le guide de démarrage est de retour sur votre tableau de bord."); }}>Revoir le guide</Button><Button onClick={save} disabled={saving}>{saving ? "Enregistrement..." : "Enregistrer les modifications"}</Button></>}
      />

      <div className="grid gap-6">
        {/* SECTION 1 : ENCAISSEMENTS & REVERSEMENTS */}
        <div className="rounded-2xl border bg-card p-6 shadow-soft space-y-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold">Encaissements & Paiements clients</h2>
                <Badge variant="outline" className="text-xs">Fintech ElooGo</Badge>
              </div>
              <p className="text-sm text-muted-foreground mt-0.5">
                Définissez la manière dont vos clients paient et comment vous recevez votre argent.
              </p>
            </div>
          </div>

          {/* SÉLECTEUR DU MODE D'ENCAISSEMENT */}
          <div className="space-y-3">
            <Label className="text-base font-semibold">Mode de collecte des paiements</Label>
            <div className="grid gap-4 md:grid-cols-2">
              {/* Option B : ElooGo */}
              <div
                onClick={() => updateSetting("payment_collection_mode", "platform")}
                className={`relative cursor-pointer rounded-xl border p-4 transition-all ${
                  collectionMode === "platform"
                    ? "border-pink bg-pink/5 ring-2 ring-pink/20"
                    : "border-border hover:border-foreground/20"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-9 w-9 place-items-center rounded-lg bg-pink/10 text-pink">
                      <Zap className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-foreground">Collecte par ElooGo</p>
                        <Badge className="bg-pink text-white text-[10px] px-1.5 py-0">Recommandé</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">0 clé technique à gérer · Prêt immédiatement</p>
                    </div>
                  </div>
                  {collectionMode === "platform" && <Check className="h-5 w-5 text-pink" />}
                </div>
                <p className="mt-3 text-xs text-muted-foreground leading-relaxed">
                  ElooGo encaisse les paiements de vos clients en ligne (Mobile Money, Carte) en toute sécurité. Vos fonds s'accumulent dans votre solde et vous demandez un retrait vers votre compte à tout moment.
                </p>
              </div>

              {/* Option A : En direct */}
              <div
                onClick={() => updateSetting("payment_collection_mode", "direct")}
                className={`relative cursor-pointer rounded-xl border p-4 transition-all ${
                  collectionMode === "direct"
                    ? "border-pink bg-pink/5 ring-2 ring-pink/20"
                    : "border-border hover:border-foreground/20"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-9 w-9 place-items-center rounded-lg bg-muted text-foreground">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Encaissement direct</p>
                      <p className="text-xs text-muted-foreground">Vos propres comptes marchands</p>
                    </div>
                  </div>
                  {collectionMode === "direct" && <Check className="h-5 w-5 text-pink" />}
                </div>
                <p className="mt-3 text-xs text-muted-foreground leading-relaxed">
                  L'argent arrive directement sur vos comptes FedaPay ou Stripe. Nécessite d'avoir un compte marchand approuvé et de renseigner vos clés API privées ci-dessous.
                </p>
              </div>
            </div>
          </div>

          {/* CONFIGURATION DES REVERSEMENTS (PAYOUTS) SI MODE PLATFORME */}
          {collectionMode === "platform" ? (
            <div className="rounded-xl border border-pink/20 bg-muted/30 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-pink" />
                <h3 className="font-semibold text-sm">Vos coordonnées pour recevoir vos retraits (Payouts)</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Ces informations seront utilisées dès que vous demanderez un retrait de vos gains dans l'onglet Finance.
              </p>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => updateSetting("payout_method", "mobile_money")}
                  className={`flex-1 rounded-lg border py-2 px-3 text-xs font-medium transition ${
                    payoutMethod === "mobile_money" ? "border-pink bg-pink text-white" : "border-border bg-background"
                  }`}
                >
                  Mobile Money (Bénin / Togo / Côte d'Ivoire / Sénégal)
                </button>
                <button
                  type="button"
                  onClick={() => updateSetting("payout_method", "bank_transfer")}
                  className={`flex-1 rounded-lg border py-2 px-3 text-xs font-medium transition ${
                    payoutMethod === "bank_transfer" ? "border-pink bg-pink text-white" : "border-border bg-background"
                  }`}
                >
                  Compte Bancaire (Virement / RIB)
                </button>
              </div>

              {payoutMethod === "mobile_money" ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Opérateur Mobile Money</Label>
                    <Input
                      placeholder="Ex. MTN Bénin, Moov, Wave, Celtiis"
                      value={String(s.payout_operator ?? "MTN Bénin")}
                      onChange={(e) => updateSetting("payout_operator", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Numéro de téléphone bénéficiaire</Label>
                    <Input
                      placeholder="+229 01 23 45 67"
                      value={String(s.payout_phone ?? "")}
                      onChange={(e) => updateSetting("payout_phone", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Nom complet du titulaire</Label>
                    <Input
                      placeholder="Nom et Prénom enregistrés"
                      value={String(s.payout_recipient_name ?? "")}
                      onChange={(e) => updateSetting("payout_recipient_name", e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Nom de votre banque</Label>
                    <Input
                      placeholder="Ex. BOA, Ecobank, UBA, Société Générale"
                      value={String(s.payout_bank_name ?? "")}
                      onChange={(e) => updateSetting("payout_bank_name", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">IBAN / RIB complet</Label>
                    <Input
                      placeholder="BJ66 BJ06 1010 ..."
                      value={String(s.payout_iban ?? "")}
                      onChange={(e) => updateSetting("payout_iban", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Nom du titulaire du compte</Label>
                    <Input
                      placeholder="Raison sociale ou nom complet"
                      value={String(s.payout_recipient_name ?? "")}
                      onChange={(e) => updateSetting("payout_recipient_name", e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* CONFIGURATION DES CLÉS PROPRES SI ENCAISSEMENT DIRECT */
            <div className="rounded-xl border border-border bg-muted/20 p-5 space-y-4">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <AlertCircle className="h-4 w-4" />
                <h3 className="font-semibold text-sm">Vos clés marchandes personnelles</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Renseignez ici vos clés API FedaPay (pour Mobile Money) et Stripe (pour cartes bancaires internationales).
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">FedaPay Clé Secrète (Live)</Label>
                  <Input
                    type="password"
                    placeholder="Laissez vide pour conserver la clé actuelle"
                    value={paymentSecrets.fedapaySecretKey}
                    onChange={(e) => updatePaymentSecret("fedapaySecretKey", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">FedaPay Clé Publique (Live)</Label>
                  <Input
                    placeholder="Laissez vide pour conserver la clé actuelle"
                    value={paymentSecrets.fedapayPublicKey}
                    onChange={(e) => updatePaymentSecret("fedapayPublicKey", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Stripe Clé Secrète (Live)</Label>
                  <Input
                    type="password"
                    placeholder="Laissez vide pour conserver la clé actuelle"
                    value={paymentSecrets.stripeSecretKey}
                    onChange={(e) => updatePaymentSecret("stripeSecretKey", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Stripe Clé Publique (Live)</Label>
                  <Input
                    placeholder="Laissez vide pour conserver la clé actuelle"
                    value={paymentSecrets.stripePublishableKey}
                    onChange={(e) => updatePaymentSecret("stripePublishableKey", e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                <section className="space-y-3 rounded-xl border bg-background p-4 sm:col-span-2">
                  <div>
                    <h4 className="text-sm font-semibold">Paiement Mobile Money manuel</h4>
                    <p className="mt-1 text-xs text-muted-foreground">Facultatif. Sans clé API FedaPay, ces coordonnées seront affichées au client lorsqu'il choisit Mobile Money.</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5"><Label className="text-xs">Opérateur</Label><Input placeholder="MTN, Moov, Celtiis…" value={String(s.direct_mobile_money_operator ?? "")} onChange={(e) => updateSetting("direct_mobile_money_operator", e.target.value)} /></div>
                    <div className="space-y-1.5"><Label className="text-xs">Numéro Mobile Money</Label><Input type="tel" placeholder="+229…" value={String(s.direct_mobile_money_phone ?? "")} onChange={(e) => updateSetting("direct_mobile_money_phone", e.target.value)} /></div>
                    <div className="space-y-1.5"><Label className="text-xs">Nom du titulaire</Label><Input placeholder="Nom enregistré sur le compte" value={String(s.direct_mobile_money_holder ?? "")} onChange={(e) => updateSetting("direct_mobile_money_holder", e.target.value)} /></div>
                  </div>
                </section>
                <section className="space-y-3 rounded-xl border bg-background p-4 sm:col-span-2">
                  <div>
                    <h4 className="text-sm font-semibold">Virement bancaire manuel</h4>
                    <p className="mt-1 text-xs text-muted-foreground">Facultatif. Les coordonnées seront présentées au client s'il choisit le virement bancaire.</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5"><Label className="text-xs">Banque</Label><Input placeholder="Nom de la banque" value={String(s.direct_bank_name ?? "")} onChange={(e) => updateSetting("direct_bank_name", e.target.value)} /></div>
                    <div className="space-y-1.5"><Label className="text-xs">IBAN / RIB / numéro de compte</Label><Input placeholder="Coordonnées bancaires" value={String(s.direct_bank_account ?? "")} onChange={(e) => updateSetting("direct_bank_account", e.target.value)} /></div>
                    <div className="space-y-1.5"><Label className="text-xs">Nom du titulaire</Label><Input placeholder="Nom complet ou raison sociale" value={String(s.direct_bank_holder ?? "")} onChange={(e) => updateSetting("direct_bank_holder", e.target.value)} /></div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* MOYENS DE PAIEMENT ACTIVÉS SUR LE SITE */}
          <div className="space-y-3 pt-2">
            <Label className="text-base font-semibold">Moyens de paiement acceptés sur votre site</Label>
            <div className="grid gap-3 sm:grid-cols-2">
              {CLIENT_PAYMENT_METHODS.map((m) => {
                const Icon = m.icon;
                const active = pm.includes(m.id);
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between rounded-xl border p-3.5 transition ${
                      active ? "border-foreground/30 bg-card" : "opacity-60 bg-muted/20"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-foreground">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{m.label}</p>
                        <p className="text-[11px] text-muted-foreground">{m.desc}</p>
                      </div>
                    </div>
                    <Switch
                      checked={active}
                      onCheckedChange={(checked) => {
                        const next = checked ? [...pm, m.id] : pm.filter((x) => x !== m.id);
                        updateSetting("payment_methods", next);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* COORDONNÉES AFFICHÉES POUR PAIEMENTS HORS-LIGNE / MANUELS */}
          <div className="grid gap-4 sm:grid-cols-2 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Numéro Mobile Money public (pour virement direct du client)</Label>
              <Input
                placeholder="+229 01 23 45 67 (MTN / Moov)"
                value={String(s.mobile_money_number ?? "")}
                onChange={(e) => updateSetting("mobile_money_number", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Coordonnées bancaires publiques (pour virement bancaire client)</Label>
              <Input
                placeholder="Ex. BOA Bénin — RIB: 0123456789012"
                value={String(s.bank_details ?? "")}
                onChange={(e) => updateSetting("bank_details", e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* SECTION 2 : ENTREPRISE & COORDONNÉES */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="grid gap-3 rounded-2xl border bg-card p-6 shadow-soft sm:grid-cols-2">
            <h2 className="text-lg font-bold sm:col-span-2">Informations Générales</h2>
            {txt("name", "Nom de l'entreprise")}
            {txt("phone", "Téléphone de contact")}
            {txt("email", "Email de contact")}
            {txt("address", "Adresse postale")}
            {txt("city", "Ville")}
            {txt("country", "Pays (code ISO, ex. BJ)")}
          </section>

          <section className="grid gap-3 rounded-2xl border bg-card p-6 shadow-soft sm:grid-cols-2">
            <h2 className="text-lg font-bold sm:col-span-2">
              {tenant.sector === "restaurant" ? "Région & Service Restaurant" : "Région & Formats"}
            </h2>
            {txt("currency", "Devise (ex. XOF, EUR, USD)")}
            {txt("timezone", "Fuseau horaire (ex. Africa/Porto-Novo)")}
            {txt("date_format", "Format de date (ex. dd/MM/yyyy)")}

            {tenant.sector === "restaurant" && (
              <>
                <div className="space-y-1.5">
                  <Label>Capacité par créneau</Label>
                  <Input
                    type="number"
                    value={Number(s.capacity ?? 40)}
                    onChange={(e) => updateSetting("capacity", Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Taux de fidélité (%)</Label>
                  <Input
                    type="number"
                    step="0.5"
                    value={Number(s.loyalty_rate ?? 0.01) * 100}
                    onChange={(e) => updateSetting("loyalty_rate", Number(e.target.value) / 100)}
                  />
                </div>
                <div className="flex items-center justify-between sm:col-span-2 pt-2">
                  <span className="text-sm font-medium">Accepter la livraison</span>
                  <Switch
                    checked={s.accepts_delivery !== false}
                    onCheckedChange={(v) => updateSetting("accepts_delivery", v)}
                  />
                </div>
                <div className="flex items-center justify-between sm:col-span-2">
                  <span className="text-sm font-medium">Accepter les commandes à emporter</span>
                  <Switch
                    checked={s.accepts_takeaway !== false}
                    onCheckedChange={(v) => updateSetting("accepts_takeaway", v)}
                  />
                </div>
              </>
            )}
          </section>
        </div>

        {/* SECTION 3 : MODULES DU SECTEUR */}
        <section className="space-y-3 rounded-2xl border bg-card p-6 shadow-soft">
          <h2 className="text-lg font-bold">Modules activés pour votre activité</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {modulesFor(tenant.sector).map((m) => (
              <label
                key={m.id}
                className="flex items-center justify-between rounded-xl border p-3 text-sm font-medium hover:bg-muted/40 cursor-pointer"
              >
                <span>{m.label}</span>
                <Switch
                  checked={f.enabled_modules.includes(m.id)}
                  onCheckedChange={(v) =>
                    setF({
                      ...f,
                      enabled_modules: v ? [...f.enabled_modules, m.id] : f.enabled_modules.filter((x) => x !== m.id),
                    })
                  }
                />
              </label>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
