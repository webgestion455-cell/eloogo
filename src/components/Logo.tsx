import { Link } from "@tanstack/react-router";

export function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2">
      <span className={`grid h-8 w-8 place-items-center rounded-lg font-display text-lg font-bold ${inverted ? "bg-brass text-brass-foreground" : "bg-primary text-primary-foreground"}`}>V</span>
      <span className={`font-display text-xl font-semibold ${inverted ? "text-sidebar-foreground" : "text-foreground"}`}>Vitrelo</span>
    </Link>
  );
}
