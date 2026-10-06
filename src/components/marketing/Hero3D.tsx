import { useEffect, useRef } from "react";
import { BarChart3, Bike, Globe, ShieldCheck, Users } from "lucide-react";

/** CSS 3D dashboard mockup that tilts with the pointer. No WebGL needed. */
export function Hero3D() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const on = (e: PointerEvent) => {
      const x = e.clientX / window.innerWidth - 0.5;
      const y = e.clientY / window.innerHeight - 0.5;
      el.style.transform = `rotateX(${18 - y * 10}deg) rotateY(${x * 14}deg) rotateZ(${-4 + x * 2}deg)`;
    };
    window.addEventListener("pointermove", on);
    return () => window.removeEventListener("pointermove", on);
  }, []);

  const bars = [40, 62, 48, 75, 58, 88, 70, 95, 80, 100, 86, 92];
  return (
    <div className="relative mx-auto mt-16 max-w-5xl [perspective:1800px]">
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed animate-orbit" />
      <div ref={ref} className="relative transition-transform duration-300 ease-out [transform-style:preserve-3d]" style={{ transform: "rotateX(18deg) rotateY(0deg) rotateZ(-4deg)" }}>
        <div className="overflow-hidden rounded-2xl border bg-card shadow-deep">
          <div className="flex items-center gap-1.5 border-b px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" /><span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" /><span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
            <span className="ml-3 rounded-md bg-muted px-3 py-1 font-mono text-[11px] text-muted-foreground">vitrelo.app/app/votre-entreprise</span>
          </div>
          <div className="grid grid-cols-[150px_1fr] text-left">
            <aside className="hidden space-y-2 border-r bg-muted/40 p-4 sm:block">
              {["Tableau de bord", "Commandes", "Clients", "Site public", "Équipe", "Analytics"].map((s, i) => (
                <div key={s} className={`rounded-md px-2 py-1.5 text-[11px] ${i === 0 ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{s}</div>
              ))}
            </aside>
            <div className="col-span-2 p-5 sm:col-span-1">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {[["Chiffre d'affaires", "2,4 M"], ["Visiteurs", "18 204"], ["Clients", "1 286"], ["Conversion", "4,8 %"]].map(([k, v]) => (
                  <div key={k} className="rounded-xl border p-3"><p className="text-[10px] text-muted-foreground">{k}</p><p className="mt-1 text-lg font-semibold">{v}</p></div>
                ))}
              </div>
              <div className="mt-4 flex h-36 items-end gap-2 rounded-xl border p-4">
                {bars.map((h, i) => <div key={i} className="flex-1 rounded-t bg-primary/85" style={{ height: `${h}%`, opacity: 0.35 + i / 18 }} />)}
              </div>
            </div>
          </div>
        </div>
        <Floating className="-left-6 top-10 md:-left-14" z={90} icon={Bike} title="Livreur à 4 min" sub="Suivi en temps réel" />
        <Floating className="-right-4 top-24 md:-right-12" z={120} icon={Users} title="+12 clients" sub="Aujourd'hui" delay="1.5s" />
        <Floating className="bottom-8 left-1/3" z={150} icon={Globe} title="Site publié" sub="votre-nom.vitrelo.app" delay="3s" />
        <Floating className="-right-2 bottom-24 hidden md:flex" z={70} icon={ShieldCheck} title="Données isolées" sub="Par entreprise" delay="2s" />
        <Floating className="-left-4 bottom-20 hidden md:flex" z={60} icon={BarChart3} title="Rapport hebdo" sub="+18 % vs. S-1" delay="4s" />
      </div>
    </div>
  );
}

function Floating({ className, z, icon: Icon, title, sub, delay = "0s" }: { className: string; z: number; icon: typeof Bike; title: string; sub: string; delay?: string }) {
  return (
    <div className={`absolute flex ${className}`} style={{ transform: `translateZ(${z}px)` }}>
      <div className="animate-float flex items-center gap-3 rounded-xl border bg-card/95 px-3 py-2.5 shadow-deep backdrop-blur" style={{ animationDelay: delay }}>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground"><Icon className="h-4 w-4" /></span>
        <div className="text-left"><p className="text-xs font-semibold">{title}</p><p className="text-[10px] text-muted-foreground">{sub}</p></div>
      </div>
    </div>
  );
}
