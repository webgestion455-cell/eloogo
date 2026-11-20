import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LoaderCircle, ShieldCheck, LockKeyhole, Mail, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/platform-staff-login")({
  head: () => ({
    meta: [
      { title: "Connexion agents — ElooGo" },
      { name: "description", content: "Connexion sécurisée réservée aux agents autorisés de la plateforme ElooGo." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: PlatformStaffLoginPage,
});

type StaffProfile = { active?: boolean; department?: string; departments?: string[] };

function PlatformStaffLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  async function resolveStaffAccess() {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) return false;
    const { data, error } = await db.rpc("my_platform_staff_profile");
    if (error || !(data as StaffProfile | null)?.active) {
      await supabase.auth.signOut({ scope: "local" });
      return false;
    }
    window.location.replace("/staff");
    return true;
  }

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        await resolveStaffAccess();
      } finally {
        if (alive) setChecking(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw new Error("Adresse e-mail ou mot de passe incorrect.");
      const { data, error: profileError } = await db.rpc("my_platform_staff_profile");
      if (profileError || !(data as StaffProfile | null)?.active) {
        await supabase.auth.signOut({ scope: "local" });
        throw new Error("Aucun accès agent actif n’est associé à ce compte. Utilisez l’invitation officielle ElooGo.");
      }
      window.location.replace("/staff");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Connexion impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  if (checking) {
    return <main className="grid min-h-[100dvh] place-items-center bg-slate-950">
      <LoaderCircle className="h-8 w-8 animate-spin text-pink-400" aria-label="Vérification de la session" />
    </main>;
  }

  return <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-slate-950 px-4 py-10 sm:py-14">
    <div aria-hidden="true" className="pointer-events-none absolute -left-28 -top-28 h-80 w-80 rounded-full bg-fuchsia-500/20 blur-3xl" />
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-violet-500/20 blur-3xl" />
    <section className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/10 bg-white shadow-[0_30px_100px_-35px_rgba(0,0,0,.65)]">
      <header className="bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 px-6 py-7 text-white sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[26px] font-extrabold tracking-[-1.3px]">Eloo<span className="text-pink-400">Go</span></div>
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[1.4px] text-slate-200">Espace agents</span>
        </div>
        <div className="mt-8 grid h-12 w-12 place-items-center rounded-2xl border border-pink-300/20 bg-pink-400/10 text-pink-300">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight sm:text-[28px]">Connexion professionnelle</h1>
        <p className="mt-2 text-sm leading-6 text-slate-300">Accès réservé aux collaborateurs ElooGo disposant d’une invitation validée et d’un compte actif.</p>
      </header>

      <div className="px-6 py-7 sm:px-8 sm:py-8">
        <form onSubmit={submit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="agent-email">Adresse e-mail professionnelle</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
              <Input id="agent-email" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} placeholder="vous@exemple.com" className="h-12 rounded-xl pl-10" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="agent-password">Mot de passe</Label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
              <Input id="agent-password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Votre mot de passe" className="h-12 rounded-xl pl-10 pr-20" />
              <button type="button" onClick={() => setShowPassword(value => !value)} className="absolute right-3 top-3 h-6 px-1 text-xs font-medium text-muted-foreground hover:text-foreground" aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
                {showPassword ? "Masquer" : "Afficher"}
              </button>
            </div>
          </div>
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-xl bg-pink-600 font-semibold text-white hover:bg-pink-700">
            {busy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />Vérification…</> : "Accéder à mon espace"}
          </Button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-3 border-t pt-5 text-sm">
          <Link to="/auth" search={{ mode: "forgot" }} className="font-medium text-primary underline-offset-4 hover:underline">Mot de passe oublié ?</Link>
          <Link to="/platform-staff-invite/$token" params={{ token: "" }} className="hidden">Invitation</Link>
          <Link to="/auth" className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Connexion des entreprises et de leurs équipes
          </Link>
        </div>
        <p className="mt-6 flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          Chaque connexion est contrôlée côté serveur. Un compte entreprise ou un compte sans affectation agent active ne peut pas accéder à cet espace.
        </p>
      </div>
    </section>
  </main>;
}
