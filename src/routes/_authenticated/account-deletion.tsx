import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, ShieldAlert, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { MfaGate } from "@/components/security/MfaGate";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/account-deletion")({
  head: () => ({ meta: [{ title: "Fermeture du compte — ElooGo" }, { name: "robots", content: "noindex, nofollow" }] }),
  beforeLoad: async () => {
    const { data, error } = await db.rpc("my_account_deletion_status");
    if (error || !Array.isArray(data) || data.length === 0) throw redirect({ to: "/app" });
  },
  component: () => <MfaGate><AccountDeletionPending /></MfaGate>,
});

function AccountDeletionPending() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ["account-deletion-status"],
    queryFn: async () => {
      const { data, error } = await db.rpc("my_account_deletion_status");
      if (error) throw error;
      return Array.isArray(data) ? data[0] ?? null : null;
    },
  });

  async function cancel() {
    const { error } = await db.rpc("cancel_account_deletion");
    if (error) return toast.error("Impossible d’annuler la demande. Contactez le support.");
    await qc.invalidateQueries();
    toast.success("Demande annulée. Votre compte et vos espaces ont été réactivés.");
    window.location.href = "/app";
  }

  async function signOut() {
    await supabase.auth.signOut({ scope: "global" });
    window.location.href = "/auth";
  }

  const due = status.data?.scheduled_for ? new Date(status.data.scheduled_for).toLocaleDateString("fr-FR", { dateStyle: "long" }) : "dans 30 jours";
  return (
    <main className="grid min-h-[100dvh] place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-xl overflow-hidden rounded-3xl border bg-card shadow-xl">
        <div className="bg-destructive/[0.06] p-7 sm:p-9">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-destructive/10 text-destructive"><ShieldAlert className="h-6 w-6" /></span>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-destructive">Fermeture programmée</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Votre compte est en période de récupération</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Les espaces dont vous êtes l’unique propriétaire sont hors ligne. Votre compte n’est pas encore supprimé : vous pouvez annuler la demande avant la clôture finale.</p>
        </div>
        <div className="space-y-5 p-7 sm:p-9">
          <div className="flex items-start gap-3 rounded-2xl border p-4">
            <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            <div><p className="font-medium">Date de clôture prévue</p><p className="mt-1 text-sm text-muted-foreground">{status.isLoading ? "Vérification…" : due}</p><p className="mt-2 text-xs text-muted-foreground">La suppression définitive fait l’objet d’un traitement de clôture contrôlé et de vérifications de conservation légale.</p></div>
          </div>
          {status.isError && <p role="alert" className="text-sm text-destructive">Impossible de vérifier le statut. Réessayez ou contactez le support.</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="rounded-xl" onClick={() => void cancel()} disabled={status.isLoading || status.isError}><Undo2 className="mr-2 h-4 w-4" />Annuler la fermeture</Button>
            <Button variant="outline" className="rounded-xl" onClick={() => void signOut()}>Me déconnecter</Button>
          </div>
          <p className="text-xs text-muted-foreground">Besoin d’aide ? <Link to="/contact" className="underline underline-offset-4">Contacter le support ElooGo</Link>.</p>
        </div>
      </section>
    </main>
  );
}
