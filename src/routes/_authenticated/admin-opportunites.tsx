import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BriefcaseBusiness, Building2, ExternalLink, Loader2, ShieldAlert, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { MfaGate } from "@/components/security/MfaGate";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { statusText } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin-opportunites")({
  head: () => ({ meta: [{ title: "Candidatures et partenariats — ElooGo" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: () => <MfaGate><Opportunities /></MfaGate>,
});

type Opportunity = { id: string; kind: "career" | "partnership"; name: string; email: string; phone: string | null; organization: string | null; role: string | null; experience: string | null; cv_url: string | null; message: string; status: string; created_at: string };

export function Opportunities({ embedded = false }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<"career" | "partnership">("career");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cvUrls, setCvUrls] = useState<Record<string, string>>({});
  const localeQuery = useQuery({ queryKey: ["platform-staff-locale"], queryFn: async () => {
    const fallbackLocale = typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("en") ? "en" : "fr";
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return fallbackLocale;
    const { data, error } = await db.from("profiles").select("locale").eq("id", auth.user.id).maybeSingle();
    if (error) return fallbackLocale;
    return data?.locale ?? fallbackLocale;
  } });
  const access = useQuery({ queryKey: ["opportunities-admin-access"], queryFn: async () => {
    const { data: isAdmin, error: adminError } = await db.rpc("claim_platform_admin");
    if (adminError) throw adminError;
    if (isAdmin) return { allowed: true, admin: true };
    const { data, error } = await db.rpc("claim_platform_staff_permission", { p_permission: "opportunities.manage" });
    if (error) throw error;
    return { allowed: Boolean(data), admin: false };
  } });
  const query = useQuery({ enabled: access.data?.allowed === true, queryKey: ["platform-opportunities", kind], queryFn: async () => { const { data, error } = await db.rpc("list_platform_opportunities", { p_kind: kind }); if (error) throw error; return (data ?? []) as Opportunity[]; } });
  async function createCvLink(item: Opportunity) {
    if (!item.cv_url?.startsWith("storage:")) return;
    const path = item.cv_url.slice("storage:".length);
    const { data, error } = await supabase.storage.from("platform-applications").createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { toast.error("Impossible de générer le lien privé du CV."); return; }
    setCvUrls((current) => ({ ...current, [item.id]: data.signedUrl }));
  }

  async function update(id: string, status: string) {
    setBusyId(id);
    const { error } = await db.rpc("set_platform_opportunity_status", { p_id: id, p_status: status });
    setBusyId(null);
    if (error) { toast.error("Impossible de mettre à jour ce dossier."); return; }
    toast.success("Statut mis à jour.");
    await qc.invalidateQueries({ queryKey: ["platform-opportunities"] });
  }
  if (access.isLoading) return <div className="grid min-h-screen place-items-center"><Loader2 className="h-7 w-7 animate-spin" /></div>;
  if (access.isError || !access.data?.allowed) return <main className="grid min-h-[70vh] place-items-center p-6 text-center"><div><ShieldAlert className="mx-auto h-10 w-10" /><h1 className="mt-4 text-xl font-semibold">Accès superadministrateur requis</h1><p className="mt-2 text-sm text-muted-foreground">Cette boîte contient des données personnelles et n’est visible que par les administrateurs autorisés.</p><Button asChild className="mt-5"><Link to="/app">Retour aux espaces</Link></Button></div></main>;
  const statuses = ["new","reviewing","shortlisted","contacted","accepted","declined","closed"];

  return <main className={embedded ? "min-w-0 space-y-6" : "mx-auto min-h-screen max-w-6xl space-y-6 px-4 py-6 sm:px-6"}>
    {!embedded && <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-muted-foreground">ElooGo · Administration privée</p><h1 className="text-2xl font-semibold sm:text-3xl">Candidatures & partenariats</h1><p className="mt-1 text-sm text-muted-foreground">Examen des dossiers soumis via les portails publics.</p></div><div className="flex gap-2"><Button asChild variant="outline"><Link to={access.data.admin ? "/admin" : "/staff"}>{access.data.admin ? "Super Admin" : "Espace équipe"}</Link></Button><Button variant="outline" onClick={() => void qc.invalidateQueries({ queryKey: ["platform-opportunities"] })}><RefreshCw className="mr-2 h-4 w-4" />Actualiser</Button></div></header>}
    <div className="flex flex-wrap gap-2"><Button variant={kind === "career" ? "default" : "outline"} onClick={() => setKind("career")}><BriefcaseBusiness className="mr-2 h-4 w-4" />Candidatures</Button><Button variant={kind === "partnership" ? "default" : "outline"} onClick={() => setKind("partnership")}><Building2 className="mr-2 h-4 w-4" />Partenariats</Button></div>
    {query.isLoading ? <div className="grid min-h-48 place-items-center"><Loader2 className="h-6 w-6 animate-spin" /></div> : query.isError ? <div className="rounded-2xl border p-6 text-sm text-muted-foreground">Chargement impossible. Vérifiez que la migration des portails est appliquée.</div> : query.data?.length ? <div className="grid gap-4">{query.data.map((item) => <article key={item.id} className="rounded-2xl border bg-card p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{item.name}</h2><p className="mt-1 text-sm text-muted-foreground">{item.email}{item.phone ? " · " + item.phone : ""}{item.organization ? " · " + item.organization : ""}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString((localeQuery.data ?? "fr").startsWith("en") ? "en" : "fr-FR")}</p></div><select aria-label="Statut du dossier" value={item.status} disabled={busyId === item.id} onChange={(e) => void update(item.id,e.target.value)} className="h-10 max-w-full rounded-lg border bg-background px-3 text-sm">{statuses.map((s) => <option key={s} value={s}>{statusText(s, localeQuery.data ?? "fr")}</option>)}</select></div><div className="mt-4 rounded-xl bg-muted/50 p-4"><p className="text-sm font-medium">{item.role || (item.kind === "career" ? "Poste non précisé" : "Type de partenariat non précisé")}</p>{item.experience && <p className="mt-1 text-sm text-muted-foreground">{item.experience}</p>}<p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{item.message}</p>{item.cv_url && (item.cv_url.startsWith("storage:") ? <div className="mt-3 flex flex-wrap items-center gap-3"><Button size="sm" variant="outline" onClick={() => void createCvLink(item)}><ExternalLink className="mr-2 h-4 w-4" />Générer un lien privé (5 min)</Button>{cvUrls[item.id] && <a href={cvUrls[item.id]} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-primary underline">Ouvrir le CV</a>}</div> : <a href={item.cv_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary underline">Ouvrir le CV / portfolio <ExternalLink className="h-4 w-4" /></a>)}</div></article>)}</div> : <div className="rounded-2xl border border-dashed p-12 text-center"><p className="text-lg font-medium">Aucun dossier pour le moment</p><p className="mt-2 text-sm text-muted-foreground">Les nouvelles demandes apparaîtront ici.</p></div>}
  </main>;
}
