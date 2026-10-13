import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, Image as ImageIcon, LayoutGrid, Palette, Phone, Rocket, Share2, Users, Globe, CreditCard, X, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { kindsFor } from "@/modules/kinds";
import { Button } from "@/components/ui/button";

type Step = { id: string; icon: typeof Check; title: string; why: string; how: string; to: string; label: string; done: boolean; optional?: boolean };

/** Automatic, data-driven setup guide: each step checks itself from the real data of the business. */
export function GettingStarted() {
  const { tenant, can } = useTenant();
  const dismissKey = `eg-guide-hidden-${tenant.id}`;
  const [hidden, setHidden] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => { setHidden(localStorage.getItem(dismissKey) === "1"); }, [dismissKey]);
  const kind = kindsFor(tenant.sector, tenant.enabled_modules ?? []).find((k) => k.publicable);
  const restaurant = tenant.sector === "restaurant";
  const { data } = useQuery({
    queryKey: ["guide", tenant.id],
    queryFn: async () => {
      const [site, items, team, doms, sub] = await Promise.all([
        db.from("sites").select("draft, published_at, draft_updated_at").eq("tenant_id", tenant.id).maybeSingle(),
        restaurant ? db.from("menu_items").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id)
          : db.from("records").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id).eq("kind", kind?.id ?? "-"),
        db.from("tenant_members").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id),
        db.from("domains").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id),
        db.from("subscriptions").select("status").eq("tenant_id", tenant.id).maybeSingle(),
      ]);
      const d = (site.data?.draft ?? {}) as { brand?: { logoUrl?: string; tagline?: string }; hero?: { image?: string; title?: string }; contact?: { phone?: string; address?: string; email?: string }; theme?: { primary?: string } };
      return {
        logo: Boolean(d.brand?.logoUrl), hero: Boolean(d.hero?.image), contact: Boolean(d.contact?.phone && (d.contact?.address || d.contact?.email)),
        items: items.count ?? 0, published: Boolean(site.data?.published_at && site.data?.draft_updated_at && site.data.published_at >= site.data.draft_updated_at) || Boolean(site.data?.published_at && (items.count ?? 0) > 0 && d.brand?.logoUrl),
        team: (team.count ?? 0) > 1, domain: (doms.count ?? 0) > 0, paid: sub.data?.status === "active",
      };
    },
  });
    // Seuls les gestionnaires/administrateurs voient le guide de configuration initiale
  const canManage = can("site.edit") || can("settings.manage");
  if (!data || hidden || !canManage) return null;
  const s = tenant.slug;
  const itemLabel = restaurant ? "plats" : kind?.label.toLowerCase() ?? "contenus";
  const steps: Step[] = [
    { id: "logo", icon: Palette, title: "Ajoutez votre logo et vos couleurs", why: "Votre logo apparaît sur votre site, vos emails et vos factures : c'est la première impression.", how: "Ouvrez « Site public » > onglet Contenu > Logo > « Choisir une image ». Puis l'onglet Style pour vos couleurs.", to: `/app/${s}/site`, label: "Ajouter mon logo", done: data.logo },
    { id: "hero", icon: ImageIcon, title: "Choisissez une belle image principale", why: "La grande image en haut du site donne envie de rester. Préférez une photo réelle, lumineuse, au format paysage.", how: "Site public > Contenu > Image principale. Ajoutez aussi quelques photos dans la galerie.", to: `/app/${s}/site`, label: "Ajouter l'image", done: data.hero },
    { id: "contact", icon: Phone, title: "Indiquez vos coordonnées", why: "Vos clients doivent pouvoir vous appeler, vous écrire et vous trouver en un geste.", how: "Site public > onglet Coordonnées : téléphone, email, adresse, horaires, WhatsApp.", to: `/app/${s}/site`, label: "Compléter", done: data.contact },
    { id: "items", icon: LayoutGrid, title: `Ajoutez vos premiers ${itemLabel}`, why: "Un site sans offre ne vend pas. Ajoutez au moins 3 éléments avec photo, prix et description courte.", how: restaurant ? "Menu > « Ajouter un plat ». Importez une photo pour chaque plat." : `Ouvrez « ${kind?.label ?? "Contenus"} » > « Ajouter » et cochez « Visible sur le site ».`, to: restaurant ? `/app/${s}/menu` : `/app/${s}/m/${kind?.id ?? ""}`, label: "Ajouter", done: data.items >= 1 },
    { id: "publish", icon: Rocket, title: "Publiez votre site", why: "Vos modifications restent en brouillon tant que vous ne publiez pas : le site en ligne ne casse jamais.", how: "Site public > « Aperçu brouillon » pour vérifier, puis le bouton « Publier ».", to: `/app/${s}/site`, label: "Publier", done: data.published },
    { id: "share", icon: Share2, title: "Partagez votre adresse", why: "Envoyez le lien à vos clients sur WhatsApp, Facebook et mettez-le dans votre bio Instagram.", how: "Copiez le lien ci-dessous et partagez-le.", to: `/s/${s}`, label: "Copier le lien", done: data.published && localStorage.getItem(`eg-shared-${tenant.id}`) === "1" },
    { id: "team", icon: Users, title: "Invitez votre équipe", why: "Chaque membre a son propre accès et ne voit que ce que son rôle autorise.", how: "Équipe > « Inviter » : email + rôle.", to: `/app/${s}/team`, label: "Inviter", done: data.team, optional: true },
    { id: "domain", icon: Globe, title: "Votre propre nom de domaine", why: "Une adresse comme monentreprise.com inspire confiance.", how: "Domaines > recherchez, achetez ou connectez un domaine existant.", to: `/app/${s}/domains`, label: "Choisir un domaine", done: data.domain, optional: true },
    { id: "plan", icon: CreditCard, title: "Activez votre abonnement", why: "Gardez les fonctionnalités Pro après l'essai gratuit de 14 jours.", how: "Abonnement > choisissez le plan, mensuel ou annuel, et le moyen de paiement.", to: `/app/${s}/billing`, label: "Voir les plans", done: data.paid, optional: true },
  ].filter((x) => x.id !== "team" || can("team.manage")) as Step[];
  const done = steps.filter((x) => x.done).length;
  const pct = Math.round((done / steps.length) * 100);
  const next = steps.find((x) => !x.done);
  const current = openId ?? next?.id ?? null;
  const C = 2 * Math.PI * 26;
  const url = typeof window !== "undefined" ? `${window.location.origin}/s/${s}` : `/s/${s}`;
  async function share() {
    try { if (navigator.share) await navigator.share({ title: tenant.name, url }); else { await navigator.clipboard.writeText(url); toast.success("Lien copié"); } localStorage.setItem(`eg-shared-${tenant.id}`, "1"); } catch { /* cancelled */ }
  }
  function hide() { localStorage.setItem(dismissKey, "1"); setHidden(true); toast("Guide masqué. Vous pouvez le rouvrir depuis Paramètres > Guide.", { duration: 4000 }); }

  return (
    <section className="relative mb-6 overflow-hidden rounded-3xl border bg-card shadow-soft animate-rise">
      <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-pink/10 blur-3xl" />
      <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-b p-5 sm:p-6">
        <svg viewBox="0 0 60 60" className="h-14 w-14 -rotate-90 sm:h-16 sm:w-16" aria-hidden>
          <circle cx="30" cy="30" r="26" fill="none" stroke="currentColor" strokeOpacity=".1" strokeWidth="5" />
          <circle cx="30" cy="30" r="26" fill="none" stroke="var(--color-pink)" strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C - (C * pct) / 100} className="gs-ring" />
          <text x="30" y="34" textAnchor="middle" className="rotate-90 fill-foreground text-[13px] font-semibold" style={{ transformOrigin: "30px 30px" }}>{pct}%</text>
        </svg>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink"><Sparkles className="h-3.5 w-3.5" />Guide de démarrage</p>
          <h2 className="mt-0.5 text-lg font-semibold sm:text-xl">{pct === 100 ? "Bravo, votre entreprise est prête" : `Plus que ${steps.length - done} étape${steps.length - done > 1 ? "s" : ""} pour un site professionnel`}</h2>
          <p className="text-sm text-muted-foreground">{done}/{steps.length} terminées · chaque étape se coche toute seule.</p>
        </div>
        <button onClick={hide} aria-label="Masquer le guide" className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"><X className="h-4 w-4" /></button>
      </div>
      <ol className="relative divide-y">
        {steps.map((st, i) => {
          const open = current === st.id;
          return (
            <li key={st.id}>
              <button onClick={() => setOpenId(open ? "" : st.id)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3.5 text-left transition hover:bg-muted/40 sm:px-6" aria-expanded={open}>
                <span className={`grid h-8 w-8 place-items-center rounded-full border text-xs font-semibold transition ${st.done ? "border-pink bg-pink text-pink-foreground" : open ? "border-pink text-pink" : "text-muted-foreground"}`}>{st.done ? <Check className="h-4 w-4 svg-pop" /> : i + 1}</span>
                <span className="min-w-0"><span className={`block truncate font-medium ${st.done ? "text-muted-foreground line-through decoration-pink/50" : ""}`}>{st.title}</span>{st.optional && <span className="text-[11px] text-muted-foreground">Recommandé</span>}</span>
                <ChevronDown className={`h-4 w-4 text-muted-foreground transition ${open ? "rotate-180" : ""}`} />
              </button>
              <div className={`grid transition-all duration-500 ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                <div className="overflow-hidden">
                  <div className="mx-5 mb-4 grid gap-3 rounded-2xl bg-muted/50 p-4 sm:mx-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-5">
                    <span className="hidden h-11 w-11 place-items-center rounded-2xl bg-pink/10 text-pink sm:grid"><st.icon className="h-5 w-5" /></span>
                    <div className="min-w-0">
                      <p className="text-sm"><b>Pourquoi :</b> {st.why}</p>
                      <p className="mt-1.5 text-sm text-muted-foreground"><b className="text-foreground">Comment :</b> {st.how}</p>
                      {st.id === "share" && <p className="mt-2 break-all rounded-lg border bg-background px-3 py-2 font-mono text-xs">{url}</p>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {st.id === "share" ? <Button size="sm" className="rounded-full" onClick={share}><Share2 className="mr-1.5 h-4 w-4" />Partager le lien</Button>
                          : <Button size="sm" asChild className="rounded-full"><Link to={st.to as "/app"}>{st.label}<ArrowRight className="ml-1.5 h-4 w-4" /></Link></Button>}
                        {st.id === "publish" && <Button size="sm" variant="outline" asChild className="rounded-full"><a href={`/s/${s}?preview=draft`} target="_blank" rel="noreferrer">Voir l'aperçu</a></Button>}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** One-time welcome tour shown right after the business space is created. */
export function WelcomeTour() {
  const { tenant } = useTenant();
  const key = `eg-tour-${tenant.id}`;
  const [i, setI] = useState(-1);
  useEffect(() => { if (localStorage.getItem(key) !== "1") setI(0); }, [key]);
  const slides = [
    { icon: Sparkles, t: `Bienvenue dans ${tenant.name}`, d: "Votre espace est prêt : un tableau de bord pour gérer votre activité et un site public pour vos clients. Nous allons vous guider pas à pas." },
    { icon: LayoutGrid, t: "Votre tableau de bord", d: "Le menu de gauche (ou « Plus » en bas sur téléphone) donne accès à tous vos modules. Chaque membre ne voit que ce que son rôle autorise." },
    { icon: Palette, t: "Votre site, sans rien coder", d: "Dans « Site public », changez textes, photos, couleurs et pages. Tout est enregistré en brouillon automatiquement." },
    { icon: Rocket, t: "Publiez quand vous êtes prêt", d: "Le bouton « Publier » met votre site en ligne. Le guide de démarrage du tableau de bord vous indique quoi faire ensuite." },
  ];
  if (i < 0) return null;
  const sl = slides[i]!;
  const close = () => { localStorage.setItem(key, "1"); setI(-1); };
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="tour-t">
      <div key={i} className="pay-card relative w-full max-w-md overflow-hidden rounded-3xl border bg-card p-7 text-center shadow-deep sm:p-8">
        <div className="bg-aurora pointer-events-none opacity-60" />
        <button onClick={close} aria-label="Fermer" className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full hover:bg-muted"><X className="h-4 w-4" /></button>
        <div className="pay-orbit relative mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-pink/10 text-pink"><sl.icon className="h-9 w-9" /></div>
        <h2 id="tour-t" className="relative mt-5 text-2xl font-semibold tracking-tight">{sl.t}</h2>
        <p className="relative mt-2 text-sm text-muted-foreground">{sl.d}</p>
        <div className="relative mt-6 flex justify-center gap-1.5">{slides.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-6 bg-pink" : "w-1.5 bg-muted-foreground/30"}`} />)}</div>
        <div className="relative mt-6 flex gap-2">
          {i > 0 ? <Button variant="outline" className="flex-1 rounded-full" onClick={() => setI(i - 1)}>Retour</Button> : <Button variant="ghost" className="flex-1 rounded-full" onClick={close}>Passer</Button>}
          <Button className="flex-1 rounded-full" onClick={() => (i < slides.length - 1 ? setI(i + 1) : close())}>{i < slides.length - 1 ? "Suivant" : "Commencer"}</Button>
        </div>
      </div>
    </div>
  );
}

/** Lets the owner bring the guide back after hiding it. */
export function reopenGuide(tenantId: string) { localStorage.removeItem(`eg-guide-hidden-${tenantId}`); localStorage.removeItem(`eg-tour-${tenantId}`); }
