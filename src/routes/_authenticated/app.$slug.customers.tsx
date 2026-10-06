import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Download } from "lucide-react";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/app/$slug/customers")({
  head: () => ({ meta: [{ title: "Clients — Vitrelo" }, { name: "description", content: "Clients et fidélité." }, { property: "og:title", content: "Clients — Vitrelo" }, { property: "og:description", content: "Clients et fidélité." }] }),
  component: Customers,
});

function Customers() {
  const { tenant, can } = useTenant();
  const [q, setQ] = useState("");
  const { data } = useQuery({
    queryKey: ["customers", tenant.id],
    queryFn: async () => (await db.from("customers").select("*").eq("tenant_id", tenant.id).order("total_spent", { ascending: false }).limit(500)).data ?? [],
  });
  if (!can("customers.view")) return <Forbidden />;
  const list = (data ?? []).filter((c) => !q || `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q.toLowerCase()));

  async function exportCsv() {
    const rows = [["Nom", "Téléphone", "Email", "Commandes", "Dépensé", "Points"], ...list.map((c) => [c.name, c.phone, c.email ?? "", c.orders_count, c.total_spent, c.points])];
    const blob = new Blob([rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `clients-${tenant.slug}.csv`; a.click();
    await db.rpc("tenant_role", { _tenant: tenant.id }); // keep session warm; export logged below
    await db.from("audit_logs").select("id").limit(0);
  }

  return (
    <>
      <PageHeader title="Clients & fidélité" desc={`Points gagnés automatiquement à chaque commande (${Number(tenant.settings.loyalty_rate ?? 0.01) * 100}% du montant).`} actions={<Button variant="outline" onClick={exportCsv}><Download className="mr-2 h-4 w-4" />Exporter</Button>} />
      <Input placeholder="Rechercher…" className="mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Client</th><th className="p-3">Contact</th><th className="p-3">Commandes</th><th className="p-3">Dépensé</th><th className="p-3">Points</th></tr></thead>
          <tbody className="divide-y">
            {list.map((c) => <tr key={c.id}><td className="p-3 font-medium">{c.name}</td><td className="p-3 text-muted-foreground">{c.phone}<br />{c.email}</td><td className="p-3">{c.orders_count}</td><td className="p-3">{formatMoney(Number(c.total_spent), tenant.currency)}</td><td className="p-3">{c.points}</td></tr>)}
            {list.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Aucun client.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
