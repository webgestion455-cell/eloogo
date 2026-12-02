import type { ReactNode } from "react";

export function MarketplaceAuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100svh] bg-white text-zinc-900 lg:grid lg:grid-cols-[.92fr_1.08fr]">
      <aside className="relative hidden min-h-[100svh] overflow-hidden bg-[#211923] px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div className="pointer-events-none absolute -right-32 -top-24 h-[34rem] w-[34rem] rounded-full bg-[#9a5578]/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-36 -left-24 h-[30rem] w-[30rem] rounded-full bg-[#b28a60]/15 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl border border-white/20 bg-white/10 text-xl font-black">E</span>
          <span><strong className="block text-lg font-extrabold tracking-tight">ElooGo</strong><span className="text-[10px] font-bold uppercase tracking-[.24em] text-white/55">Marketplace</span></span>
        </div>
        <div className="relative max-w-xl">
          <p className="text-xs font-extrabold uppercase tracking-[.22em] text-[#d8b78f]">Espace vendeurs</p>
          <h2 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-[-.045em] xl:text-5xl">Votre activité mérite <span className="text-[#d8b78f]">une vitrine à sa hauteur.</span></h2>
          <p className="mt-5 max-w-lg text-sm leading-7 text-white/70">Présentez vos produits, développez votre clientèle et pilotez votre boutique depuis un espace professionnel sécurisé.</p>
          <div className="mt-9 grid gap-4 text-sm text-white/80">
            <div className="flex items-center gap-3"><span className="h-2 w-2 rounded-full bg-[#d8b78f]"/>Une boutique et un catalogue sous votre contrôle</div>
            <div className="flex items-center gap-3"><span className="h-2 w-2 rounded-full bg-[#d8b78f]"/>Un suivi clair des commandes et expéditions</div>
            <div className="flex items-center gap-3"><span className="h-2 w-2 rounded-full bg-[#d8b78f]"/>Des versements encadrés et traçables</div>
          </div>
        </div>
        <p className="relative text-xs text-white/45">© {new Date().getFullYear()} ElooGo Marketplace · Espace professionnel</p>
      </aside>
      <main className="flex min-h-[100svh] w-full items-center justify-center px-5 py-8 sm:px-10 lg:px-14">
        <div className="w-full max-w-[440px]">{children}</div>
      </main>
    </div>
  );
}
