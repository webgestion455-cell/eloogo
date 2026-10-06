import { Link } from "@tanstack/react-router";

/** ElooGo symbol: two interlocking orbits forming an "infinite go" loop, with a pink spark. */
export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="eg-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent-pink, #ec4899)" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" className="fill-foreground" />
      <path d="M11 20c0-4 3-6.5 6-6.5 5 0 6 13 11 13 3 0 5-2.5 5-6.5s-2-6.5-5-6.5c-5 0-6 13-11 13-3 0-6-2.5-6-6.5Z"
        fill="none" stroke="url(#eg-g)" strokeWidth="3.2" strokeLinecap="round" className="text-background svg-draw" />
      <circle cx="28" cy="13.5" r="2.4" fill="var(--accent-pink, #ec4899)" className="svg-pop" />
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
