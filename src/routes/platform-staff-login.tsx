import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ShieldCheck, LockKeyhole, ArrowRight, Fingerprint, Mail } from "lucide-react";
import { Logo } from "@/components/Logo";
import { AuthOrb } from "@/components/motion/Anim";
import { ThemeToggle } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";

export const Route = createFileRoute("/platform-staff-login")({
  head: () => ({ meta: [{ title: "Connexion Agents — ElooGo" }, { name: "description", content: "Accès sécurisé réservé aux agents ElooGo." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: PlatformStaffLogin,
});

type StaffProfile = { active?: boolean };

function PlatformStaffLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  async function confirmStaff(userId?: string) {
    if (userId) {
      const { data: user, error: userError } = await supabase.auth.getUser();
      if (userError || !user?.user || user.user.id !== userId) throw new Error("Session invalide. Reconnectez-vous.");
    }
    const { data, error } = await db.rpc("my_platform_staff_profile");
    if (error) throw new Error("Impossible de vérifier votre affectation. Réessayez.");
    const profile = data as StaffProfile | null;
    if (!profile?.active) {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("Ce compte ne possède pas d’accès agent ElooGo actif.");
    }
    await navigate({ to: "/staff" });
  }

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return;
        await confirmStaff(data.user.id);
      } catch (error) {
        if (mounted) setMessage(error instanceof Error ? error.message : "Vérification impossible.");
      } finally {
        if (mounted) setChecking(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error || !data.user) throw new Error("Adresse e-mail ou mot de passe incorrect.");
      await confirmStaff(data.user.id);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Connexion impossible. Réessayez.";
      setMessage(text);
      toast.error(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-[100svh] md:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground">
        <div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-60" />
        <div className="relative"><Logo inverted /></div>
        <div className="relative max-w-xl">
          <p className="text-4xl font-semibold leading-tight tracking-tight">Ensemble, faisons<br /><span className="text-pink-gradient">grandir ElooGo.</span></p>
          <p className="mt-5 max-w-md text-sm leading-7 opacity-80">Votre espace de travail professionnel, avec les outils et les responsabilités correspondant à votre mission.</p>
          <ul className="mt-8 space-y-4 text-sm opacity-90">
            <li className="flex items-center gap-3"><ShieldCheck className="h-4 w-4 shrink-0" />Accès réservé aux collaborateurs autorisés</li>
            <li className="flex items-center gap-3"><Fingerprint className="h-4 w-4 shrink-0" />Vérification de votre affectation à chaque connexion</li>
            <li className="flex items-center gap-3"><LockKeyhole className="h-4 w-4 shrink-0" />Droits limités à vos départements et permissions</li>
          </ul>
        </div>
        <p className="relative text-xs opacity-60">© ElooGo</p>
      </section>

      <main className="flex min-h-[100svh] items-center justify-center px-5 py-8 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="flex items-center justify-between"><span className="md:hidden"><Logo /></span><ThemeToggle className="ml-auto" /></div>
          <div className="mt-5 flex justify-center text-foreground"><AuthOrb className="h-20 w-20 sm:h-24 sm:w-24" /></div>
          <p className="mt-4 text-center text-xs font-semibold uppercase tracking-[.16em] text-primary">Portail professionnel ElooGo</p>
          <h1 className="mt-2 text-center text-3xl font-semibold tracking-tight text-foreground">Espace Agents</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">Connectez-vous avec les identifiants de votre invitation.</p>
          <form onSubmit={submit} className="mt-7 space-y-4">
            <div className="space-y-1.5"><Label htmlFor="agent-email">Adresse e-mail</Label><div className="relative"><Mail className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground"/><Input id="agent-email" type="email" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)} placeholder="agent@eloogo.app" required className="h-11 pl-10"/></div></div>
            <div className="space-y-1.5"><Label htmlFor="agent-password">Mot de passe</Label><div className="relative"><Input id="agent-password" type={showPassword?"text":"password"} autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} placeholder="Votre mot de passe" required className="h-11 pr-20"/><button type="button" onClick={()=>setShowPassword(value=>!value)} className="absolute right-3 top-2.5 text-xs font-medium text-muted-foreground hover:text-foreground">{showPassword?"Masquer":"Afficher"}</button></div></div>
            <Button type="submit" className="h-11 w-full font-semibold" disabled={busy || checking}>{busy ? "Vérification…" : <>Accéder à mon espace <ArrowRight className="h-4 w-4"/></>}</Button>
          </form>
          {message && <p role="alert" aria-live="polite" className="mt-4 text-sm text-destructive">{message}</p>}
          <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-muted-foreground"><span className="h-px flex-1 bg-border"/>Accès réservé<span className="h-px flex-1 bg-border"/></div>
          <p className="text-center text-xs leading-5 text-muted-foreground">Vous avez oublié votre mot de passe ? <Link to="/auth" search={{mode:"forgot"}} className="font-semibold text-primary underline-offset-4 hover:underline">Réinitialiser par code e-mail</Link></p>
          <div className="mt-6 border-t pt-4 text-center"><Link to="/auth" className="text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline">Connexion des entreprises et de leurs équipes</Link></div>
        </div>
      </main>
    </div>
  );
}
