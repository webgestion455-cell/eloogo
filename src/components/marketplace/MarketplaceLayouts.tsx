import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ShoppingBag } from "lucide-react";

export function MarketplaceAuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100svh] bg-[#f7f5f7] text-zinc-900">
      <header className="border-b border-zinc-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/marketplace" className="inline-flex items-center gap-2.5 font-extrabold tracking-tight text-[#6d234d]">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#6d234d] text-white">
              <ShoppingBag className="h-5 w-5" />
            </span>
            <span>ElooGo <span className="font-medium text-zinc-500">Marketplace</span></span>
          </Link>
          <Link to="/marketplace" className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900">
            <ArrowLeft className="h-4 w-4" />
            Retour aux achats
          </Link>
        </div>
      </header>
      <main className="mx-auto flex min-h-[calc(100svh-9rem)] w-full max-w-6xl items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-zinc-200/80 bg-white p-4 shadow-[0_20px_70px_-35px_rgba(50,20,40,0.28)] sm:p-8">
          {children}
        </div>
      </main>
      <footer className="border-t border-zinc-200/80 bg-white/80 px-4 py-5 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} ElooGo Marketplace · Achats et ventes en toute confiance
      </footer>
    </div>
  );
}
