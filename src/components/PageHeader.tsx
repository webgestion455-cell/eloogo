import type { ReactNode } from "react";

export function PageHeader({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-5">
      <div className="min-w-0">
        <h1 className="text-[1.65rem] font-semibold leading-tight tracking-tight text-foreground md:text-[1.9rem]">{title}</h1>
        {desc && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border/70 bg-card p-4 shadow-none">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <p className="min-w-0 flex-1 text-xs font-medium leading-5 text-muted-foreground">{label}</p>
        <p className="shrink-0 text-right font-display text-xl font-semibold tabular-nums text-foreground sm:text-2xl">{value}</p>
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Forbidden() {
  return <div className="border-y border-border/70 py-8 text-center text-sm text-muted-foreground">Vous n'avez pas accès à cette section.</div>;
}

const TONES: Record<string, string> = {
  received: "bg-accent text-accent-foreground", preparing: "bg-brass/25 text-foreground", ready: "bg-success/20 text-foreground",
  out_for_delivery: "bg-primary text-primary-foreground", delivered: "bg-muted text-muted-foreground", completed: "bg-muted text-muted-foreground",
  cancelled: "bg-destructive/15 text-destructive", pending: "bg-brass/25 text-foreground", confirmed: "bg-success/20 text-foreground",
  seated: "bg-primary text-primary-foreground", no_show: "bg-destructive/15 text-destructive",
};
export function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone] ?? "bg-muted text-muted-foreground"}`}>{children}</span>;
}
