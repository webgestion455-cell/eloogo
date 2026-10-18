import { useEffect, useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";

export type ThemeMode = "light" | "dark" | "system";
export type ThemePolicy = "light" | "dark" | "both";
const KEY = "vitrelo-theme";
const POLICY_KEY = "eloogo-theme-policy";

function validMode(value: string | null): ThemeMode {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

/** Inline script runs before paint; cached platform policy avoids a theme flash on repeat visits. */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem('${POLICY_KEY}')||'both';var m=p==='light'||p==='dark'?p:(localStorage.getItem('${KEY}')||'system');var d=m==='dark'||(m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`;

function apply(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** Apply the Super Admin's platform-wide theme policy on every app surface. */
export function applyThemePolicy(policy: ThemePolicy) {
  localStorage.setItem(POLICY_KEY, policy);
  if (policy === "light" || policy === "dark") {
    localStorage.setItem(KEY, policy);
    apply(policy);
  } else {
    apply(validMode(localStorage.getItem(KEY)));
  }
  window.dispatchEvent(new Event("eloogo-theme-policy-change"));
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [policy, setPolicy] = useState<ThemePolicy>("both");
  const [mode, setMode] = useState<ThemeMode>("system");

  useEffect(() => {
    const refresh = () => {
      const storedPolicy = localStorage.getItem(POLICY_KEY);
      const nextPolicy: ThemePolicy = storedPolicy === "light" || storedPolicy === "dark" ? storedPolicy : "both";
      setPolicy(nextPolicy);
      setMode(nextPolicy === "light" || nextPolicy === "dark" ? nextPolicy : validMode(localStorage.getItem(KEY)));
    };
    refresh();
    window.addEventListener("eloogo-theme-policy-change", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("eloogo-theme-policy-change", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  useEffect(() => {
    if (mode !== "system" || policy !== "both") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode, policy]);

  const set = (next: ThemeMode) => {
    if (policy !== "both") return;
    setMode(next);
    localStorage.setItem(KEY, next);
    apply(next);
  };

  if (policy !== "both") return null;
  const opts: [ThemeMode, typeof Sun, string][] = [["light", Sun, "Clair"], ["dark", Moon, "Sombre"], ["system", Monitor, "Système"]];
  return (
    <div role="radiogroup" aria-label="Thème" className={`inline-flex items-center gap-0.5 rounded-full border bg-background/60 p-0.5 ${className}`}>
      {opts.map(([m, Icon, label]) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} aria-label={label} title={label} onClick={() => set(m)}
          className={`grid h-7 w-7 place-items-center rounded-full transition ${mode === m ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}
