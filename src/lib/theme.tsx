import { useEffect, useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";

export type ThemeMode = "light" | "dark" | "system";
const KEY = "vitrelo-theme";

/** Inline script run before paint to avoid a light/dark flash. */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('${KEY}')||'system';var d=m==='dark'||(m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`;

function apply(m: ThemeMode) {
  const d = m === "dark" || (m === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", d);
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [mode, setMode] = useState<ThemeMode>("system");
  useEffect(() => { setMode((localStorage.getItem(KEY) as ThemeMode) || "system"); }, []);
  useEffect(() => {
    if (mode !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode]);
  const set = (m: ThemeMode) => { setMode(m); localStorage.setItem(KEY, m); apply(m); };
  const opts: [ThemeMode, typeof Sun, string][] = [["light", Sun, "Clair"], ["dark", Moon, "Sombre"], ["system", Monitor, "Système"]];
  return (
    <div role="radiogroup" aria-label="Thème" className={`inline-flex items-center gap-0.5 rounded-full border bg-background/60 p-0.5 ${className}`}>
      {opts.map(([m, I, l]) => (
        <button key={m} role="radio" aria-checked={mode === m} aria-label={l} title={l} onClick={() => set(m)}
          className={`grid h-7 w-7 place-items-center rounded-full transition ${mode === m ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
          <I className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}
