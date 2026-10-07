import { Check, LayoutDashboard, Globe, ShieldCheck, Sparkles, Link2, CreditCard } from "lucide-react";
import { LogoMark } from "@/components/Logo";

const STAGES = [
  { icon: ShieldCheck, title: "Espace sécurisé", text: "Isolation de vos données et des permissions de votre équipe." },
  { icon: Globe, title: "Site public", text: "Pages, couleurs et contenus générés selon votre secteur." },
  { icon: LayoutDashboard, title: "Dashboard métier", text: "Modules, rôles et tableaux de bord prêts à l'emploi." },
  { icon: Link2, title: "Adresse en ligne", text: "Votre adresse publique est réservée et publiée." },
  { icon: Sparkles, title: "Finalisation", text: "Derniers réglages et contrôle qualité." },
];
export const BUILD_STEPS = STAGES.length;

/** Full-screen animated creation sequence: 3D orbit, horizontal morphing stage cards, progress, then success. */
export function BuildScreen({ stage, done, name, slug, paid, onDashboard, onSite, onPay }: {
  stage: number; done: boolean; name: string; slug: string | null; paid: boolean;
  onDashboard: () => void; onSite: () => void; onPay: () => void;
}) {
  const pct = done ? 100 : Math.round(((stage + 0.5) / STAGES.length) * 100);
  return (
    <div className="dark relative flex min-h-[100dvh] flex-col overflow-hidden bg-background text-foreground">
      <div className="bg-aurora" />
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" />
      <header className="relative z-10 flex items-center gap-2 px-5 py-5 sm:px-8"><LogoMark className="h-7 w-7" /><span className="font-semibold">ElooGo</span></header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-10">
        {/* 3D orbit */}
        <div className="relative h-40 w-40 sm:h-52 sm:w-52" style={{ perspective: "800px" }}>
          <div className="absolute inset-0 rounded-full border border-pink/40 animate-orbit" style={{ transformStyle: "preserve-3d" }} />
          <div className="absolute inset-4 rounded-full border border-foreground/20 animate-orbit" style={{ animationDuration: "26s", animationDirection: "reverse" }} />
          <div className={`absolute inset-0 grid place-items-center transition-all duration-700 ${done ? "scale-110" : ""}`}>
            {done ? (
              <svg viewBox="0 0 100 100" className="h-24 w-24 sm:h-28 sm:w-28">
                <circle cx="50" cy="50" r="44" className="svg-ring" fill="none" stroke="var(--pink)" strokeWidth="2" />
                <circle cx="50" cy="50" r="38" className="svg-pop" fill="var(--pink)" />
                <path d="M32 51 l12 12 l24 -26" className="svg-draw" style={{ ["--len" as string]: 70 }} fill="none" stroke="var(--pink-foreground)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              <div className="animate-float"><LogoMark className="h-16 w-16 sm:h-20 sm:w-20" /></div>
            )}
          </div>
          {!done && [0, 1, 2].map((i) => <span key={i} className="absolute left-1/2 top-1/2 h-2 w-2 rounded-full bg-pink svg-spin" style={{ transformOrigin: `0 ${60 + i * 14}px`, animationDuration: `${3 + i}s` }} />)}
        </div>

        <h1 className="mt-8 text-center text-3xl font-semibold tracking-tight sm:text-5xl">
          {done ? <>Bienvenue sur <span className="text-pink-gradient">{name}</span></> : <>Nous construisons <span className="text-pink-gradient">{name || "votre espace"}</span></>}
        </h1>
        <p className="mt-3 max-w-md text-center text-sm text-muted-foreground sm:text-base">{done ? `Votre site est en ligne à l'adresse /s/${slug}. Votre équipe peut commencer dès maintenant.` : "Quelques secondes : chaque élément est vérifié avant l'ouverture."}</p>

        {/* Horizontal morph track */}
        <div className="mt-10 w-full max-w-3xl overflow-hidden">
          <div className="flex transition-transform duration-700 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ transform: `translateX(calc(50% - ${(done ? STAGES.length - 1 : stage) * 260 + 120}px))` }}>
            {STAGES.map((s, i) => {
              const state = done || i < stage ? "done" : i === stage ? "active" : "todo";
              return (
                <div key={s.title} className={`mx-[10px] w-[240px] shrink-0 rounded-2xl border p-5 backdrop-blur transition-all duration-700 ${state === "active" ? "scale-105 border-pink/60 bg-card/80 shadow-deep" : state === "done" ? "border-border bg-card/50 opacity-80" : "scale-95 border-border/50 bg-card/20 opacity-40 blur-[1px]"}`}>
                  <div className="flex items-center justify-between">
                    <span className={`grid h-10 w-10 place-items-center rounded-xl ${state === "todo" ? "bg-muted" : "bg-pink/15 text-pink"}`}><s.icon className="h-5 w-5" /></span>
                    {state === "done" ? <Check className="h-5 w-5 text-pink svg-pop" /> : state === "active" ? <span className="h-5 w-5 rounded-full border-2 border-pink border-t-transparent svg-spin-fast" /> : null}
                  </div>
                  <p className="mt-4 font-semibold">{s.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{s.text}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-8 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-pink transition-all duration-700" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{pct} %</p>

        {done && (
          <div className="animate-rise mt-8 grid w-full max-w-md gap-3 sm:grid-cols-2">
            {paid && <button onClick={onPay} className="inline-flex items-center justify-center gap-2 rounded-full bg-pink px-5 py-3 font-semibold text-pink-foreground sm:col-span-2"><CreditCard className="h-4 w-4" />Activer mon abonnement</button>}
            <button onClick={onDashboard} className="rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground">Ouvrir mon dashboard</button>
            <button onClick={onSite} className="rounded-full border px-5 py-3 font-semibold">Voir mon site</button>
            {paid && <p className="text-center text-xs text-muted-foreground sm:col-span-2">Vos 14 jours d'essai sont actifs. Payez maintenant ou avant la fin de l'essai.</p>}
          </div>
        )}
      </main>
    </div>
  );
}
