import { useState } from "react";
import { Clock3, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";

type Props =
  | { mode: "workspace"; tenantId: string; tenantSlug: string; tenantName: string }
  | { mode: "account" };

export function DestructiveActions(props: Props) {
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);

  async function requestWorkspaceDeletion() {
    if (props.mode !== "workspace" || confirmation.trim() !== props.tenantSlug) {
      toast.error("Saisissez exactement l’identifiant de l’espace pour confirmer.");
      return;
    }
    setBusy(true);
    const { data, error } = await db.rpc("request_tenant_deletion", {
      p_tenant: props.tenantId,
      p_confirmation: confirmation.trim(),
    });
    setBusy(false);
    if (error) {
      const message = error.message.includes("tenant_owner_required")
        ? "Seul le propriétaire actuel peut demander ou annuler cette suppression."
        : error.message.includes("transfer_shared_workspace_ownership_first")
          ? "Cet espace a plusieurs propriétaires. Transférez la propriété ou demandez aux propriétaires de résoudre ce partage avant la fermeture."
          : error.message.includes("deletion_already_pending")
            ? "Une demande de suppression est déjà en cours."
            : "La demande n’a pas pu être enregistrée. Vérifiez vos droits puis réessayez.";
      toast.error(message);
      return;
    }
    toast.success(`Demande enregistrée. L’espace est hors ligne et récupérable jusqu’au ${new Date(String(data)).toLocaleDateString("fr-FR")}.`);
    setConfirmation("");
    setShowForm(false);
    window.location.reload();
  }

  async function requestAccountDeletion() {
    if (props.mode !== "account") return;
    setBusy(true);
    const { data, error } = await db.rpc("request_account_deletion", { p_confirmation: confirmation.trim() });
    setBusy(false);
    if (error) {
      const message = error.message.includes("confirmation_mismatch")
        ? "L’adresse saisie ne correspond pas à l’adresse de votre session."
        : error.message.includes("transfer_shared_workspace_ownership_first")
          ? "Transférez d’abord la propriété des espaces partagés à un autre propriétaire."
          : error.message.includes("platform_admin_account_requires_manual_review")
            ? "Les comptes Super Admin nécessitent une procédure de fermeture manuelle sécurisée."
            : "La demande n’a pas pu être enregistrée. Réessayez ou contactez le support.";
      toast.error(message);
      return;
    }
    toast.success(`Demande enregistrée. La période de récupération se termine le ${new Date(String(data)).toLocaleDateString("fr-FR")}.`);
    await supabase.auth.signOut({ scope: "global" });
    window.location.href = "/auth";
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-destructive/25 bg-card shadow-sm">
      <div className="flex items-start gap-3 border-b border-destructive/15 bg-destructive/[0.035] p-5 sm:p-6">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive"><ShieldAlert className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-destructive">Zone sensible</p>
          <h2 className="mt-1 text-lg font-semibold">{props.mode === "workspace" ? "Supprimer cet espace" : "Fermer définitivement mon compte ElooGo"}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {props.mode === "workspace"
              ? `L’espace « ${props.tenantName} » et son site public seront immédiatement mis hors ligne. La demande pourra être annulée pendant 30 jours.`
              : "Votre compte et les espaces dont vous êtes l’unique propriétaire seront mis en fermeture. Les espaces partagés doivent d’abord être transférés."}
          </p>
        </div>
      </div>
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start gap-2 rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
          <p>Une période de récupération de 30 jours protège contre les suppressions accidentelles. Les données ne sont pas effacées immédiatement : la suppression définitive nécessite un traitement de clôture contrôlé et conforme aux obligations applicables.</p>
        </div>
        {!showForm ? (
          <Button variant="destructive" onClick={() => setShowForm(true)} className="rounded-xl">
            <Trash2 className="mr-2 h-4 w-4" /> {props.mode === "workspace" ? "Demander la suppression de l’espace" : "Demander la fermeture du compte"}
          </Button>
        ) : (
          <div className="max-w-xl space-y-3 rounded-xl border border-destructive/20 p-4">
            <div className="space-y-1.5">
              <Label htmlFor={props.mode === "workspace" ? "workspace-confirm" : "account-confirm"}>
                {props.mode === "workspace" ? `Pour confirmer, saisissez : ${props.tenantSlug}` : "Saisissez l’adresse e-mail exacte de votre compte"}
              </Label>
              <Input
                id={props.mode === "workspace" ? "workspace-confirm" : "account-confirm"}
                autoComplete="off"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder={props.mode === "workspace" ? props.tenantSlug : "vous@exemple.com"}
              />
            </div>
            <p className="text-xs text-muted-foreground">Cette action met immédiatement hors ligne les espaces concernés. Vous pourrez annuler la demande pendant 30 jours.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={busy || !confirmation.trim()} onClick={() => void (props.mode === "workspace" ? requestWorkspaceDeletion() : requestAccountDeletion())}>
                {busy ? "Enregistrement…" : "Confirmer la demande"}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => { setShowForm(false); setConfirmation(""); }}>Annuler</Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
