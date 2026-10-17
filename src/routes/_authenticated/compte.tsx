import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Smartphone, Monitor, LogOut, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MfaGate, sessionIdOf } from "@/components/security/MfaGate";
import { ThemeToggle } from "@/lib/theme";
import { DestructiveActions } from "@/components/settings/DestructiveActions";

export const Route = createFileRoute("/_authenticated/compte")({
  head: () => ({ meta: [{ title: "Mon compte et sécurité — ElooGo" }, { name: "description", content: "Connexion en deux étapes et appareils connectés." }, { property: "og:title", content: "Mon compte — ElooGo" }, { property: "og:description", content: "Sécurité du compte." }] }),
  component: () => <MfaGate><Account /></MfaGate>,
});

type Device = { id: string; session_id: string | null; label: string; last_seen_at: string; created_at: string };

function Account() {
  const qc = useQueryClient();
  const [current, setCurrent] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setCurrent(data.session ? sessionIdOf(data.session.access_token) : null)); }, []);

  const { data: factors } = useQuery({ queryKey: ["mfa"], queryFn: async () => (await supabase.auth.mfa.listFactors()).data?.totp ?? [] });
  const { data: devices } = useQuery({ queryKey: ["devices"], queryFn: async () => ((await db.from("user_devices").select("*").order("last_seen_at", { ascending: false })).data ?? []) as Device[] });
  const active = factors?.find((f) => f.status === "verified");

  async function start() {
    for (const f of factors ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `ElooGo ${Date.now()}` });
    if (error || !data) return toast.error("Impossible d'activer pour le moment.");
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function confirm() {
    if (!enroll) return;
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    if (error) return toast.error("Code incorrect.");
    toast.success("Connexion en deux étapes activée");
    setEnroll(null); setCode(""); qc.invalidateQueries({ queryKey: ["mfa"] });
  }
  async function disable() {
    if (!active || !confirm_("Désactiver la connexion en deux étapes ?")) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: active.id });
    if (error) return toast.error("Reconnectez-vous avec votre code puis réessayez.");
    toast.success("Désactivée"); qc.invalidateQueries({ queryKey: ["mfa"] });
  }
  async function revoke(d: Device) {
    await db.from("user_devices").delete().eq("id", d.id);
    qc.invalidateQueries({ queryKey: ["devices"] });
    toast.success("Appareil retiré. Il sera déconnecté à l'expiration de sa session (moins d'une heure).");
  }
  async function signOutOthers() {
    await supabase.auth.signOut({ scope: "others" });
    if (current) await db.from("user_devices").delete().neq("session_id", current);
    qc.invalidateQueries({ queryKey: ["devices"] });
    toast.success("Tous les autres appareils ont été déconnectés.");
  }
  async function signOutAll() {
    await db.from("user_devices").delete().not("id", "is", null);
    await supabase.auth.signOut({ scope: "global" });
    window.location.href = "/auth";
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-5 pb-24 md:p-10">
      <div className="flex items-center justify-between"><Link to="/app" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" />Mes espaces</Link><ThemeToggle /></div>
      <h1 className="text-3xl font-semibold">Mon compte et sécurité</h1>

      <section className="rounded-2xl border bg-card p-6 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-pink text-pink-foreground"><ShieldCheck className="h-5 w-5" /></span>
            <div><h2 className="text-lg font-semibold">Connexion en deux étapes</h2><p className="text-sm text-muted-foreground">Un code à 6 chiffres de votre application (Google Authenticator, Authy, 1Password…) est demandé à chaque connexion.</p></div></div>
          {active ? <div className="flex items-center gap-2"><span className="rounded-full bg-success/15 px-3 py-1 text-xs font-semibold text-success">Activée</span><Button variant="outline" size="sm" onClick={disable}>Désactiver</Button></div>
            : !enroll && <Button onClick={start} className="rounded-full">Activer</Button>}
        </div>
        {enroll && (
          <div className="mt-6 grid gap-6 rounded-xl border p-5 sm:grid-cols-[180px_1fr]">
            <img src={enroll.qr} alt="QR code à scanner" className="h-44 w-44 rounded-lg bg-white p-2" />
            <div className="space-y-3">
              <p className="text-sm">1. Scannez ce QR code avec votre application d'authentification.</p>
              <p className="text-xs text-muted-foreground">Ou saisissez la clé : <code className="break-all font-mono">{enroll.secret}</code></p>
              <div className="space-y-1.5"><Label htmlFor="c">2. Code affiché par l'application</Label><Input id="c" inputMode="numeric" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>
              <div className="flex gap-2"><Button onClick={confirm} disabled={code.length !== 6}>Confirmer</Button><Button variant="ghost" onClick={() => setEnroll(null)}>Annuler</Button></div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border bg-card p-6 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Appareils connectés</h2><p className="text-sm text-muted-foreground">Retirez un appareil que vous ne reconnaissez pas.</p></div>
          <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={signOutOthers}>Déconnecter les autres</Button><Button variant="destructive" size="sm" onClick={signOutAll}><LogOut className="mr-1 h-4 w-4" />Partout</Button></div></div>
        <ul className="mt-4 divide-y">
          {(devices ?? []).map((d) => {
            const mobile = /iOS|Android/.test(d.label);
            const Icon = mobile ? Smartphone : Monitor;
            return (
              <li key={d.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3"><Icon className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0"><p className="truncate font-medium">{d.label} {d.session_id === current && <span className="ml-1 rounded-full bg-pink/15 px-2 py-0.5 text-[10px] font-semibold text-pink">Cet appareil</span>}</p>
                    <p className="text-xs text-muted-foreground">Dernière activité : {new Date(d.last_seen_at).toLocaleString("fr-FR")}</p></div></div>
                {d.session_id !== current && <Button variant="ghost" size="sm" onClick={() => revoke(d)}>Retirer</Button>}
              </li>
            );
          })}
          {devices?.length === 0 && <li className="py-3 text-sm text-muted-foreground">Aucun appareil enregistré.</li>}
        </ul>
      </section>

      <DestructiveActions mode="account" />
    </div>
  );
}

function confirm_(m: string) { return typeof window !== "undefined" && window.confirm(m); }
