import { Link } from "@tanstack/react-router";

/** ElooGo symbol: a symmetric infinite loop ("infinite go") with a pink spark. */
export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="10" className="fill-foreground" />
      <path d="M8 20C8 13 14 12 20 20C26 28 32 27 32 20C32 13 26 12 20 20C14 28 8 27 8 20Z"
        fill="none" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" className="stroke-background svg-draw" />
      <circle cx="31" cy="11.5" r="2.6" fill="var(--pink)" className="svg-pop" />
    </svg>
  );
}

export function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <Link to="/" className="group inline-flex items-center gap-2" aria-label="ElooGo, accueil">
      <LogoMark className="h-8 w-8 transition-transform duration-500 group-hover:rotate-[8deg] group-hover:scale-105" />
      <span className={`text-xl font-semibold tracking-tight ${inverted ? "text-sidebar-foreground" : "text-foreground"}`}>
        Eloo<span className="text-pink">Go</span>
      </span>
    </Link>
  );
}
