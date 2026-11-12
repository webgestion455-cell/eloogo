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
    <main className="relative isolate flex min-h-[100svh] items-center justify-center overflow-hidden bg-background px-4 py-8 sm:px-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-28 -top-32 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute -bottom-36 -right-24 h-80 w-80 rounded-full bg-pink/10 blur-3xl" />
      </div>
      <section className="w-full max-w-[440px] animate-in fade-in slide-in-from-bottom-3 duration-500">
        <div className="mb-6 flex items-center justify-between"><Logo /><ThemeToggle /></div>
        <div className="overflow-hidden rounded-[1.75rem] border border-border/70 bg-card/95 shadow-[0_24px_80px_-32px_hsl(var(--foreground)/.22)] backdrop-blur-xl">
          <div className="h-1 bg-gradient-to-r from-primary via-pink to-primary/50" />
          <div className="p-6 sm:p-9">
            <div className="flex justify-center"><AuthOrb className="h-20 w-20" /></div>
            <div className="mt-3 text-center">
              <p className="text-[11px] font-bold uppercase tracking-[.18em] text-primary">Administration de la plateforme</p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Espace Super Admin</h1>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Connexion réservée à l’équipe d’administration centrale ElooGo.</p>
            </div>
            <form onSubmit={submit} className="mt-7 space-y-4">
              <div className="space-y-1.5"><Label htmlFor="superadmin-email">Adresse e-mail</Label><Input id="superadmin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@eloogo.app" required className="h-11 rounded-xl" /></div>
              <div className="space-y-1.5"><Label htmlFor="superadmin-password">Mot de passe</Label><Input id="superadmin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-11 rounded-xl" /></div>
              <Button type="submit" className="h-12 w-full rounded-xl font-semibold shadow-md shadow-primary/15" disabled={busy}>
                {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" /> Vérification…</> : <>Accéder au Super Admin <ArrowRight className="h-4 w-4" /></>}
              </Button>
            </form>
            <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-muted-foreground"><span className="h-px flex-1 bg-border" />Accès sécurisé<span className="h-px flex-1 bg-border" /></div>
            <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={() => void passkey()} disabled={busy}>
              <Fingerprint className="h-5 w-5" /> {busy ? "Vérification…" : "Se connecter avec une clé d’accès"}
            </Button>
            {message && <p role="alert" className="mt-4 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm leading-5 text-destructive">{message}</p>}
            <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-muted/50 p-3 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p>Les comptes Super Admin sont contrôlés avant l’ouverture du tableau de bord et restent soumis à la vérification renforcée de sécurité.</p></div>
          </div>
        </div>
        <div className="mt-5 text-center"><Link to="/auth" className="text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline">Retour à la connexion des entreprises</Link></div>
        <p className="mt-4 text-center text-[11px] text-muted-foreground">ElooGo · Administration sécurisée</p>
      </section>
    </main>
  );
}
