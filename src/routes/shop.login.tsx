import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useShop } from "@/modules/shop/shop-context";

export const Route = createFileRoute("/shop/login")({
  validateSearch: (s: Record<string, unknown>): { next?: "admin" | "seller" } =>
    s["next"] === "admin" || s["next"] === "seller" ? { next: s["next"] } : {},
  component: LoginPage,
});

function LoginPage() {
  const { lang } = useShop();
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fr = lang === "fr";
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (signInError) {
      setError(fr ? "E-mail ou mot de passe incorrect." : "Incorrect email or password.");
      return;
    }
    void navigate({
      to:
        next === "admin"
          ? "/shop/admin/disputes"
          : next === "seller"
            ? "/shop/seller/delivery"
            : "/shop",
    });
  };
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="eg-display mb-6 text-3xl font-bold">{fr ? "Connexion" : "Sign in"}</h1>
      <form onSubmit={(e) => void submit(e)} className="eg-card space-y-4 p-6">
        <div>
          <label className="eg-label" htmlFor="li-email">
            E-mail
          </label>
          <input
            id="li-email"
            className="eg-input"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="eg-label" htmlFor="li-pass">
            {fr ? "Mot de passe" : "Password"}
          </label>
          <input
            id="li-pass"
            className="eg-input"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error ? (
          <p role="alert" className="font-semibold" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={busy} className="eg-ink-btn min-h-14 w-full rounded-full">
          {fr ? "Se connecter" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
