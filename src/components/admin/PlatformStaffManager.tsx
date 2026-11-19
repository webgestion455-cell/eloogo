import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MailPlus, Users, ShieldCheck, RefreshCw, UserX, LoaderCircle, Headset, BriefcaseBusiness, Wallet, Activity, Wrench, Save, Shield, HeartHandshake, Scale, CalendarClock, Megaphone, Handshake, UsersRound, ClipboardList, MessageSquareText } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

type Department = "support" | "customer_success" | "security" | "compliance" | "technical" | "product" | "finance" | "operations" | "planning" | "communications" | "marketing" | "sales_partnerships" | "human_resources" | "recruitment";
type Staff = { user_id: string; email: string; display_name: string; department: Department; departments: Department[]; permissions: string[]; active: boolean; invited_at: string; last_sign_in_at: string | null; professional_title: string | null };
type PendingInvitation = { id: string; email: string; display_name: string; departments: Department[]; expires_at: string; email_title: string | null; created_at: string };\ntype DepartmentHierarchy = { code: Department; name: string; parent_name: string | null; head_user_id: string | null; sla_hours: number };
const DEPARTMENTS = {
  support: { label: "Support client & assistance", permission: "support.manage", access: "Centre de support, conversations et assistance", icon: Headset },
  customer_success: { label: "Expérience & réussite client", permission: "customer_success.manage", access: "Suivi de satisfaction, fidélisation et accompagnement", icon: HeartHandshake },
  security: { label: "Cybersécurité & anti-phishing", permission: "security.manage", access: "Centre de confiance, alertes et dossiers de sécurité", icon: Shield },
  compliance: { label: "Conformité & contrôle interne", permission: "compliance.manage", access: "Examens de conformité et contrôles internes", icon: Scale },
  technical: { label: "Support technique & infrastructure", permission: "technical.manage", access: "Diagnostic technique et escalades", icon: Wrench },
  product: { label: "Produit & innovation", permission: "product.manage", access: "Évolutions produit et coordination technique", icon: Activity },
  finance: { label: "Direction financière & comptabilité", permission: "finance.view", access: "Indicateurs financiers agrégés en lecture seule", icon: Wallet },
  operations: { label: "Opérations & administration plateforme", permission: "operations.view", access: "Pilotage opérationnel des espaces et services", icon: ClipboardList },
  planning: { label: "Planification & gestion de projets", permission: "planning.manage", access: "Planification, projets, échéances et coordination", icon: CalendarClock },
  communications: { label: "Communication institutionnelle & relations publiques", permission: "communications.manage", access: "Communications officielles et relations publiques", icon: MessageSquareText },
  marketing: { label: "Marketing & acquisition", permission: "marketing.manage", access: "Campagnes, acquisition et visibilité", icon: Megaphone },
  sales_partnerships: { label: "Développement commercial & partenariats", permission: "sales_partnerships.manage", access: "Prospection, offres et partenariats", icon: Handshake },
  human_resources: { label: "Ressources humaines & administration du personnel", permission: "human_resources.manage", access: "Organisation interne et suivi des collaborateurs", icon: UsersRound },
  recruitment: { label: "Recrutement & gestion des talents", permission: "opportunities.manage", access: "Candidatures et partenariats de recrutement", icon: BriefcaseBusiness },
} as const;
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "Jamais";

export function PlatformStaffManager() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [professionalTitle, setProfessionalTitle] = useState("");
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({});
  const [departments, setDepartments] = useState<Staff["departments"]>(["support"]);
  const [sending, setSending] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const staff = useQuery({
    queryKey: ["platform-staff"],
    queryFn: async () => {
      const { data, error } = await db.rpc("admin_list_platform_staff_directory");
      if (error) throw error;
      return (data ?? []) as Staff[];
    },
  });
  const hierarchy = useQuery({ queryKey: ["platform-department-hierarchy"], queryFn: async () => { const { data, error } = await db.from("platform_departments").select("code,name,parent_name,head_user_id,sla_hours").eq("active", true).order("name"); if (error) throw error; return (data ?? []) as DepartmentHierarchy[]; } });\n  const invitations = useQuery({
    queryKey: ["platform-staff-invitations"],
    queryFn: async () => {
      const { data, error } = await db.rpc("admin_list_platform_staff_invitations");
      if (error) throw error;
      return (data ?? []) as PendingInvitation[];
    },
  });
  async function invite() {
    if (!email.trim() || !name.trim()) return toast.error("Renseignez le nom complet et l’adresse e-mail.");
    setSending(true);
    try {
      const { data, error } = await db.functions.invoke("invite-platform-staff", { body: { email: email.trim(), displayName: name.trim(), departments, professionalTitle: professionalTitle.trim() } });
      if (error) throw error;
      if (data?.error) {
        const labels: Record<string, string> = {
          invalid_email: "Adresse e-mail invalide.", invalid_name: "Le nom doit contenir au moins 2 caractères.",
          invalid_department: "Choisissez un département valide.", user_already_exists: "Ce compte existe déjà. Réessayez : il sera ajouté à l’équipe sans créer un second compte.", user_exists_contact_support: "Le compte existe mais n’a pas pu être retrouvé automatiquement. Vérifiez l’adresse e-mail et réessayez, ou contactez le support.", existing_user_lookup_failed: "Impossible de vérifier le compte existant pour le moment. Réessayez dans quelques instants.", invite_delivery_failed: "L’invitation ElooGo n’a pas pu être envoyée par e-mail. Vérifiez la configuration Resend puis réessayez.", invitation_store_failed: "Impossible d’enregistrer l’invitation sécurisée. Réessayez.", server_configuration_error: "Le service d’e-mail ElooGo n’est pas configuré. Contactez le support technique.", staff_setup_failed: "Le compte n’a pas pu être ajouté à l’équipe. Contactez le support technique.",
          forbidden: "Seul le Super Admin peut recruter un collaborateur.", not_authenticated: "Votre session a expiré. Reconnectez-vous.",
        };
        throw new Error(labels[data.error] ?? "L’invitation n’a pas pu être envoyée.");
      }
      setEmail(""); setName(""); setProfessionalTitle(""); setDepartments(["support"]);
      toast.success("Invitation ElooGo envoyée. Les accès seront activés après vérification de l’adresse e-mail.");
      await Promise.all([qc.invalidateQueries({ queryKey: ["platform-staff"] }), qc.invalidateQueries({ queryKey: ["platform-staff-invitations"] })]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : friendlyError(error));
    } finally { setSending(false); }
  }
  async function setDepartmentHead(department: DepartmentHierarchy, headId: string) {\n    try {\n      const { error } = await db.rpc("admin_set_platform_department_head", { p_department: department.code, p_head: headId || null, p_sla_hours: null });\n      if (error) throw error;\n      toast.success(headId ? "Responsable de département désigné." : "Responsable de département retiré.");\n      await qc.invalidateQueries({ queryKey: ["platform-department-hierarchy"] });\n    } catch (error) { toast.error(friendlyError(error)); }\n  }\n  async function saveProfessionalTitle(item: Staff) {
    const title = (titleDrafts[item.user_id] ?? item.professional_title ?? "").trim();
    try {
      const { error } = await db.rpc("admin_update_platform_staff_title", { p_user: item.user_id, p_title: title });
      if (error) throw error;
      toast.success("Titre professionnel enregistré.");
      await qc.invalidateQueries({ queryKey: ["platform-staff"] });
      await qc.invalidateQueries({ queryKey: ["platform-support-agents"] });
    } catch (error) {
      toast.error(friendlyError(error));
    }
  }
  async function cleanupTestAgents() {
    if (!window.confirm("Confirmer le nettoyage des invitations de test créées par votre compte Super Admin et des comptes associés ? Les comptes liés à un espace d’entreprise seront protégés.")) return;
    setCleaning(true);
    try {
      const { data, error } = await db.functions.invoke("cleanup-platform-staff-tests", { body: {} });
      if (error) throw error;
      if (data?.error) throw new Error("Le nettoyage n’a pas pu être terminé.");
      toast.success(`Nettoyage terminé : ${data?.accountsDeleted ?? 0} compte(s) traité(s), ${data?.invitationsRemoved ?? 0} invitation(s) retirée(s).`);
      if ((data?.protectedAccounts ?? 0) > 0) toast.warning(`${data.protectedAccounts} compte(s) conservé(s) par sécurité.`);
      await qc.invalidateQueries({ queryKey: ["platform-staff"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : friendlyError(error));
    } finally {
      setCleaning(false);
    }
  }

  async function update(item: Staff, patch: Partial<Pick<Staff, "department" | "departments" | "active">>) {
    const nextDepartments = patch.departments ?? (patch.department ? [patch.department] : item.departments ?? [item.department]);
    try {
      const { error } = await db.rpc("admin_update_platform_staff_multi", {
        p_user: item.user_id, p_departments: nextDepartments, p_active: patch.active ?? item.active,
      });
      if (error) throw error;
    } catch (error) {
      toast.error(friendlyError(error));
      await qc.invalidateQueries({ queryKey: ["platform-staff"] });
      return;
    }
    toast.success(patch.active === false ? "Accès désactivé." : patch.active === true ? "Accès réactivé." : "Départements mis à jour.");
    await qc.invalidateQueries({ queryKey: ["platform-staff"] });
  }
  async function remove(item: Staff) {
    if (!window.confirm(`Retirer ${item.display_name} de l’équipe ElooGo ? Ses données et son compte ne seront pas supprimés.`)) return;
    try {
      const { error } = await db.rpc("admin_remove_platform_staff", { p_user: item.user_id });
      if (error) throw error;
      toast.success("Collaborateur retiré de l’équipe ElooGo.");
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      await qc.invalidateQueries({ queryKey: ["platform-staff"] });
    }
  }

  return <div className="space-y-5">
    <section className="border-y py-5 sm:py-6">
      <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><MailPlus className="h-5 w-5" /></div><div><h2 className="text-lg font-semibold">Recruter un collaborateur</h2><p className="mt-1 text-sm text-muted-foreground">Une invitation sécurisée est envoyée par e-mail. Chaque département donne accès uniquement à ses outils métier autorisés.</p></div></div>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium">Nom complet<Input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Ex. Aïcha Mensah" maxLength={120}/></label>
        <label className="space-y-1.5 text-sm font-medium">Adresse e-mail professionnelle<Input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="prenom@entreprise.com" maxLength={254}/></label>
        <label className="space-y-1.5 text-sm font-medium">Titre professionnel dans l’équipe<Input value={professionalTitle} onChange={e=>setProfessionalTitle(e.target.value)} placeholder="Ex. Spécialiste technique" maxLength={120}/></label>
        <fieldset className="space-y-2 text-sm font-medium"><legend>Départements (cumulables)</legend>{Object.entries(DEPARTMENTS).map(([key, item])=><label key={key} className="flex items-center gap-2 font-normal"><input type="checkbox" checked={departments.includes(key as Staff["department"])} onChange={e=>setDepartments(old=>e.target.checked?[...old,key as Staff["department"]]:old.filter(d=>d!==key))}/>{item.label}</label>)}{departments.length===0&&<p className="text-xs text-destructive">Sélectionnez au moins un département.</p>}</fieldset>
        <div className="border-l-2 border-primary pl-3 py-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Accès attribué</p><p className="mt-1 flex items-center gap-2 text-sm font-medium"><ShieldCheck className="h-4 w-4"/>{departments.map(d=>DEPARTMENTS[d].access).join(" · ") || "Aucun accès sélectionné"}</p><p className="mt-1 text-xs text-muted-foreground">Aucun accès au Super Admin n’est accordé. Les spécialistes Technique & produit peuvent recevoir et traiter les dossiers techniques, sans accès aux réglages financiers.</p></div>
      </div>
      <div className="mt-4 flex justify-end"><Button onClick={()=>void invite()} disabled={sending || !email.trim() || !name.trim() || departments.length===0}>{sending ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin"/> : <MailPlus className="mr-2 h-4 w-4"/>}Envoyer l’invitation</Button></div>
    </section>

    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="border-b p-4 sm:p-5"><h2 className="font-semibold">Responsables et hiérarchie des départements</h2><p className="mt-1 text-xs text-muted-foreground">Désignez un responsable parmi les collaborateurs actifs du département. Il pourra valider les dossiers soumis à approbation.</p></div>
      {hierarchy.isLoading ? <div className="grid min-h-20 place-items-center"><LoaderCircle className="h-5 w-5 animate-spin"/></div> : hierarchy.isError ? <p className="p-4 text-sm text-destructive">Impossible de charger la hiérarchie des départements.</p> : <div className="divide-y">{(hierarchy.data ?? []).map(dept => { const eligible = (staff.data ?? []).filter(person => person.active && Boolean(person.last_sign_in_at) && (person.departments ?? [person.department]).includes(dept.code)); return <div key={dept.code} className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,320px)] sm:items-center"><div className="min-w-0"><p className="font-medium">{dept.name}</p><p className="text-xs text-muted-foreground">{dept.parent_name ?? "Direction générale"} · SLA {dept.sla_hours} h</p></div><select aria-label={"Responsable — "+dept.name} className="h-10 min-w-0 rounded-md border bg-background px-3 text-sm" value={dept.head_user_id ?? ""} onChange={e=>void setDepartmentHead(dept,e.target.value)}><option value="">Aucun responsable désigné</option>{eligible.map(person=><option key={person.user_id} value={person.user_id}>{person.display_name} · {person.email}</option>)}</select></div>; })}</div>}
    </section>

    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="border-b p-4 sm:p-5">
        <h2 className="font-semibold">Invitations en attente</h2>
        <p className="mt-1 text-xs text-muted-foreground">Les accès seront activés uniquement après acceptation et vérification de l’adresse e-mail.</p>
      </div>
      {invitations.isLoading ? <div className="grid min-h-20 place-items-center"><LoaderCircle className="h-5 w-5 animate-spin"/></div> :
        invitations.isError ? <p className="p-4 text-sm text-destructive">Impossible de charger les invitations.</p> :
        invitations.data?.length ? <div className="divide-y">{invitations.data.map(inv => <article key={inv.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><p className="break-all font-semibold">{inv.display_name}</p><p className="break-all text-sm text-muted-foreground">{inv.email}</p>
            <p className="mt-1 text-xs text-muted-foreground">{inv.email_title ? inv.email_title + " · " : ""}{inv.departments.map(d=>DEPARTMENTS[d]?.label ?? d).join(" · ")}</p></div>
          <div className="shrink-0 text-left text-xs text-muted-foreground sm:text-right"><p className="font-medium text-foreground">En attente d’acceptation</p><p>Expire le {dateLabel(inv.expires_at)}</p></div>
        </article>)}</div> :
        <p className="p-5 text-sm text-muted-foreground">Aucune invitation en attente.</p>}
    </section>

    <section className="overflow-hidden border-y">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:p-5"><div className="flex min-w-0 items-center gap-2"><Users className="h-5 w-5 shrink-0 text-primary"/><div className="min-w-0"><h2 className="font-semibold">Équipe ElooGo</h2><p className="text-xs text-muted-foreground">Accès nominatifs, révisables et révocables à tout moment.</p></div></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={()=>void cleanupTestAgents()} disabled={cleaning}>{cleaning ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin"/> : <UserX className="mr-2 h-4 w-4"/>}Nettoyer les agents de test</Button><Button variant="outline" size="sm" onClick={()=>{void staff.refetch();void invitations.refetch();}} disabled={staff.isFetching || invitations.isFetching}><RefreshCw className={"mr-2 h-4 w-4 "+(staff.isFetching || invitations.isFetching?"animate-spin":"")}/>Actualiser</Button></div></div>
      {staff.isError && <div role="alert" className="p-4 text-sm text-destructive">Impossible de charger l’équipe. Vérifiez vos droits puis réessayez.</div>}
      {staff.isLoading ? <div className="grid min-h-36 place-items-center"><LoaderCircle className="h-6 w-6 animate-spin"/></div> : <div className="divide-y">
        {(staff.data ?? []).map(item => { const DeptIcon=DEPARTMENTS[item.department]?.icon ?? ShieldCheck; return <article key={item.user_id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(190px,auto)] sm:items-center">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><DeptIcon className="h-4 w-4 shrink-0 text-primary"/><p className="break-all font-semibold">{item.display_name}</p><span className={"rounded-full px-2 py-0.5 text-[11px] font-semibold "+(item.active?"bg-emerald-500/10 text-emerald-700":"bg-muted text-muted-foreground")}>{item.active ? (item.last_sign_in_at ? "Accès actif" : "Invitation en attente") : "Accès désactivé"}</span></div><p className="mt-1 break-all text-sm text-muted-foreground">{item.email}</p><p className="mt-1 text-xs text-muted-foreground">{(item.departments ?? [item.department]).map(d=>DEPARTMENTS[d]?.label ?? d).join(" · ")} · Invité le {dateLabel(item.invited_at)} · Dernière connexion : {dateLabel(item.last_sign_in_at)}</p></div>
          <div className="flex flex-wrap items-center gap-2"><Input aria-label={"Titre professionnel de "+item.display_name} className="h-9 w-44" value={titleDrafts[item.user_id] ?? item.professional_title ?? ""} onChange={e=>setTitleDrafts(old=>({...old,[item.user_id]:e.target.value}))} placeholder="Titre professionnel" maxLength={120}/><Button size="icon" variant="outline" aria-label={"Enregistrer le titre de "+item.display_name} onClick={()=>void saveProfessionalTitle(item)}><Save className="h-4 w-4"/></Button><details className="relative"><summary className="cursor-pointer rounded-md border px-3 py-2 text-sm">Départements ({(item.departments ?? [item.department]).length})</summary><div className="absolute right-0 z-20 mt-1 min-w-56 space-y-2 rounded-lg border bg-background p-3 shadow-lg">{Object.entries(DEPARTMENTS).map(([key, dept])=><label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(item.departments ?? [item.department]).includes(key as Staff["department"])} onChange={e=>{const next=(item.departments ?? [item.department]).filter(d=>d!==key);if(e.target.checked)next.push(key as Staff["department"]);if(next.length)void update(item,{departments:next});else toast.error("Un collaborateur doit conserver au moins un département.");}}/>{dept.label}</label>)}</div></details><label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={item.active} onCheckedChange={active=>void update(item,{active})}/>Actif</label><Button size="icon" variant="outline" aria-label={"Retirer "+item.display_name+" de l’équipe"} onClick={()=>void remove(item)}><UserX className="h-4 w-4"/></Button></div>
        </article>; })}
        {!staff.data?.length && !staff.isError && <div className="p-10 text-center"><Users className="mx-auto h-8 w-8 text-muted-foreground/50"/><p className="mt-3 font-medium">Aucun collaborateur recruté pour le moment</p><p className="mt-1 text-sm text-muted-foreground">Les invitations envoyées apparaîtront ici.</p></div>}
      </div>}
    </section>
  </div>;
}
