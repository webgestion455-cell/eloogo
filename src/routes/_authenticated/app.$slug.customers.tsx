import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Download, FileText, Search, Users } from "lucide-react";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { exportTableToPdf } from "@/lib/pdf-export";

export const Route = createFileRoute("/_authenticated/app/$slug/customers")({
  head: () => ({
    meta: [
      { title: "Clients & Fidélité — ElooGo" },
      { name: "description", content: "Gestion de la clientèle et du programme de fidélité." },
      { property: "og:title", content: "Clients & Fidélité — ElooGo" },
      { property: "og:description", content: "Gestion de la clientèle et du programme de fidélité." },
    ],
  }),
  component: Customers,
});

function Customers() {
  const { tenant, can } = useTenant();
  const [q, setQ] = useState("");
  const { data = [], isLoading } = useQuery({
    queryKey: ["customers", tenant.id],
    queryFn: async () =>
      (
        await db
          .from("customers")
          .select("*")
          .eq("tenant_id", tenant.id)
          .order("total_spent", { ascending: false })
          .limit(500)
      ).data ?? [],
  });

  if (!can("customers.view")) return <Forbidden />;

  const list = data.filter(
    (c) => !q || `${c.name} ${c.phone} ${c.email || ""}`.toLowerCase().includes(q.toLowerCase())
  );

  const totalSpent = list.reduce((acc, c) => acc + Number(c.total_spent || 0), 0);

  async function exportCsv() {
    const rows = [
      ["Nom", "Téléphone", "Email", "Commandes", "Dépensé", "Points fidélité"],
      ...list.map((c) => [c.name, c.phone, c.email ?? "", c.orders_count, c.total_spent, c.points]),
    ];
    const blob = new Blob(
      [rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n")],
      { type: "text/csv" }
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `clients-${tenant.slug}.csv`;
    a.click();
    await db.rpc("log_action", {
      p_tenant: tenant.id,
      p_action: "customers.exported",
      p_details: { count: list.length, format: "csv" },
    });
  }

  function exportPdf() {
    const headers = ["Client / Nom", "Téléphone", "Email", "Commandes", "Montant total", "Points"];
    const rows = list.map((c) => [
      c.name,
      c.phone,
      c.email || "—",
      c.orders_count,
      formatMoney(Number(c.total_spent), tenant.currency),
      c.points,
    ]);

    exportTableToPdf({
      title: "Répertoire Clients & Programme Fidélité",
      subtitle: `Total clients enregistrés : ${list.length}`,
      headers,
      rows,
      tenantName: tenant.name,
      currency: tenant.currency,
      summaryText: `Total chiffre d'affaires cumulé clients : ${formatMoney(totalSpent, tenant.currency)}`,
    });
  }

  return (
    <div className="animate-rise max-w-full overflow-hidden">
      <PageHeader
        title="Clients & fidélité"
        desc={`Points accordés automatiquement à chaque commande (${Number(tenant.settings.loyalty_rate ?? 0.01) * 100}% du montant).`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} className="h-8 text-xs">
              <Download className="mr-1.5 h-3.5 w-3.5" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportPdf} className="h-8 text-xs">
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              PDF
            </Button>
          </div>
        }
      />

      <div className="relative mb-4 max-w-sm min-w-0">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Rechercher par nom, téléphone, email…"
          className="pl-9 h-9 text-sm"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card shadow-sm">
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead className="bg-muted text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="p-3.5">Client</th>
              <th className="p-3.5">Contact</th>
              <th className="p-3.5 text-center">Commandes</th>
              <th className="p-3.5 text-right">Chiffre d'affaires</th>
              <th className="p-3.5 text-right">Points</th>
            </tr>
          </thead>
          <tbody className="divide-y text-xs sm:text-sm">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Chargement de la base clients…
                </td>
              </tr>
            ) : list.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-10 text-center">
                  <Users className="mx-auto h-8 w-8 text-muted-foreground opacity-50 mb-2" />
                  <p className="font-medium text-foreground">Aucun client trouvé</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Les clients sont ajoutés automatiquement dès leur première commande.
                  </p>
                </td>
              </tr>
            ) : (
              list.map((c) => (
                <tr key={c.id} className="hover:bg-muted/40 transition">
                  <td className="p-3.5 font-semibold text-foreground">{c.name}</td>
                  <td className="p-3.5 text-muted-foreground">
                    <div>{c.phone}</div>
                    {c.email && <div className="text-[11px] opacity-75">{c.email}</div>}
                  </td>
                  <td className="p-3.5 text-center font-medium">{c.orders_count}</td>
                  <td className="p-3.5 text-right font-bold text-foreground">
                    {formatMoney(Number(c.total_spent), tenant.currency)}
                  </td>
                  <td className="p-3.5 text-right">
                    <span className="inline-block rounded-full bg-primary/10 px-2 py-0.5 font-bold text-primary text-xs">
                      {c.points} pts
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
