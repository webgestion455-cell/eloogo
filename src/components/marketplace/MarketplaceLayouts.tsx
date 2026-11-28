import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, LifeBuoy, LockKeyhole, ShoppingBag, UserRound } from "lucide-react";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";

function Brand({ compact = false }: { compact?: boolean }) {
  return <Link to="/marketplace" aria-label="ElooGo Marketplace" className="inline-flex min-w-0 items-center gap-2.5">
    <span className={"grid shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground " + (compact ? "h-9 w-9" : "h-10 w-10")}><ShoppingBag className={compact ? "h-4 w-4" : "h-5 w-5"} /></span>
    <span className="min-w-0 text-base font-semibold tracking-tight">ElooGo <span className="font-normal text-muted-foreground">Marketplace</span></span>
  </Link>;
}

export function MarketplacePublicLayout({ children, query, suggestions }: { children: ReactNode; query?: string; suggestions?: string[] }) {
  return <div className="marketplace-shell flex min-h-screen flex-col bg-background text-foreground">
    <MarketplaceHeader query={query} suggestions={suggestions} />
    <div className="min-w-0 flex-1">{children}</div>
    <MarketplaceFooter />
  </div>;
}

export function MarketplaceCartLayout({ children }: { children: ReactNode }) {
  return <div className="marketplace-shell flex min-h-screen flex-col bg-background text-foreground">
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <Brand />
        <nav className="flex items-center gap-2 sm:gap-4">
          <Link to="/marketplace" className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"><ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Retour aux achats</span><span className="sm:hidden">Achats</span></Link>
          <Link to="/marketplace/compte" aria-label="Mon compte" className="inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-medium transition hover:bg-muted"><UserRound className="h-4 w-4" /><span className="hidden sm:inline">Mon compte</span></Link>
        </nav>
      </div>
    </header>
    <main className="min-w-0 flex-1">{children}</main>
    <footer className="border-t bg-card/70">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-muted-foreground sm:px-6">
        <span>© {new Date().getFullYear()} ElooGo</span>
        <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3.5 w-3.5" /> Votre panier est conservé sur cet appareil ou votre compte</span>
        <Link to="/marketplace" className="font-medium text-primary">Continuer mes achats</Link>
      </div>
    </footer>
  </div>;
}

export function MarketplaceCheckoutLayout({ children, step = 2 }: { children: ReactNode; step?: 1 | 2 | 3 }) {
  const steps = [{ label: "Panier", number: 1 }, { label: "Livraison", number: 2 }, { label: "Confirmation", number: 3 }];
  return <div className="marketplace-shell min-h-screen bg-background text-foreground">
    <header className="border-b bg-card/90">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Brand compact />
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground sm:text-sm"><LockKeyhole className="h-4 w-4 text-primary" /> Commande sécurisée</span>
      </div>
    </header>
    <div className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
      <ol aria-label="Étapes de commande" className="grid grid-cols-3 gap-2">
        {steps.map((item) => <li key={item.number} aria-current={item.number === step ? "step" : undefined} className="flex min-w-0 items-center gap-2">
          <span className={"grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold " + (item.number <= step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{item.number}</span>
          <span className={"truncate text-xs font-medium sm:text-sm " + (item.number === step ? "text-foreground" : "text-muted-foreground")}>{item.label}</span>
        </li>)}
      </ol>
    </div>
    <main className="mx-auto w-full max-w-5xl px-4 pb-12 pt-6 sm:px-6">{children}</main>
    <div className="border-t bg-card/60">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-muted-foreground sm:px-6">
        <span>Besoin d’aide pendant votre commande ?</span>
        <a href="mailto:support@eloogo.app" className="inline-flex min-h-9 items-center gap-2 font-semibold text-primary"><LifeBuoy className="h-4 w-4" /> Assistance ElooGo</a>
      </div>
    </div>
  </div>;
}

export function MarketplaceAuthLayout({ children }: { children: ReactNode }) {
  return <div className="marketplace-auth-layout flex min-h-screen items-center justify-center bg-muted/35 px-4 py-10">
    <div className="w-full max-w-md">
      <div className="mb-7 flex justify-center"><Brand /></div>
      <div className="rounded-3xl border bg-card p-5 shadow-sm sm:p-8">{children}</div>
      <p className="mt-5 text-center text-xs text-muted-foreground">ElooGo · Un commerce plus simple</p>
    </div>
  </div>;
}

export function MarketplacePrivateLayout({ children }: { children: ReactNode }) {
  return <div className="marketplace-private-layout min-h-screen min-w-0 bg-background text-foreground">{children}</div>;
}
