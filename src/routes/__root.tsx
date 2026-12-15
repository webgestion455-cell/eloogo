import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { applyThemePolicy, THEME_SCRIPT, type ThemePolicy } from "@/lib/theme";
import { db } from "@/lib/db";
import { MaintenanceGate } from "@/components/MaintenanceGate";
import { CookieConsent } from "@/components/CookieConsent";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page introuvable</h2>
        <p className="mt-2 text-sm text-muted-foreground">Cette page n'existe pas ou a été déplacée.</p>
        <div className="mt-6">
          <Link to="/" className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Retour à l'accueil
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error("[ElooGo root route failure]", error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
    // The editor-only reporting hook is absent in production. Forward the
    // sanitized browser exception to a same-origin Pages Function.
    const detail = {
      type: "tanstack_root_error",
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.slice(0, 12000) : undefined,
      route: window.location.pathname,
      build: "79a4ff8636ebf70f88848d28cfe91c12a3931e19",
      at: new Date().toISOString(),
    };
    try {
      void fetch("/api/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(detail),
        keepalive: true,
        credentials: "same-origin",
      }).catch(() => undefined);
    } catch {
      // Diagnostics must never interfere with the error fallback.
    }
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">Cette page n'a pas pu se charger</h1>
        <p className="mt-2 text-sm text-muted-foreground">Une erreur est survenue. Réessayez ou revenez à l'accueil.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button onClick={() => { router.invalidate(); reset(); }} className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Réessayer
          </button>
          <a href="/" className="inline-flex items-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium">Accueil</a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#0a0a0a" },
      { title: "ElooGo — L'espace numérique de votre entreprise" },
      { name: "description", content: "Créez en quelques minutes le site, le dashboard et les outils métier de votre entreprise." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-512.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700;800&family=Geist+Mono:wght@400;500&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isPublicMarketingPage = ["/", "/secteurs", "/fonctionnalites", "/tarifs", "/contact", "/assistance", "/securite", "/privacy", "/terms", "/partenaires", "/carrieres", "/telecharger-mobile", "/trust", "/status", "/a-propos"].includes(pathname) || pathname.startsWith("/developers");

  useEffect(() => {
    let reports = 0;
    const safePath = (value: string) => {
      try { return new URL(value, window.location.origin).pathname.slice(0, 500); }
      catch { return value.slice(0, 500); }
    };
    const sendReport = (value: Record<string, unknown>) => {
      if (reports >= 8) return;
      reports += 1;
      const body = JSON.stringify({
        type: typeof value.type === "string" ? value.type.slice(0, 80) : "client_error",
        message: typeof value.message === "string" ? value.message.slice(0, 2_000) : "Unknown browser error",
        stack: typeof value.stack === "string" ? value.stack.slice(0, 8_000) : undefined,
        route: window.location.pathname.slice(0, 300),
        filename: typeof value.filename === "string" ? safePath(value.filename) : undefined,
        blockedUri: typeof value.blockedUri === "string" ? safePath(value.blockedUri) : undefined,
        directive: typeof value.directive === "string" ? value.directive.slice(0, 120) : undefined,
        line: typeof value.line === "number" ? value.line : undefined,
        column: typeof value.column === "number" ? value.column : undefined,
        at: new Date().toISOString(),
      });
      try {
        const beacon = new Blob([body], { type: "application/json" });
        if (navigator.sendBeacon?.("/api/client-errors", beacon)) return;
      } catch {
        // Fall back to fetch when sendBeacon is unavailable.
      }
      void fetch("/api/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
        credentials: "same-origin",
      }).catch(() => undefined);
    };
    const onRuntimeError = (event: ErrorEvent) => sendReport({
      type: "window_error",
      message: event.message || "Uncaught browser error",
      stack: event.error instanceof Error ? event.error.stack : undefined,
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
    });
    const onResourceError = (event: Event) => {
      const target = event.target as HTMLScriptElement | HTMLLinkElement | null;
      const resource = target && ("src" in target ? target.src : target.href);
      if (resource) sendReport({ type: "resource_error", message: "A page resource failed to load", filename: resource });
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      sendReport({
        type: "unhandled_rejection",
        message: reason instanceof Error ? reason.message : String(reason ?? "Unhandled promise rejection"),
        stack: reason instanceof Error ? reason.stack : undefined,
      });
    };
    const onPolicyViolation = (event: SecurityPolicyViolationEvent) => sendReport({
      type: "csp_violation",
      message: "The browser blocked a page resource under Content Security Policy",
      blockedUri: event.blockedURI,
      directive: event.effectiveDirective,
      filename: event.sourceFile,
      line: event.lineNumber,
      column: event.columnNumber,
    });
    window.addEventListener("error", onRuntimeError);
    window.addEventListener("error", onResourceError, true);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    window.addEventListener("securitypolicyviolation", onPolicyViolation);
    return () => {
      window.removeEventListener("error", onRuntimeError);
      window.removeEventListener("error", onResourceError, true);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
      window.removeEventListener("securitypolicyviolation", onPolicyViolation);
    };
  }, []);
  useEffect(() => {
    let active = true;
    const syncPolicy = async () => {
      try {
        const { data, error } = await db.rpc("get_platform_theme_mode");
        if (active && !error && (data === "light" || data === "dark" || data === "both")) {
          applyThemePolicy(data as ThemePolicy);
        }
      } catch (error) {
        console.warn("ElooGo global theme policy could not be refreshed", error);
      }
    };
    void syncPolicy();
    const interval = window.setInterval(() => void syncPolicy(), 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => {
    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      void navigator.serviceWorker.register("/eloogo-sw.js").catch((error) => {
        console.warn("ElooGo service worker registration failed", error);
      });
    }
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <MaintenanceGate><Outlet /></MaintenanceGate>
      {!isPublicMarketingPage && !pathname.startsWith("/app/") && pathname !== "/intelligence" && !pathname.startsWith("/investrade") && <Link to="/intelligence" aria-label="Ouvrir ElooGo Intelligence" className="fixed bottom-20 right-4 z-[60] inline-flex items-center gap-2 rounded-full border border-border bg-background/95 px-4 py-3 text-sm font-semibold text-foreground shadow-lg backdrop-blur transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span aria-hidden="true">✦</span>
        <span>IA ElooGo</span>
      </Link>}
      <Toaster richColors position="top-center" />
      <CookieConsent />
    </QueryClientProvider>
  );
}
