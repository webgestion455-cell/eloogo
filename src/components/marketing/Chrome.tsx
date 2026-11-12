import { openCookieSettings } from "@/components/CookieConsent";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/lib/theme";
import bgImg from "@/assets/bg-eloogo.jpg";
import { PublicSupportChatWidget } from "@/components/support/PublicSupportChatWidget";

const LINKS = [
  { to: "/fonctionnalites", label: "Fonctionnalités" },
  { to: "/secteurs", label: "Secteurs" },
  { to: "/tarifs", label: "Tarifs" },
  { to: "/securite", label: "Sécurité" },
  { to: "/developers/", label: "Développeurs & API" },
  { to: "/assistance", label: "Assistance" },
  { to: "/carrieres", label: "Carrières" },
  { to: "/partenaires", label: "Partenaires" },
  { to: "/contact", label: "Contact" },
] as const;

/** Adds the "in" class when the element scrolls into view (CSS-driven reveal). */
export function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { el.classList.add("in"); io.disconnect(); } }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

export function MarketingLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <div className="relative min-h-screen w-full bg-background text-foreground">
      <header className={`fixed inset-x-0 top-0 z-[1000] transition-all duration-300 ${scrolled ? "border-b bg-background/80 backdrop-blur-xl" : "bg-transparent"}`}>
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <Link key={l.to} to={l.to} className="rounded-full px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground" activeProps={{ className: "text-foreground bg-muted" }}>{l.label}</Link>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            <ThemeToggle />
            <Button asChild variant="ghost" size="sm"><Link to="/auth">Se connecter</Link></Button>
            <Button asChild size="sm" className="rounded-full"><Link to="/auth" search={{ mode: "signup" }}>Commencer</Link></Button>
          </div>
          <button aria-label={open ? "Fermer le menu" : "Ouvrir le menu"} className="flex h-12 w-12 flex-col items-center justify-center gap-0.5 rounded-xl md:hidden" onClick={() => setOpen(!open)}>
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            <span className="text-[9px] font-semibold tracking-[0.12em]">MENU</span>
          </button>
        </div>
        {open && (
          <div className="animate-rise border-t bg-background px-5 pb-6 md:hidden">
            {LINKS.map((l) => (
              <Link key={l.to} to={l.to} onClick={() => setOpen(false)} className="block border-b py-4 text-lg">{l.label}</Link>
            ))}
            <div className="mt-5 grid gap-2">
              <ThemeToggle className="justify-self-start" />
              <Button asChild variant="outline"><Link to="/auth" onClick={() => setOpen(false)}>Se connecter</Link></Button>
              <Button asChild><Link to="/auth" search={{ mode: "signup" }} onClick={() => setOpen(false)}>Commencer gratuitement</Link></Button>
            </div>
          </div>
        )}
      </header>
      <main className="w-full min-w-0 pt-16">{children}</main>
      <CtaBand />
      <footer className="border-t">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 lg:grid-cols-[1.2fr_2fr]">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-xs text-sm text-muted-foreground">L'infrastructure SaaS qui donne à chaque entreprise son site, son dashboard et ses outils métier.</p>
<a href="/developers/" className="block text-sm font-medium text-primary hover:underline">Développeurs &amp; API <span aria-hidden="true">↗</span></a>
          </div>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 sm:gap-8">
            <FooterCol title="Produit" items={[["/fonctionnalites", "Fonctionnalités"], ["/tarifs", "Tarifs"], ["/securite", "Sécurité"]]} />
            <FooterCol title="Secteurs" items={[["/secteurs", "Restaurants"], ["/secteurs", "Écoles"], ["/secteurs", "Cliniques"], ["/secteurs", "Hôtels"], ["/secteurs", "Tous les secteurs"]]} />
            <FooterCol title="Entreprise" items={[["/assistance", "Centre d’assistance"], ["/carrieres", "Carrières"], ["/partenaires", "Partenaires"], ["/contact", "Contact"], ["/auth", "Connexion"], ["/privacy", "Confidentialité"], ["/terms", "Conditions"]]} />
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-col gap-2 border-t px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} ElooGo. Tous droits réservés.</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1"><Link to="/privacy" className="hover:text-foreground">Politique de confidentialité</Link><Link to="/terms" className="hover:text-foreground">Conditions d'utilisation</Link><Link to="/data-deletion" className="hover:text-foreground">Suppression des données</Link><button type="button" onClick={openCookieSettings} className="hover:text-foreground">Cookies</button></p>
        </div>
      </footer>
      <div className="h-16 md:hidden" />
      <nav aria-label="Navigation mobile" className="fixed inset-x-0 bottom-0 z-[1000] grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
        {[{ to: "/", label: "Accueil" }, { to: "/fonctionnalites", label: "Produit" }, { to: "/secteurs", label: "Secteurs" }, { to: "/tarifs", label: "Tarifs" }, { to: "/auth", label: "Compte" }].map((l) => (
          <Link key={l.to} to={l.to} activeOptions={{ exact: l.to === "/" }} className="flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted-foreground" activeProps={{ className: "text-foreground font-semibold" }}>
            <span className="h-1.5 w-1.5 rounded-full bg-primary opacity-0 transition [[aria-current=page]_&]:opacity-100" />{l.label}
          </Link>
        ))}
      </nav>
      <PublicSupportChatWidget />
    </div>
  );
}

function FooterCol({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-3 space-y-2 break-words text-xs text-muted-foreground sm:text-sm">
        {items.map(([to, l]) => <li key={l}><Link to={to} className="hover:text-foreground">{l}</Link></li>)}
      </ul>
    </div>
  );
}

function CtaBand() {
  return (
    <section className="px-5 py-20">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-hero px-6 py-16 text-center text-primary-foreground md:py-24">
        <div className="bg-grid absolute inset-0 opacity-30 invert" />
        <h2 className="relative mx-auto max-w-2xl text-4xl font-semibold md:text-5xl">Lancez votre espace aujourd'hui.</h2>
        <p className="relative mx-auto mt-4 max-w-lg text-primary-foreground/70">Site public, dashboard et outils métier prêts en quelques minutes. Sans carte bancaire.</p>
        <Button asChild size="lg" variant="secondary" className="relative mt-8 rounded-full">
          <Link to="/auth" search={{ mode: "signup" }}>Créer mon espace <ArrowRight className="ml-1 h-4 w-4" /></Link>
        </Button>
      </Reveal>
    </section>
  );
}

export function PageHero({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return (
    <section className="relative overflow-hidden">
      <img src={bgImg} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-25 dark:opacity-20" />
      <div className="bg-aurora" />
      <div className="bg-grid absolute inset-0" />
      <div className="relative mx-auto max-w-4xl px-5 pb-16 pt-20 text-center md:pt-28">
        <p className="animate-rise text-sm font-medium text-muted-foreground">{eyebrow}</p>
        <h1 className="text-gradient animate-rise mt-4 text-4xl font-semibold leading-[1.05] md:text-6xl">{title}</h1>
        <p className="animate-rise mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">{text}</p>
      </div>
    </section>
  );
}

          </div>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 sm:gap-8">
            <FooterCol title="Produit" items={[["/fonctionnalites", "Fonctionnalités"], ["/tarifs", "Tarifs"], ["/securite", "Sécurité"]]} />
            <FooterCol title="Secteurs" items={[["/secteurs", "Restaurants"], ["/secteurs", "Écoles"], ["/secteurs", "Cliniques"], ["/secteurs", "Hôtels"], ["/secteurs", "Tous les secteurs"]]} />
            <FooterCol title="Entreprise" items={[["/assistance", "Centre d’assistance"], ["/carrieres", "Carrières"], ["/partenaires", "Partenaires"], ["/contact", "Contact"], ["/auth", "Connexion"], ["/privacy", "Confidentialité"], ["/terms", "Conditions"]]} />
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-col gap-2 border-t px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} ElooGo. Tous droits réservés.</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1"><Link to="/privacy" className="hover:text-foreground">Politique de confidentialité</Link><Link to="/terms" className="hover:text-foreground">Conditions d'utilisation</Link><Link to="/data-deletion" className="hover:text-foreground">Suppression des données</Link><button type="button" onClick={openCookieSettings} className="hover:text-foreground">Cookies</button></p>
        </div>
      </footer>
      <div className="h-16 md:hidden" />
      <nav aria-label="Navigation mobile" className="fixed inset-x-0 bottom-0 z-[1000] grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
        {[{ to: "/", label: "Accueil" }, { to: "/fonctionnalites", label: "Produit" }, { to: "/secteurs", label: "Secteurs" }, { to: "/tarifs", label: "Tarifs" }, { to: "/auth", label: "Compte" }].map((l) => (
          <Link key={l.to} to={l.to} activeOptions={{ exact: l.to === "/" }} className="flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted-foreground" activeProps={{ className: "text-foreground font-semibold" }}>
            <span className="h-1.5 w-1.5 rounded-full bg-primary opacity-0 transition [[aria-current=page]_&]:opacity-100" />{l.label}
          </Link>
        ))}
      </nav>
      <PublicSupportChatWidget />
    </div>
  );
}

function FooterCol({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-3 space-y-2 break-words text-xs text-muted-foreground sm:text-sm">
        {items.map(([to, l]) => <li key={l}><Link to={to} className="hover:text-foreground">{l}</Link></li>)}
      </ul>
    </div>
  );
}

function CtaBand() {
  return (
    <section className="px-5 py-20">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-hero px-6 py-16 text-center text-primary-foreground md:py-24">
        <div className="bg-grid absolute inset-0 opacity-30 invert" />
        <h2 className="relative mx-auto max-w-2xl text-4xl font-semibold md:text-5xl">Lancez votre espace aujourd'hui.</h2>
        <p className="relative mx-auto mt-4 max-w-lg text-primary-foreground/70">Site public, dashboard et outils métier prêts en quelques minutes. Sans carte bancaire.</p>
        <Button asChild size="lg" variant="secondary" className="relative mt-8 rounded-full">
          <Link to="/auth" search={{ mode: "signup" }}>Créer mon espace <ArrowRight className="ml-1 h-4 w-4" /></Link>
        </Button>
      </Reveal>
    </section>
  );
}

export function PageHero({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return (
    <section className="relative overflow-hidden">
      <img src={bgImg} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-25 dark:opacity-20" />
      <div className="bg-aurora" />
      <div className="bg-grid absolute inset-0" />
      <div className="relative mx-auto max-w-4xl px-5 pb-16 pt-20 text-center md:pt-28">
        <p className="animate-rise text-sm font-medium text-muted-foreground">{eyebrow}</p>
        <h1 className="text-gradient animate-rise mt-4 text-4xl font-semibold leading-[1.05] md:text-6xl">{title}</h1>
        <p className="animate-rise mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">{text}</p>
      </div>
    </section>
  );
}
