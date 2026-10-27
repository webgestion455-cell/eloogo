import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: {
        sitekey: string; action: string; callback: (token: string) => void;
        "expired-callback"?: () => void; "error-callback"?: () => void; theme?: "auto" | "light" | "dark";
      }) => string;
      remove: (widgetId: string) => void;
    };
  }
}

type Props = { action: string; resetKey: number; onToken: (token: string) => void };

export function TurnstileWidget({ action, resetKey, onToken }: Props) {
  const container = useRef<HTMLDivElement>(null);
  // The site key is public by design. Keep a production fallback so a missing build-time\n  // VITE_ variable never disables login, signup, Google OAuth, or public-site forms.\n  const sitekey = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.["VITE_TURNSTILE_SITEKEY"] || "0x4AAAAAAFol_keDuHXUuJG2";

  useEffect(() => {
    onToken("");
    if (!sitekey || !container.current) return;
    let disposed = false;
    let widgetId: string | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const render = () => {
      if (disposed || !container.current) return;
      if (!window.turnstile) {
        retryTimer = setTimeout(render, 150);
        return;
      }
      widgetId = window.turnstile.render(container.current, {
        sitekey, action, theme: "auto",
        callback: (token) => { if (!disposed) onToken(token); },
        "expired-callback": () => { if (!disposed) onToken(""); },
        "error-callback": () => { if (!disposed) onToken(""); },
      });
    };
    let script = document.getElementById("eloogo-turnstile-script") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "eloogo-turnstile-script";
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = render;
      document.head.appendChild(script);
    } else {
      render();
    }
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [sitekey, action, resetKey, onToken]);

  if (!sitekey) return <p role="status" className="text-xs text-destructive">La protection de sécurité n’est pas configurée sur cet environnement.</p>;
  return <div className="flex min-h-[66px] justify-center" ref={container} aria-label="Vérification de sécurité Cloudflare" />;
}
