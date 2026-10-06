import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { SECTOR_ROLES, roleLabel } from "@/modules/registry";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/app/$slug/team")({
  head: () => ({ meta: [{ title: "Équipe — Vitrelo" }, { name: "description", content: "Utilisateurs et rôles." }, { property: "og:title", content: "Équipe — Vitrelo" }, { property: "og:description", content: "Utilisateurs et rôles." }] }),
  component: Team,
});

function Team() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const roles = (SECTOR_ROLES[tenant.sector] ?? []).filter((r) => r.id !== "owner");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(roles[0]?.id ?? "manager");
  const { data } = useQuery({
    queryKey: ["team", tenant.id],
    queryFn: async () => {
      const [m, i, rp, me] = await Promise.all([
        db.from("tenant_members").select("*").eq("tenant_id", tenant.id).order("created_at"),
        db.from("invitations").select("*").eq("tenant_id", tenant.id).is("accepted_at", null),
        db.from("role_permissions").select("role, permission").eq("sector", tenant.sector),
        supabase.auth.getUser(),
      ]);
      return { members: m.data ?? [], invites: i.data ?? [], perms: rp.data ?? [], me: me.data.user?.id };
    },
  });
  if (!can("team.manage")) return <Forbidden />;
  const refresh = () => qc.invalidateQueries({ queryKey: ["team", tenant.id] });
  const link = (token: string) => `${window.location.origin}/invite/${token}`;

  async function invite() {
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast.error("Email invalide.");
    const { data: u } = await supabase.auth.getUser();
    const { data: row, error } = await db.from("invitations").insert({ tenant_id: tenant.id, email: email.toLowerCase(), role, created_by: u.user!.id }).select().single();
    if (error) return toast.error(friendlyError(error));
    await navigator.clipboard?.writeText(link(row.token)).catch(() => {});
    toast.success("Invitation créée — lien copié. Envoyez-le à la personne.");
    setEmail(""); refresh();
  }

  return (
    <>
      <PageHeader title="Équipe" desc="Chaque rôle n'accède qu'aux sections autorisées. Les droits sont vérifiés côté serveur." />
      <section className="rounded-xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold text-foreground">Membres</h2>
        <ul className="mt-3 divide-y text-sm">
          {data?.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-mono text-xs text-muted-foreground">{m.user_id === data.me ? "Vous" : m.display_name ?? m.user_id.slice(0, 8)}</span>
              {m.role === "owner" ? <span className="font-medium">{roleLabel(tenant.sector, "owner")}</span> : (
                <span className="flex items-center gap-2">
                  <select className="h-8 rounded-md border bg-background px-2 text-xs" value={m.role} onChange={async (e) => { const { error } = await db.from("tenant_members").update({ role: e.target.value }).eq("id", m.id); if (error) toast.error(friendlyError(error)); refresh(); }}>
                    {roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                  <button onClick={async () => { if (!confirm("Retirer ce membre ?")) return; await db.from("tenant_members").delete().eq("id", m.id); refresh(); }} aria-label="Retirer"><Trash2 className="h-4 w-4" /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-6 rounded-xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold text-foreground">Inviter</h2>
        <p className="text-xs text-muted-foreground">L'envoi automatique d'emails sera activé avec la configuration de votre domaine d'envoi. En attendant, partagez le lien généré.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Input className="max-w-xs" type="email" placeholder="email@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="h-10 rounded-md border bg-background px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
          <Button onClick={invite}>Inviter</Button>
        </div>
        <ul className="mt-3 space-y-1 text-sm">
          {data?.invites.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted p-2"><span className="truncate">{i.email} · {roleLabel(tenant.sector, i.role)}</span>
              <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(link(i.token)); toast.success("Lien copié"); }}><Copy className="h-4 w-4" /></Button><Button size="sm" variant="ghost" onClick={async () => { await db.from("invitations").delete().eq("id", i.id); refresh(); }}><Trash2 className="h-4 w-4" /></Button></span></li>
          ))}
        </ul>
      </section>
      <section className="mt-6 overflow-x-auto rounded-xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold text-foreground">Permissions par rôle</h2>
        <table className="mt-3 w-full min-w-[480px] text-xs">
          <tbody className="divide-y">
            {roles.map((r) => <tr key={r.id}><td className="py-2 pr-4 font-medium">{r.label}</td><td className="py-2 text-muted-foreground">{data?.perms.filter((p) => p.role === r.id).map((p) => p.permission).join(" · ")}</td></tr>)}
          </tbody>
        </table>
      </section>
    </>
  );
}
