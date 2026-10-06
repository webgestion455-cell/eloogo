import type { ReactNode } from "react";

export function PageHeader({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold text-foreground md:text-3xl">{title}</h1>
        {desc && <p className="mt-1 text-sm text-muted-foreground">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-soft">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-2xl font-semibold text-foreground">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Forbidden() {
  return <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">Vous n'avez pas accès à cette section.</div>;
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
