import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Trash2, Mail, UserPlus, Shield } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { SECTOR_ROLES, roleLabel } from "@/modules/registry";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendTeamInvite } from "@/lib/email.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/team")({
  head: () => ({
    meta: [
      { title: "Équipe & Rôles — ElooGo" },
      { name: "description", content: "Gestion des utilisateurs, des accès et des rôles." },
      { property: "og:title", content: "Équipe & Rôles — ElooGo" },
      { property: "og:description", content: "Gestion des utilisateurs et rôles." },
    ],
  }),
  component: Team,
});

function Team() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const roles = (SECTOR_ROLES[tenant.sector] ?? []).filter((r) => r.id !== "owner");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(roles[0]?.id ?? "manager");
  const [sending, setSending] = useState(false);

  const { data } = useQuery({
    queryKey: ["team", tenant.id],
    queryFn: async () => {
      const [m, i, rp, me] = await Promise.all([
        db.from("tenant_members").select("*").eq("tenant_id", tenant.id).order("created_at"),
        db.from("invitations").select("*").eq("tenant_id", tenant.id).is("accepted_at", null),
        db.from("role_permissions").select("role, permission").eq("sector", tenant.sector),
        supabase.auth.getUser(),
      ]);
      return {
        members: m.data ?? [],
        invites: i.data ?? [],
        perms: rp.data ?? [],
        me: me.data.user?.id,
      };
    },
  });

  if (!can("team.manage")) return <Forbidden />;

  const refresh = () => qc.invalidateQueries({ queryKey: ["team", tenant.id] });
  const link = (token: string) => `${window.location.origin}/invite/${token}`;

  async function invite() {
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast.error("Adresse email invalide.");
    setSending(true);
    const { data: u } = await supabase.auth.getUser();

    const { data: row, error } = await db
      .from("invitations")
      .insert({
        tenant_id: tenant.id,
        email: email.toLowerCase(),
        role,
        created_by: u.user!.id,
      })
      .select()
      .single();

    if (error) {
      setSending(false);
      return toast.error(friendlyError(error));
    }

    const currentRole = roles.find((r) => r.id === role);
    const inviteLink = link(row.token);

    // Tentative d'envoi automatique d'email via Resend
    try {
      const sent = await sendTeamInvite({
        data: {
          email: email.toLowerCase(),
          role,
          roleLabel: currentRole?.label || role,
          token: row.token,
          origin: window.location.origin,
          tenantId: tenant.id,
        },
      });
      if (sent.ok) {
        toast.success("Invitation créée et envoyée par email !");
      } else {
        toast.error("L'invitation est créée, mais l'e-mail n'a pas pu être envoyé. Le lien a été copié : partagez-le manuellement.");
      }
    } catch (error) {
      console.error("Erreur envoi email d'invitation :", error);
      toast.error("L'invitation est créée, mais l'e-mail n'a pas pu être envoyé. Le lien a été copié : partagez-le manuellement.");
    }

    await navigator.clipboard?.writeText(inviteLink).catch(() => {});
    setSending(false);
    setEmail("");
    refresh();
  }

  async function resendInvitation(inv: { id: string; email: string; role: string }) {
    setSending(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Reconnectez-vous pour renouveler cette invitation.");

      const { data: row, error } = await db
        .from("invitations")
        .insert({
          tenant_id: tenant.id,
          email: inv.email.toLowerCase(),
          role: inv.role,
          created_by: u.user.id,
        })
        .select()
        .single();

      if (error || !row) throw error ?? new Error("Impossible de créer une nouvelle invitation.");

      const currentRole = roles.find((r) => r.id === inv.role);
      const sent = await sendTeamInvite({
        data: {
          email: inv.email.toLowerCase(),
          role: inv.role,
          roleLabel: currentRole?.label || inv.role,
          token: row.token,
          origin: window.location.origin,
          tenantId: tenant.id,
        },
      });

      if (sent.ok) {
        await db.from("invitations").delete().eq("id", inv.id);
        toast.success("Nouvelle invitation envoyée. L'ancien lien a été désactivé.");
      } else {
        await navigator.clipboard?.writeText(link(row.token)).catch(() => {});
        toast.info("Nouvelle invitation créée, mais l'email n'a pas pu être envoyé. Le nouveau lien a été copié.");
      }
      refresh();
    } catch (error) {
      console.error("Erreur renouvellement invitation :", error);
      toast.error(error instanceof Error ? error.message : "Impossible de renouveler l'invitation.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="animate-rise max-w-full overflow-hidden">
      <PageHeader
        title="Équipe & Collaborateurs"
        desc="Chaque rôle accède uniquement à ses modules réservés. Les autorisations sont validées côté serveur."
      />

      {/* Membres actifs */}
      <section className="rounded-2xl border bg-card p-4 sm:p-6 shadow-sm">
        <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
          <Shield className="h-5 w-5 text-primary" />
          <span>Membres actifs ({data?.members.length ?? 0})</span>
        </h2>
        <ul className="mt-4 divide-y text-xs sm:text-sm">
          {data?.members.map((m) => (
            <li
              key={m.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <p className="font-semibold text-foreground truncate">
                  {m.user_id === data.me ? "Vous (Compte principal)" : m.display_name ?? m.user_id.slice(0, 8)}
                </p>
                <p className="font-mono text-xs text-muted-foreground truncate">{m.user_id}</p>
              </div>

              {m.role === "owner" ? (
                <span className="rounded-full bg-primary/10 px-3 py-1 font-bold text-primary text-xs">
                  {roleLabel(tenant.sector, "owner")}
                </span>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                    value={m.role}
                    onChange={async (e) => {
                      const { error } = await db
                        .from("tenant_members")
                        .update({ role: e.target.value })
                        .eq("id", m.id);
                      if (error) toast.error(friendlyError(error));
                      refresh();
                    }}
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                    onClick={async () => {
                      if (!confirm("Retirer ce membre de l'établissement ?")) return;
                      await db.from("tenant_members").delete().eq("id", m.id);
                      refresh();
                    }}
                    aria-label="Retirer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* Formulaire d'invitation avec email */}
      <section className="mt-6 rounded-2xl border bg-card p-4 sm:p-6 shadow-sm">
        <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-primary" />
          <span>Inviter un nouveau collaborateur</span>
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Un email professionnel est envoyé directement avec un lien sécurisé d'activation.
        </p>

        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <Input
            type="email"
            placeholder="adresse@collaborateur.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="flex-1 h-10 text-sm"
          />
          <select
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <Button
            onClick={invite}
            disabled={sending || !email}
            className="h-10 text-xs sm:text-sm font-semibold gap-1.5"
          >
            <Mail className="h-4 w-4" />
            {sending ? "Envoi…" : "Envoyer l'invitation"}
          </Button>
        </div>

        {/* Invitations en attente */}
        {data && data.invites.length > 0 && (
          <div className="mt-6 border-t pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
              Invitations en attente ({data.invites.length})
            </h3>
            <ul className="divide-y text-xs">
              {data.invites.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between py-2.5 gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">{inv.email}</p>
                    <p className={new Date(inv.expires_at).getTime() <= Date.now() ? "font-medium text-destructive" : "text-muted-foreground"}>
                      {new Date(inv.expires_at).getTime() <= Date.now()
                        ? "Invitation expirée — lien non valide"
                        : `Rôle : ${roleLabel(tenant.sector, inv.role)} · valable jusqu'au ${new Date(inv.expires_at).toLocaleDateString("fr-FR")}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1"
                      disabled={sending}
                      onClick={() => resendInvitation(inv)}
                    >
                      Renouveler
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(link(inv.token)).catch(() => {});
                        toast.success("Lien d'invitation copié !");
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copier
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                      onClick={async () => {
                        await db.from("invitations").delete().eq("id", inv.id);
                        refresh();
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
