import { useCallback, useEffect, useState } from "react";
import { Fingerprint, ScanFace, ShieldCheck, KeyRound, Trash2, RefreshCw, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type PasskeyItem = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };

export function SuperAdminPasskeySettings() {
  const [items, setItems] = useState<PasskeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(false);
  const [secure, setSecure] = useState(false);
  const [setupError, setSetupError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.passkey.list();
      if (error) throw error;
      setSetupError("");
      setItems((data ?? []) as PasskeyItem[]);
    } catch (error) {
      console.error("[superadmin passkeys]", error);
      const message = error instanceof Error ? error.message : "";
      setSetupError(/passkey_disabled/i.test(message)
        ? "La fonction Passkeys n’est pas encore activée dans Supabase. Activez-la dans Authentication → Passkeys avec le domaine eloogo.app."
        : "La liste des clés d’accès est momentanément indisponible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSupported(typeof window !== "undefined" && !!window.PublicKeyCredential && !!navigator.credentials);
    setSecure(typeof window !== "undefined" && window.isSecureContext);
    void refresh();
  }, [refresh]);

  async function addPasskey() {
    if (!supported || !secure) {
      toast.error("Cet appareil ou navigateur ne prend pas en charge les clés d’accès dans un contexte sécurisé.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.registerPasskey();
      if (error) throw error;
      toast.success("Clé d’accès biométrique enregistrée sur cet appareil.");
      if (data) setItems((current) => [data as PasskeyItem, ...current.filter((item) => item.id !== data.id)]);
      await refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      console.error("[superadmin passkey registration]", error);
      toast.error(/passkey_disabled/i.test(message)
        ? "Activez d’abord Passkey authentication dans Supabase Dashboard → Authentication → Passkeys."
        : /not supported|notallowed|security/i.test(message)
          ? "Enregistrement annulé ou non pris en charge par cet appareil."
          : "L’enregistrement de la clé d’accès a échoué. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function removePasskey(item: PasskeyItem) {
    if (!window.confirm("Supprimer cette clé d’accès de votre compte Super Admin ?")) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.passkey.delete({ passkeyId: item.id });
      if (error) throw error;
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      toast.success("Clé d’accès supprimée.");
    } catch (error) {
      console.error("[superadmin passkey deletion]", error);
      toast.error("Impossible de supprimer cette clé d’accès.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><KeyRound className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Clés d’accès biométriques</h2>
            <p className="mt-1 text-sm text-muted-foreground">Enregistrez une clé d’accès sur votre téléphone ou ordinateur. À la prochaine connexion, votre appareil pourra vous authentifier avec l’empreinte digitale, la reconnaissance faciale ou le code de déverrouillage sécurisé qu’il prend en charge.</p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl border p-3"><Fingerprint className="h-6 w-6 shrink-0 text-primary" /><div><p className="text-sm font-medium">Empreinte digitale</p><p className="text-xs text-muted-foreground">Selon les capacités de l’appareil</p></div></div>
          <div className="flex items-center gap-3 rounded-xl border p-3"><ScanFace className="h-6 w-6 shrink-0 text-primary" /><div><p className="text-sm font-medium">Reconnaissance faciale</p><p className="text-xs text-muted-foreground">Selon les capacités de l’appareil</p></div></div>
        </div>
        {(!supported || !secure) && <div className="mt-4 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><p>{!secure ? "Ouvrez ElooGo sur une connexion HTTPS pour configurer une clé d’accès." : "Ce navigateur ne propose pas WebAuthn. Essayez un navigateur récent compatible."}</p></div>}
        {setupError && <div className="mt-4 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><p>{setupError}</p></div>}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => void addPasskey()} disabled={busy || !supported || !secure}><ShieldCheck className="mr-2 h-4 w-4" />{busy ? "Veuillez patienter…" : "Ajouter une clé biométrique"}</Button>
          <Button variant="outline" onClick={() => void refresh()} disabled={loading || busy}><RefreshCw className="mr-2 h-4 w-4" />Actualiser</Button>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Clés d’accès enregistrées</h3><p className="text-sm text-muted-foreground">Vous pouvez retirer une clé perdue ou qui ne vous appartient plus.</p></div><span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{items.length} enregistrée(s)</span></div>
        {loading ? <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p> : items.length ? (
          <ul className="mt-4 divide-y">
            {items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="flex min-w-0 items-center gap-3"><KeyRound className="h-5 w-5 shrink-0 text-muted-foreground" /><div className="min-w-0"><p className="truncate text-sm font-medium">{item.friendly_name || "Clé d’accès"}</p><p className="text-xs text-muted-foreground">Ajoutée le {new Date(item.created_at).toLocaleDateString("fr-FR")}{item.last_used_at ? " · Utilisée le " + new Date(item.last_used_at).toLocaleDateString("fr-FR") : ""}</p></div></div><Button size="sm" variant="outline" disabled={busy} onClick={() => void removePasskey(item)}><Trash2 className="mr-1.5 h-4 w-4" />Retirer</Button></li>)}
          </ul>
        ) : <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Aucune clé d’accès n’est encore enregistrée pour ce compte.</p>}
      </section>

      <section className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm">
        <p className="font-semibold">Protection supplémentaire toujours active</p>
        <p className="mt-1 text-muted-foreground">Google Authenticator reste obligatoire pour valider le niveau de sécurité renforcé du Super Admin. La clé biométrique facilite l’identification, mais ne remplace pas encore ce second facteur dans la protection serveur actuelle.</p>
      </section>
    </div>
  );
}
