import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";

const search = z.object({ mode: z.enum(["signin", "signup", "forgot"]).optional(), next: z.string().optional() });

export const Route = createFileRoute("/auth")({
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Connexion — Vitrelo" },
      { name: "description", content: "Connectez-vous ou créez votre espace Vitrelo." },
      { property: "og:title", content: "Connexion — Vitrelo" },
      { property: "og:description", content: "Connectez-vous ou créez votre espace Vitrelo." },
    ],
  }),
  component: AuthPage,
});

function safeNext(n?: string) {
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/app";
}

function AuthPage() {
  const { mode: m, next } = Route.useSearch();
  const [mode, setMode] = useState(m ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) navigate({ to: safeNext(next) as "/app" });
    });
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === "SIGNED_IN" && s) navigate({ to: safeNext(next) as "/app" });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        if (password.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
        const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + "/app", data: { full_name: name } } });
        if (error) throw error;
        setSent("Si cette adresse est valide, un email de confirmation vient d'être envoyé. Cliquez sur le lien pour activer votre compte.");
      } else if (mode === "forgot") {
        await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        setSent("Si un compte existe pour cette adresse, vous recevrez un lien de réinitialisation.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error("Identifiants incorrects ou compte non confirmé.");
      }
    } catch (err) {
      toast.error(err instanceof Error && !err.message.includes("rate") ? err.message : "Trop de tentatives. Patientez un instant.");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + "/auth" });
    if (r.error) toast.error("Connexion Google impossible pour le moment.");
  }

  const title = mode === "signup" ? "Créer votre compte" : mode === "forgot" ? "Mot de passe oublié" : "Bon retour";

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between">
        <Logo inverted />
        <div>
          <p className="font-display text-4xl leading-tight">« Mon restaurant a eu son site, ses commandes et ses livreurs suivis le jour même. »</p>
          <p className="mt-4 text-primary-foreground/70">Vitrelo — l'infrastructure numérique des entreprises.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="md:hidden"><Logo /></div>
          <h1 className="mt-8 text-3xl font-semibold text-foreground">{title}</h1>
          {sent ? (
            <div className="mt-6 rounded-xl border bg-card p-5 text-sm text-foreground">{sent}
              <Button variant="link" className="mt-2 px-0" onClick={() => { setSent(null); setMode("signin"); }}>Retour à la connexion</Button>
            </div>
          ) : (
            <>
              {mode !== "forgot" && (
                <>
                  <Button type="button" variant="outline" className="mt-6 w-full" onClick={google}>Continuer avec Google</Button>
                  <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>
                </>
              )}
              <form onSubmit={submit} className="space-y-4">
                {mode === "signup" && (
                  <div className="space-y-1.5"><Label htmlFor="name">Nom complet</Label><Input id="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></div>
                )}
                <div className="space-y-1.5"><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
                {mode !== "forgot" && (
                  <div className="space-y-1.5"><Label htmlFor="pw">Mot de passe</Label><Input id="pw" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "signup" ? 8 : 1} /></div>
                )}
                <Button type="submit" className="w-full" disabled={busy}>{busy ? "Patientez…" : mode === "signup" ? "Créer mon compte" : mode === "forgot" ? "Envoyer le lien" : "Se connecter"}</Button>
              </form>
              <div className="mt-6 flex flex-col gap-1 text-sm">
                {mode === "signin" && <button className="text-left text-muted-foreground hover:text-foreground" onClick={() => setMode("forgot")}>Mot de passe oublié ?</button>}
                {mode !== "signup" ? (
                  <button className="text-left font-medium text-primary" onClick={() => setMode("signup")}>Pas encore de compte ? Créer un espace</button>
                ) : (
                  <button className="text-left font-medium text-primary" onClick={() => setMode("signin")}>Déjà un compte ? Se connecter</button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
