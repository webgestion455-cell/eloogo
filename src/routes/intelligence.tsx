import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";

type AssistantContext = "general" | "marketplace" | "dashboard" | "live_chat";
type Product = {
  id: string;
  title: string;
  price_minor: number;
  currency?: string;
  store?: string | null;
  product_url: string;
  store_url?: string | null;
  variant?: string | null;
};
type AssistantResult = {
  assistant?: string;
  answer?: string;
  error?: string;
  generation_provider?: string;
  model?: string | null;
  products?: Product[];
  total_events_available?: number;
  events_truncated?: boolean;
  period_days?: number;
};

export const Route = createFileRoute("/intelligence")({
  component: IntelligencePage,
});

function IntelligencePage() {
  const [context, setContext] = useState<AssistantContext>("marketplace");
  const [tenantId, setTenantId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AssistantResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || busy) return;
    setBusy(true);
    setError("");
    setAnswer(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (context !== "marketplace" && !accessToken) {
        throw new Error("Connectez-vous à votre compte ElooGo pour utiliser cet espace.");
      }
      if ((context === "dashboard" || context === "live_chat") && !tenantId.trim()) {
        throw new Error("Sélectionnez l'identifiant de votre espace entreprise.");
      }
      const response = await fetch("/api/internal/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          context,
          message: question.trim(),
          ...(tenantId.trim() ? { tenantId: tenantId.trim() } : {}),
        }),
        credentials: "same-origin",
      });
      const payload = await response.json() as AssistantResult;
      if (!response.ok) {
        const messages: Record<string, string> = {
          unauthorized: "Votre session a expiré. Reconnectez-vous à ElooGo.",
          forbidden: "Votre compte ne possède pas les permissions nécessaires pour consulter ces données.",
          intelligence_engine_unavailable: "Le moteur d'analyse ElooGo est temporairement indisponible.",
          audit_data_unavailable: "Les journaux de cet espace ne sont pas disponibles actuellement.",
          daily_quota_reached: "La limite gratuite quotidienne est atteinte. Réessayez demain.",
        };
        throw new Error(messages[payload.error ?? ""] ?? "L'assistant n'a pas pu traiter cette demande.");
      }
      setAnswer(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  }

  const formatPrice = (minor: number, currency?: string) => {
    const amount = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(minor);
    return `${amount} ${currency === "XOF" || !currency ? "FCFA" : currency}`;
  };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-16">
        <header className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            ElooGo Intelligence
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Votre assistant intelligent</h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Posez vos questions en langage naturel. L'assistant combine le modèle génératif, le catalogue ElooGo et les données autorisées de votre espace.
          </p>
        </header>

        <section className="grid gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
          <form onSubmit={submit} className="grid gap-4">
            <div className="grid gap-2 sm:max-w-sm">
              <label htmlFor="assistant-context" className="text-sm font-medium">Espace de travail</label>
              <select id="assistant-context" value={context} onChange={(event) => setContext(event.target.value as AssistantContext)} className="h-11 rounded-lg border border-input bg-background px-3 text-sm">
                <option value="marketplace">Marketplace — recherche de produits</option>
                <option value="general">Assistant général</option>
                <option value="dashboard">Analyse et audit d'entreprise</option>
                <option value="live_chat">Assistance ElooGo Live</option>
              </select>
            </div>

            {(context === "dashboard" || context === "live_chat") && (
              <div className="grid gap-2 sm:max-w-sm">
                <label htmlFor="assistant-tenant" className="text-sm font-medium">Identifiant de l'espace entreprise</label>
                <input id="assistant-tenant" value={tenantId} onChange={(event) => setTenantId(event.target.value)} placeholder="UUID de votre espace" className="h-11 rounded-lg border border-input bg-background px-3 text-sm" />
                {context === "dashboard" && <p className="text-xs text-muted-foreground">L'accès aux journaux exige la permission audit.view.</p>}
              </div>
            )}

            <div className="grid gap-2">
              <label htmlFor="assistant-question" className="text-sm font-medium">Votre question</label>
              <textarea
                id="assistant-question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder={context === "marketplace" ? "Ex. : Trouve-moi un téléviseur à moins de 30 000 FCFA…" : "Écrivez votre demande en français…"}
                rows={4}
                maxLength={2000}
                className="min-h-28 resize-y rounded-xl border border-input bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">Les réponses basées sur les données ElooGo respectent les droits de votre compte.</p>
              <button type="submit" disabled={busy || !question.trim()} className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? "Analyse en cours…" : "Interroger ElooGo Intelligence"}
              </button>
            </div>
          </form>
        </section>

        {error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</div>}

        {answer && (
          <section aria-live="polite" className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Réponse de ElooGo Intelligence</h2>
              <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                {answer.generation_provider === "groq" ? "Groq · GPT-OSS 120B" : "Mode de secours"}
              </span>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-7">{answer.answer}</p>
            {typeof answer.total_events_available === "number" && (
              <p className="text-xs text-muted-foreground">
                {answer.total_events_available} événement(s) consultable(s){answer.period_days ? ` sur ${answer.period_days} jours` : ""}.
                {answer.events_truncated ? " L'analyse est limitée à un échantillon de sécurité." : ""}
              </p>
            )}
            {!!answer.products?.length && (
              <div className="grid gap-3 sm:grid-cols-2">
                {answer.products.map((product) => (
                  <article key={product.id} className="rounded-xl border border-border p-4">
                    <h3 className="font-medium">{product.title}</h3>
                    <p className="mt-1 text-sm font-semibold">{formatPrice(product.price_minor, product.currency)}</p>
                    {product.store && <p className="mt-1 text-xs text-muted-foreground">Boutique : {product.store}</p>}
                    <a href={product.product_url} className="mt-3 inline-flex text-sm font-medium text-primary underline underline-offset-4">Voir le produit</a>
                    {product.store_url && <a href={product.store_url} className="ml-4 inline-flex text-sm text-muted-foreground underline underline-offset-4">Boutique</a>}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
