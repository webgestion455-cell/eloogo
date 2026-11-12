import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Fingerprint, ShieldCheck, LockKeyhole, ArrowRight } from "lucide-react";
import { Logo } from "@/components/Logo";
import { AuthOrb } from "@/components/motion/Anim";
import { ThemeToggle } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";

export const Route = createFileRoute("/superadmin-login")({
  head: () => ({ meta: [{ title: "Accès Super Admin — ElooGo" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: SuperAdminLogin,
});

function SuperAdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function confirmSuperAdmin(userId: string) {
    const { data, error } = await db.from("user_roles").select("id").eq("user_id", userId).eq("role", "admin").limit(1).maybeSingle();
    if (error) throw error;
    if (!data) {
      await supabase.auth.signOut();
      throw new Error("Ce compte ne dispose pas des autorisations Super Admin ElooGo.");
    }
    await navigate({ to: "/admin" });
  }

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(async ({ data, error }) => {
      if (!active || error || !data.user) return;
      try { await confirmSuperAdmin(data.user.id); }
      catch (err) { if (active) setMessage(err instanceof Error ? err.message : "Accès Super Admin refusé."); }
    });
    return () => { active = false; };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) throw new Error("Adresse e-mail ou mot de passe incorrect.");
      await confirmSuperAdmin(data.user.id);
    } catch (err) {
      const text = err instanceof Error ? err.message : "Connexion impossible. Réessayez.";
      setMessage(text);
      toast.error(text);
    } finally { setBusy(false); }
  }

  async function passkey() {
    if (busy) return;
    if (!window.isSecureContext || !("PublicKeyCredential" in window)) {
      toast.error("La connexion par clé d’accès nécessite un navigateur compatible et une connexion HTTPS.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("La session Super Admin n’a pas pu être confirmée.");
      await confirmSuperAdmin(data.user.id);
    } catch (err) {
      const text = err instanceof Error && /passkey_disabled/i.test(err.message)
        ? "Les clés d’accès ne sont pas activées dans Supabase Authentication."
        : err instanceof Error && /autorisation/i.test(err.message)
          ? err.message
          : "Connexion par clé d’accès annulée ou indisponible.";
      setMessage(text);
      toast.error(text);
    } finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-[100svh] md:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground">
        <div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-60" />
        <div className="relative"><Logo inverted /></div>
        <div className="relative">
          <p className="text-4xl font-semibold leading-tight tracking-tight">L'administration<br /><span className="text-pink-gradient">de votre plateforme.</span></p>
          <ul className="mt-8 space-y-3 text-sm opacity-80">
            <li className="flex items-center gap-3"><ShieldCheck className="h-4 w-4" />Accès réservé à l'équipe centrale ElooGo</li>
            <li className="flex items-center gap-3"><Fingerprint className="h-4 w-4" />Clés d'accès et authentification renforcée</li>
            <li className="flex items-center gap-3"><LockKeyhole className="h-4 w-4" />Contrôle des autorisations avant chaque accès</li>
          </ul>
        </div>
        <p className="relative text-xs opacity-60">© ElooGo</p>
      </div>
      <div className="flex min-h-[100svh] items-center justify-center px-5 py-8 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="flex items-center justify-between"><span className="md:hidden"><Logo /></span><ThemeToggle className="ml-auto" /></div>
          <div className="mt-6 flex justify-center text-foreground"><AuthOrb className="h-24 w-24" /></div>
          <p className="mt-4 text-center text-xs font-semibold uppercase tracking-[.16em] text-primary">Administration de la plateforme</p>
          <h1 className="mt-2 text-center text-3xl font-semibold tracking-tight text-foreground">Espace Super Admin</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">Connexion réservée à l’équipe d’administration centrale ElooGo.</p>
          <form onSubmit={submit} className="mt-7 space-y-4">
            <div className="space-y-1.5"><Label htmlFor="superadmin-email">Adresse e-mail</Label><Input id="superadmin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@eloogo.app" required className="h-11" /></div>
            <div className="space-y-1.5"><Label htmlFor="superadmin-password">Mot de passe</Label><Input id="superadmin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-11" /></div>
            <Button type="submit" className="h-11 w-full font-semibold" disabled={busy}>
              {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" /> Vérification…</> : <>Accéder au Super Admin <ArrowRight className="h-4 w-4" /></>}
            </Button>
          </form>
          <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-muted-foreground"><span className="h-px flex-1 bg-border" />Accès sécurisé<span className="h-px flex-1 bg-border" /></div>
          <Button type="button" variant="outline" className="h-11 w-full" onClick={() => void passkey()} disabled={busy}>
            <Fingerprint className="h-5 w-5" /> {busy ? "Vérification…" : "Se connecter avec une clé d’accès"}
          </Button>
          {message && <p role="alert" className="mt-4 text-sm text-destructive" aria-live="polite">{message}</p>}
          <p className="mt-5 text-center text-xs leading-5 text-muted-foreground">Les autorisations Super Admin et la vérification renforcée restent obligatoires pour accéder au tableau de bord.</p>
          <div className="mt-6 border-t pt-4 text-center"><Link to="/auth" className="text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline">Retour à la connexion des entreprises</Link></div>
        </div>
      </div>
    </div>
  );
}
