import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useId, type ReactNode, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarRange, BookOpen, ClipboardList, FileText, Users, Wallet, BriefcaseBusiness, LibraryBig, Upload, GraduationCap, Plus, Printer, RefreshCw, ArrowRight, ShieldCheck } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { convertAcceptedSchoolAdmission, sendSchoolGuardianAccess, sendSchoolOverdueInvoiceReminders } from "@/lib/school.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/school")({
  head: () => ({ meta: [{ title: "Gestion scolaire — ElooGo" }, { name: "description", content: "Pilotage complet de votre établissement scolaire." }] }),
  component: SchoolManagementPage,
});

type Row = Record<string, any>;
type Choice = { value: string; label: string };
type FieldConfig = { key: string; label: string; type?: "text"|"email"|"number"|"date"|"select"|"textarea"; required?: boolean; options?: Choice[]; placeholder?: string; min?: number; step?: number };
const tabs = [
  { id:"years", label:"Année scolaire", icon:CalendarRange },
  { id:"teaching", label:"Enseignement", icon:BookOpen },
  { id:"exams", label:"Examens & notes", icon:ClipboardList },
  { id:"reports", label:"Bulletins", icon:FileText },
  { id:"admissions", label:"Admissions", icon:GraduationCap },
  { id:"finance", label:"Scolarité", icon:Wallet },
  { id:"families", label:"Parents", icon:Users },
  { id:"staff", label:"Personnel", icon:BriefcaseBusiness },
  { id:"campus", label:"Vie scolaire", icon:LibraryBig },
  { id:"imports", label:"Import de données", icon:Upload },
] as const;

function useSchoolRows(table: string, tenantId: string, enabled = true) {
  return useQuery({
    queryKey: ["school-suite", tenantId, table],
    enabled: Boolean(tenantId) && enabled,
    queryFn: async () => {
      const { data, error } = await (db as any).from(table).select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(250);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
}
function useSchoolRecords(kind: string, tenantId: string, enabled = true) {
  return useQuery({
    queryKey: ["school-records", tenantId, kind],
    enabled: Boolean(tenantId) && enabled,
    queryFn: async () => {
      const { data, error } = await db.from("records").select("id,title,status,data,amount,starts_at,created_at")
        .eq("tenant_id", tenantId).eq("kind", kind).order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });
}
function SelectBox({ value, onChange, options, placeholder="Sélectionner", required=false, id }: {value:string;onChange:(v:string)=>void;options:Choice[];placeholder?:string;required?:boolean;id?:string}) {
  return <select id={id} required={required} value={value} onChange={e=>onChange(e.target.value)} className="h-10 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
    <option value="">{placeholder}</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
  </select>;
}
function ResourceForm({ fields, onSubmit, submitLabel="Enregistrer", compact=false }: {fields:FieldConfig[];onSubmit:(values:Row)=>Promise<void>;submitLabel?:string;compact?:boolean}) {
  const [values,setValues]=useState<Row>({});
  const [busy,setBusy]=useState(false);
  const formId=useId();
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true);
    try { await onSubmit(values); setValues({}); } catch(e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-3">
    <div className={compact?"grid grid-cols-1 gap-3 sm:grid-cols-2":"grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
      {fields.map(field=>{const fieldId=formId+"-"+field.key;return <div key={field.key} className="min-w-0 space-y-1.5">
        <Label htmlFor={fieldId}>{field.label}{field.required?" *":""}</Label>
        {field.type==="textarea"
          ? <Textarea id={fieldId} required={field.required} value={values[field.key]??""} onChange={e=>setValues(v=>({...v,[field.key]:e.target.value}))} rows={2} className="min-h-20 resize-y"/>
          : field.type==="select"
            ? <SelectBox id={fieldId} required={field.required} value={String(values[field.key]??"")} onChange={v=>setValues(x=>({...x,[field.key]:v}))} options={field.options??[]}/>
            : <Input id={fieldId} type={field.type??"text"} required={field.required} min={field.min} step={field.step} placeholder={field.placeholder} value={values[field.key]??""} onChange={e=>setValues(v=>({...v,[field.key]:e.target.value}))} className="min-w-0"/>}
      </div>})}
    </div>
    <Button type="submit" disabled={busy} className="w-full rounded-xl sm:w-auto"><Plus className="mr-2 h-4 w-4"/>{busy?"Enregistrement…":submitLabel}</Button>
  </form>;
}
function Panel({title,description,children,aside}:{title:string;description?:string;children:ReactNode;aside?:ReactNode}) {
  return <section className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><h2 className="text-base font-semibold">{title}</h2>{description&&<p className="mt-1 text-sm text-muted-foreground">{description}</p>}</div>{aside}</div>{children}
  </section>;
}
function Empty({text}:{text:string}) { return <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">{text}</p>; }
function Rows({rows,render}:{rows:Row[];render:(row:Row)=>ReactNode}) {
  if (!rows.length) return <Empty text="Aucune donnée pour le moment." />;
  return <div className="grid min-w-0 grid-cols-1 gap-2 md:grid-cols-2">{rows.map(row=><div key={row.id} className="min-w-0 rounded-xl border bg-background p-3">{render(row)}</div>)}</div>;
}
function fmt(value:unknown,currency="XOF") { return new Intl.NumberFormat("fr-FR",{style:"currency",currency,maximumFractionDigits:0}).format(Number(value??0)); }

function SchoolManagementPage() {
  const { tenant, can } = useTenant();
  const qc=useQueryClient();
  const schoolAdmin=can("school.manage");
  const financeAllowed=can("billing.manage")||schoolAdmin;
  const hrAllowed=can("team.manage");
  const teacherAllowed=can("rec.grade")&&!schoolAdmin;
  const visibleTabs=tabs.filter(t=>{
    if(t.id==="finance") return financeAllowed;
    if(t.id==="staff") return hrAllowed;
    if(schoolAdmin) return true;
    return teacherAllowed && ["teaching","exams","reports"].includes(t.id);
  });
  const [tab,setTab]=useState<string>(schoolAdmin?"years":teacherAllowed?"teaching":"years");
  const [yearId,setYearId]=useState("");
  const [periodId,setPeriodId]=useState("");
  const [examId,setExamId]=useState("");
  const [reportClassId,setReportClassId]=useState("");
  const years=useSchoolRows("school_academic_years",tenant.id,tab==="years"||tab==="teaching"||tab==="exams"||tab==="reports");
  const periods=useSchoolRows("school_periods",tenant.id,tab==="years"||tab==="exams"||tab==="reports");
  const subjects=useSchoolRows("school_subjects",tenant.id,tab==="teaching"||tab==="exams");
  const classSubjects=useSchoolRows("school_class_subjects",tenant.id,tab==="teaching");
  const exams=useSchoolRows("school_exams",tenant.id,tab==="exams"||tab==="reports");
  const grades=useSchoolRows("school_grades",tenant.id,tab==="exams"||tab==="reports");
  const reports=useSchoolRows("school_report_cards",tenant.id,tab==="reports");
  const admissions=useSchoolRecords("admission",tenant.id,tab==="admissions");
  const students=useSchoolRecords("student",tenant.id,["teaching","exams","reports","finance","families","campus","imports"].includes(tab));
  const classes=useSchoolRecords("class",tenant.id,["teaching","exams","reports","admissions","imports"].includes(tab));
  const staff=useSchoolRecords("staff",tenant.id,["teaching","staff","imports"].includes(tab));
  const invoices=useSchoolRows("school_invoices",tenant.id,tab==="finance"&&financeAllowed);
  const payments=useSchoolRows("school_payments",tenant.id,tab==="finance"&&financeAllowed);
  const guardians=useSchoolRows("school_guardians",tenant.id,tab==="families");
  const contracts=useSchoolRows("school_staff_contracts",tenant.id,tab==="staff"&&hrAllowed);
  const leave=useSchoolRows("school_leave_requests",tenant.id,tab==="staff"&&hrAllowed);
  const staffAttendance=useSchoolRows("school_staff_attendance",tenant.id,tab==="staff"&&hrAllowed);
  const libraryLoans=useSchoolRows("school_library_loans",tenant.id,tab==="campus");
  const transportAssignments=useSchoolRows("school_transport_assignments",tenant.id,tab==="campus");
  const cafeteriaOrders=useSchoolRows("school_cafeteria_orders",tenant.id,tab==="campus");
  const payroll=useSchoolRows("school_payroll_runs",tenant.id,tab==="staff"&&hrAllowed);
  const payrollItems=useSchoolRows("school_payroll_items",tenant.id,tab==="staff"&&hrAllowed);
  const discipline=useSchoolRows("school_discipline_events",tenant.id,tab==="campus");
  const books=useSchoolRows("school_library_books",tenant.id,tab==="campus");
  const routes=useSchoolRows("school_transport_routes",tenant.id,tab==="campus");
  const cafeteria=useSchoolRows("school_cafeteria_plans",tenant.id,tab==="campus");
  const documents=useSchoolRows("school_documents",tenant.id,tab==="campus");
  const imports=useSchoolRows("school_import_batches",tenant.id,tab==="imports");

  useEffect(()=>{ if(schoolAdmin) void (db as any).rpc("school_close_expired_years",{p_tenant:tenant.id}).then((r:any)=>{if(!r.error) void qc.invalidateQueries({queryKey:["school-suite",tenant.id,"school_academic_years"]});}); },[schoolAdmin,tenant.id,qc]);
  useEffect(()=>{ if(!yearId&&years.data?.length) setYearId(years.data.find(y=>y.status==="active")?.id??years.data[0].id); },[years.data,yearId]);
  useEffect(()=>{ const list=(periods.data??[]).filter(p=>p.academic_year_id===yearId); if(!list.some(p=>p.id===periodId)) setPeriodId(list[0]?.id??""); },[periods.data,yearId,periodId]);
  useEffect(()=>{ if(!examId&&exams.data?.length) setExamId(exams.data[0].id); },[exams.data,examId]);

  const invalidate=(...tables:string[])=>tables.forEach(t=>void qc.invalidateQueries({queryKey:["school-suite",tenant.id,t]}));
  async function insertRow(table:string,values:Row) {
    const {error}=await (db as any).from(table).insert({...values,tenant_id:tenant.id});
    if(error) throw error;
    invalidate(table); toast.success("Enregistrement effectué.");
  }
  const classOptions=(classes.data??[]).map(r=>({value:r.id,label:r.title}));
  const studentOptions=(students.data??[]).map(r=>({value:r.id,label:r.title+" · "+String(r.data?.matricule??"")}));
  const staffOptions=(staff.data??[]).map(r=>({value:r.id,label:r.title}));
  const subjectOptions=(subjects.data??[]).map(r=>({value:r.id,label:r.name}));
  const yearOptions=(years.data??[]).map(r=>({value:r.id,label:r.name}));
  const periodOptions=(periods.data??[]).filter(p=>p.academic_year_id===yearId).map(r=>({value:r.id,label:r.name}));
  const examOptions=(exams.data??[]).map(r=>({value:r.id,label:r.title+" · "+(r.exam_date??"")}));
  const activeExam=exams.data?.find(e=>e.id===examId);
  const examStudents=(students.data??[]).filter(s=>activeExam&&String(s.data?.class??"")===activeExam.class_id&&s.status!=="sorti");
  const examGrades=(grades.data??[]).filter(g=>g.exam_id===examId);

  async function activateYear(id:string) {
    const {error}=await (db as any).rpc("school_activate_academic_year",{p_tenant:tenant.id,p_year:id});
    if(error) return toast.error(friendlyError(error));
    invalidate("school_academic_years"); toast.success("Année scolaire activée.");
  }
  async function closeYear(id:string) {
    const {error}=await (db as any).rpc("school_close_academic_year",{p_tenant:tenant.id,p_year:id});
    if(error) return toast.error(friendlyError(error));
    invalidate("school_academic_years","school_periods"); toast.success("Année scolaire clôturée.");
  }

  useEffect(()=>{
    if(tab!=="admissions"||!admissions.data||!classes.data)return;
    const pending=admissions.data.filter(a=>a.status==="accepté"&&!a.data?.student_id&&
      String(a.data?.parent_email??a.data?.email??"").includes("@")&&
      (classes.data??[]).some(c=>c.title.toLowerCase()===String(a.data?.requested_class??"").toLowerCase()));
    for(const admission of pending.slice(0,10)) void convertAdmission(admission);
  },[tab,admissions.data,classes.data]);

  useEffect(()=>{
    if(tab!=="finance"||!financeAllowed)return;
    let active=true;
    void (async()=>{
      const {data:session}=await supabase.auth.getSession();const token=session.session?.access_token;
      if(!token)return;
      const result=await sendSchoolOverdueInvoiceReminders({data:{accessToken:token,tenantId:tenant.id}});
      if(active&&result.sent>0)toast.success(result.sent+" rappel(s) de scolarité envoyé(s) automatiquement.");
    })().catch(()=>{});
    return()=>{active=false;};
  },[tab,financeAllowed,tenant.id]);
  async function convertAdmission(row:Row) {
    if(row.status!=="accepté") return toast.error("La demande doit d’abord être acceptée.");
    const parentEmail=String(row.data?.parent_email??row.data?.email??"").trim().toLowerCase();
    if(!parentEmail) return toast.error("Ajoutez l’adresse e-mail du responsable avant la conversion.");
    const matchedClass=(classes.data??[]).find(c=>c.title.toLowerCase()===String(row.data?.requested_class??"").toLowerCase());
    if(!matchedClass) return toast.error("Créez ou sélectionnez d’abord la classe demandée dans le module Classes.");
    const {data:session}=await supabase.auth.getSession();
    const token=session.session?.access_token;
    if(!token) return toast.error("Votre session a expiré. Reconnectez-vous.");
    const {data:matricule,error:matriculeError}=await (db as any).rpc("school_next_matricule",{p_tenant:tenant.id});
    if(matriculeError||!matricule) return toast.error(friendlyError(matriculeError??new Error("Matricule indisponible")));
    try {
      const result=await convertAcceptedSchoolAdmission({data:{accessToken:token,tenantId:tenant.id,admissionId:row.id,classId:matchedClass.id,matricule,slug:tenant.slug}});
      if(!result.ok) return toast.error("Conversion impossible : "+result.reason);
      const familyCode=crypto.randomUUID().replace(/-/g,"").slice(0,12).toUpperCase();
      const {data:guardianId,error:guardianError}=await (db as any).rpc("school_create_guardian",{
        p_tenant:tenant.id,p_student:result.studentId,p_full_name:String(row.data?.parent??"Responsable légal"),
        p_email:parentEmail,p_phone:String(row.data?.phone??""),p_relationship:"Responsable légal",p_code:familyCode,
      });
      if(!guardianError&&guardianId) {
        const mailed=await sendSchoolGuardianAccess({data:{accessToken:token,tenantId:tenant.id,guardianId,code:familyCode,slug:tenant.slug}});
        toast.success(mailed.ok?"Dossier élève créé et accès famille envoyé.":"Dossier créé. L’envoi du code famille a échoué ; renvoyez-le depuis Parents.");
      } else toast.warning("Dossier créé, mais le compte famille reste à configurer.");
      invalidate("school_guardians"); void qc.invalidateQueries({queryKey:["school-records",tenant.id,"student"]}); void qc.invalidateQueries({queryKey:["school-records",tenant.id,"admission"]});
    } catch(e) { toast.error(friendlyError(e)); }
  }

  return <div className="mx-auto w-full min-w-0 max-w-7xl space-y-5 overflow-x-clip">
    <style>{`@media print { body * { visibility:hidden !important; } .school-print-area,.school-print-area * { visibility:visible !important; } .school-print-area { position:absolute; inset:0; width:100%; padding:18px; } }`}</style>
    <header className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">ElooGo · Éducation</p><h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Gestion scolaire</h1><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Un espace central pour l’année scolaire, les apprentissages, les familles, les finances et la vie de l’établissement.</p></div>
      <div className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 text-primary"/>Données privées de cet établissement</div>
    </header>
    <div className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Modules scolaires">
      {visibleTabs.map(t=><button key={t.id} role="tab" aria-selected={tab===t.id} onClick={()=>setTab(t.id)} className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${tab===t.id?"border-primary bg-primary text-primary-foreground":"bg-card text-muted-foreground hover:bg-muted"}`}><t.icon className="h-4 w-4"/>{t.label}</button>)}
    </div>

    {tab==="years"&&<div className="grid min-w-0 gap-4 xl:grid-cols-[.85fr_1.15fr]">
      <Panel title="Créer une année scolaire" description="Exemple : 2026–2027. Une seule année peut être active à la fois.">
        <ResourceForm fields={[{key:"name",label:"Nom de l’année",required:true,placeholder:"2026–2027"},{key:"starts_on",label:"Date de début",type:"date",required:true},{key:"ends_on",label:"Date de fin",type:"date",required:true}]} onSubmit={async v=>{if(v.ends_on<=v.starts_on)throw new Error("La date de fin doit être après la date de début.");await insertRow("school_academic_years",{...v,status:"planned"});}}/>
      </Panel>
      <Panel title="Années et périodes" description="Les périodes peuvent être organisées en semestres, trimestres ou tranches personnalisées.">
        <div className="space-y-3"><Rows rows={years.data??[]} render={y=><div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold">{y.name}</p><p className="text-xs text-muted-foreground">{y.starts_on} → {y.ends_on} · {y.status==="active"?"En cours":y.status==="closed"?"Clôturée":"À venir"}</p></div><div className="flex flex-wrap gap-2">{y.status!=="active"&&y.status!=="closed"&&<Button size="sm" onClick={()=>void activateYear(y.id)}>Activer</Button>}{y.status!=="closed"&&<Button size="sm" variant="outline" onClick={()=>void closeYear(y.id)}>Clôturer</Button>}</div></div>}/></div>
        <div className="border-t pt-4"><h3 className="mb-3 text-sm font-semibold">Ajouter une période</h3><ResourceForm compact fields={[{key:"academic_year_id",label:"Année",type:"select",required:true,options:yearOptions},{key:"name",label:"Nom",required:true,placeholder:"Trimestre 1"},{key:"period_type",label:"Type",type:"select",required:true,options:["semester","trimester","term","quarter"].map(x=>({value:x,label:({semester:"Semestre",trimester:"Trimestre",term:"Période",quarter:"Quart"} as any)[x]}))},{key:"starts_on",label:"Début",type:"date",required:true},{key:"ends_on",label:"Fin",type:"date",required:true}]} onSubmit={async v=>{if(v.ends_on<v.starts_on)throw new Error("Période invalide.");await insertRow("school_periods",{...v,status:"planned"});}}/></div>
        <div className="space-y-2">{(periods.data??[]).map(p=><div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm"><span className="font-medium">{p.name}</span><span className="text-xs text-muted-foreground">{p.starts_on} → {p.ends_on} · {p.status}</span></div>)}</div>
      </Panel>
    </div>}

    {tab==="teaching"&&<div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Panel title="Matières et coefficients" description="Définissez le référentiel de matières et leur coefficient par défaut.">
        {schoolAdmin&&<ResourceForm fields={[{key:"name",label:"Matière",required:true},{key:"code",label:"Code",placeholder:"MATH"},{key:"category",label:"Catégorie"},{key:"default_coefficient",label:"Coefficient par défaut",type:"number",required:true,min:.01,step:.25}]} onSubmit={async v=>insertRow("school_subjects",{...v,default_coefficient:Number(v.default_coefficient||1),is_active:true})}/>}
        <Rows rows={subjects.data??[]} render={s=><div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{s.name}</p><p className="text-xs text-muted-foreground">{s.code||"Sans code"} · Coefficient {s.default_coefficient}</p></div><span className="rounded-full bg-muted px-2 py-1 text-xs">{s.is_active?"Active":"Inactive"}</span></div>}/>
      </Panel>
      <Panel title="Affecter une matière à une classe" description="Associez un enseignant, un coefficient et le volume horaire pour l’année choisie.">
        {schoolAdmin&&<ResourceForm fields={[{key:"academic_year_id",label:"Année scolaire",type:"select",required:true,options:yearOptions},{key:"class_id",label:"Classe",type:"select",required:true,options:classOptions},{key:"subject_id",label:"Matière",type:"select",required:true,options:subjectOptions},{key:"teacher_id",label:"Enseignant",type:"select",options:staffOptions},{key:"coefficient",label:"Coefficient",type:"number",required:true,min:.01,step:.25},{key:"weekly_hours",label:"Heures / semaine",type:"number",min:0,step:.5}]} onSubmit={async v=>insertRow("school_class_subjects",{...v,coefficient:Number(v.coefficient||1),weekly_hours:v.weekly_hours?Number(v.weekly_hours):null,teacher_id:v.teacher_id||null})}/>}
        <Rows rows={classSubjects.data??[]} render={a=><p className="text-sm"><b>{classOptions.find(x=>x.value===a.class_id)?.label??"Classe"}</b> · {subjectOptions.find(x=>x.value===a.subject_id)?.label??"Matière"}<span className="block text-xs text-muted-foreground">Coefficient {a.coefficient} · {staffOptions.find(x=>x.value===a.teacher_id)?.label??"Enseignant non affecté"}</span></p>}/>
      </Panel>
    </div>}

    {tab==="exams"&&<div className="space-y-4">
      <Panel title="Programmer un examen" description="Planifiez les évaluations par année, période, classe et matière.">
        {schoolAdmin&&<ResourceForm fields={[{key:"academic_year_id",label:"Année",type:"select",required:true,options:yearOptions},{key:"period_id",label:"Période",type:"select",required:true,options:periodOptions},{key:"class_id",label:"Classe",type:"select",required:true,options:classOptions},{key:"subject_id",label:"Matière",type:"select",required:true,options:subjectOptions},{key:"teacher_id",label:"Enseignant",type:"select",options:staffOptions},{key:"title",label:"Intitulé",required:true,placeholder:"Devoir surveillé 1"},{key:"exam_type",label:"Type",type:"select",required:true,options:["devoir","composition","examen","oral","pratique","projet","autre"].map(x=>({value:x,label:x}))},{key:"exam_date",label:"Date",type:"date",required:true},{key:"max_score",label:"Note maximale",type:"number",required:true,min:.01,step:.25}]} onSubmit={async v=>insertRow("school_exams",{...v,max_score:Number(v.max_score||20),teacher_id:v.teacher_id||null,status:"planned"})}/>}
        <div className="mt-4 border-t pt-4"><h3 className="mb-3 text-sm font-semibold">Calendrier des évaluations</h3><Rows rows={(exams.data??[]).slice().sort((a,b)=>String(a.exam_date).localeCompare(String(b.exam_date)))} render={e=><div className="flex items-center justify-between gap-2"><div className="min-w-0"><b>{e.title}</b><p className="text-xs text-muted-foreground">{e.exam_date} · {classOptions.find(x=>x.value===e.class_id)?.label??"Classe"} · {subjectOptions.find(x=>x.value===e.subject_id)?.label??"Matière"}</p></div><Button size="sm" variant="outline" onClick={()=>setExamId(e.id)}>Notes</Button></div>}/></div>
      </Panel>
      <Panel title="Saisie et validation des notes" description="Enregistrez les notes par élève, puis validez la session avant de calculer les bulletins.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><div><Label>Session d’examen</Label><SelectBox value={examId} onChange={setExamId} options={examOptions}/></div><div className="flex items-end text-sm text-muted-foreground">{activeExam?activeExam.exam_date+" · "+(classOptions.find(c=>c.value===activeExam.class_id)?.label??"Classe"):"Sélectionnez une session"}</div></div>
        {activeExam&&<div className="space-y-3">
          <div className="flex flex-wrap gap-2"><span className="rounded-full bg-muted px-3 py-1 text-xs">{activeExam.status}</span><span className="rounded-full bg-muted px-3 py-1 text-xs">Sur {activeExam.max_score}</span><span className="rounded-full bg-muted px-3 py-1 text-xs">{examStudents.length} élèves</span></div>
          {examStudents.length===0?<Empty text="Aucun élève actif dans cette classe."/>:<div className="space-y-2">{examStudents.map(s=>{const grade=examGrades.find(g=>g.student_id===s.id);return <GradeEntry key={s.id} student={s} grade={grade} max={Number(activeExam.max_score)} onSave={async score=>{const {data:auth}=await supabase.auth.getUser();const {error}=await (db as any).from("school_grades").upsert({tenant_id:tenant.id,exam_id:activeExam.id,student_id:s.id,score,entered_by:auth.user?.id,status:"draft"},{onConflict:"tenant_id,exam_id,student_id"});if(error)throw error;invalidate("school_grades");}}/>})}</div>}
          {schoolAdmin&&<div className="flex flex-wrap gap-2"><Button onClick={async()=>{const {data:auth}=await supabase.auth.getUser();const {error}=await (db as any).from("school_grades").update({status:"validated",validated_by:auth.user?.id,validated_at:new Date().toISOString()}).eq("tenant_id",tenant.id).eq("exam_id",activeExam.id);if(error)return toast.error(friendlyError(error));const {error:examError}=await (db as any).from("school_exams").update({status:"validated",validated_by:auth.user?.id,validated_at:new Date().toISOString()}).eq("id",activeExam.id).eq("tenant_id",tenant.id);if(examError)return toast.error(friendlyError(examError));invalidate("school_grades","school_exams");toast.success("Notes validées.");}}>Valider les notes de la session</Button></div>}
        </div>}
      </Panel>
    </div>}

    {tab==="reports"&&<div className="space-y-4">
      {schoolAdmin&&<Panel title="Génération des bulletins" description="Les moyennes sont calculées sur 20 à partir des notes validées et des coefficients. Le classement est calculé dans la classe.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><div><Label>Année scolaire</Label><SelectBox value={yearId} onChange={setYearId} options={yearOptions}/></div><div><Label>Période</Label><SelectBox value={periodId} onChange={setPeriodId} options={periodOptions}/></div><div><Label>Classe</Label><SelectBox value={reportClassId} onChange={setReportClassId} options={classOptions}/></div></div>
        <div className="flex flex-wrap gap-2"><Button disabled={!periodId||!reportClassId} onClick={async()=>{const {data,error}=await (db as any).rpc("school_generate_report_cards",{p_tenant:tenant.id,p_period:periodId,p_class:reportClassId});if(error)return toast.error(friendlyError(error));invalidate("school_report_cards");toast.success(String(data?.generated??0)+" bulletin(s) calculé(s).");}}><RefreshCw className="mr-2 h-4 w-4"/>Calculer les moyennes et rangs</Button><Button variant="outline" onClick={()=>window.print()} disabled={!reports.data?.length}><Printer className="mr-2 h-4 w-4"/>Exporter / imprimer en PDF</Button></div>
      </Panel>}
      <div className="school-print-area rounded-2xl border bg-card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-bold">Bulletins scolaires</h2><p className="text-sm text-muted-foreground">{tenant.name} · {periodOptions.find(p=>p.value===periodId)?.label??""}</p></div><span className="text-xs text-muted-foreground">{(reports.data??[]).filter(r=>r.period_id===periodId).length} bulletin(s)</span></div>
        <Rows rows={(reports.data??[]).filter(r=>r.period_id===periodId&&(!reportClassId||students.data?.some(s=>s.id===r.student_id&&String(s.data?.class??"")===reportClassId)))} render={r=><><div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="font-semibold">{students.data?.find(s=>s.id===r.student_id)?.title??"Élève"}</p><p className="text-xs text-muted-foreground">Rang {r.rank} · {r.status}</p></div><p className="shrink-0 text-lg font-bold">{Number(r.average).toFixed(2)}/20</p></div><p className="mt-2 text-sm font-medium">{r.appreciation??""}</p><p className="text-xs text-muted-foreground">Absences : {r.attendance_summary?.absences??0} · Retards : {r.attendance_summary?.retards??0}</p><div className="mt-2 space-y-1">{(r.subject_results??[]).map((s:Row)=><div key={s.subject_id} className="flex justify-between gap-2 text-xs"><span>{s.subject}</span><span>{Number(s.average).toFixed(2)}/20 · coef. {s.coefficient}</span></div>)}</div>{schoolAdmin&&r.status!=="published"&&<Button size="sm" variant="outline" className="mt-3" onClick={async()=>{const {error}=await (db as any).from("school_report_cards").update({status:"published",published_at:new Date().toISOString()}).eq("id",r.id).eq("tenant_id",tenant.id);if(error)return toast.error(friendlyError(error));invalidate("school_report_cards");toast.success("Bulletin publié.");}}>Publier</Button>}</>}/>
      </div>
    </div>}

    {tab==="admissions"&&<div className="space-y-4">
      <Panel title="Suivi des pré-inscriptions" description="Une demande acceptée peut être convertie en dossier élève en un clic. Le matricule est attribué automatiquement et le compte famille est créé.">
        <Rows rows={admissions.data??[]} render={a=><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold">{a.title}</p><p className="text-xs text-muted-foreground">{a.data?.parent??"Responsable non renseigné"} · {a.data?.requested_class??"Classe à préciser"}</p><p className="mt-1 text-xs">{a.data?.parent_email??a.data?.email??"E-mail parent manquant"} · {a.status}</p>{a.data?.student_id&&<p className="mt-1 text-xs font-medium text-primary">Dossier créé · {a.data?.matricule}</p>}</div>{a.status==="accepté"&&!a.data?.student_id&&<Button size="sm" onClick={()=>void convertAdmission(a)}><ArrowRight className="mr-2 h-4 w-4"/>Créer le dossier élève</Button>}</div>}/>
      </Panel>
      <Panel title="Parcours de conversion" description="Le dossier conserve le lien vers la demande d’origine, ce qui permet de retrouver l’historique de l’admission.">
        <ol className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3"><li className="rounded-xl bg-muted/50 p-3"><b>1. Acceptation</b><p className="mt-1 text-muted-foreground">La demande est marquée « accepté ».</p></li><li className="rounded-xl bg-muted/50 p-3"><b>2. Dossier élève</b><p className="mt-1 text-muted-foreground">Matricule unique, classe et informations transférées sans ressaisie.</p></li><li className="rounded-xl bg-muted/50 p-3"><b>3. Famille</b><p className="mt-1 text-muted-foreground">Le compte famille est lié à l’élève et les accès sont envoyés par e-mail.</p></li></ol>
      </Panel>
    </div>}

    {tab==="finance"&&<div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Panel title="Émettre une facture de scolarité" description="Une facture peut être réglée en plusieurs versements. Le solde est recalculé côté base de données.">
        <ResourceForm fields={[{key:"student_id",label:"Élève",type:"select",required:true,options:studentOptions},{key:"description",label:"Libellé",required:true,placeholder:"Frais de scolarité — trimestre 1"},{key:"unit_price",label:"Montant",type:"number",required:true,min:.01,step:1},{key:"due_date",label:"Date limite",type:"date"},{key:"currency",label:"Devise",type:"select",required:true,options:[{value:"XOF",label:"FCFA (XOF)"},{value:"EUR",label:"Euro (EUR)"},{value:"USD",label:"Dollar (USD)"}]},{key:"notes",label:"Note",type:"textarea"}]} onSubmit={async v=>{const {data,error}=await (db as any).rpc("school_create_invoice",{p_tenant:tenant.id,p_student:v.student_id,p_due_date:v.due_date||null,p_currency:v.currency,p_lines:[{description:v.description,quantity:1,unit_price:Number(v.unit_price)}],p_notes:v.notes||null});if(error)throw error;invalidate("school_invoices");toast.success("Facture "+data.invoice_number+" créée.");}}/>
      </Panel>
      <Panel title="Encaisser un paiement partiel ou total" description="Chaque versement reçoit un numéro de reçu unique.">
        <ResourceForm fields={[{key:"invoice_id",label:"Facture",type:"select",required:true,options:(invoices.data??[]).filter(i=>!["paid","cancelled","draft"].includes(i.status)).map(i=>({value:i.id,label:i.invoice_number+" · Solde "+fmt(Number(i.total)-Number(i.paid_total),i.currency)}))},{key:"amount",label:"Montant reçu",type:"number",required:true,min:.01,step:1},{key:"method",label:"Mode de paiement",type:"select",required:true,options:[{value:"cash",label:"Espèces"},{value:"mobile_money",label:"Mobile Money"},{value:"bank_transfer",label:"Virement"},{value:"card",label:"Carte"},{value:"cheque",label:"Chèque"},{value:"other",label:"Autre"}]},{key:"reference",label:"Référence de transaction"},{key:"notes",label:"Note",type:"textarea"}]} onSubmit={async v=>{const {data,error}=await (db as any).rpc("school_record_payment",{p_tenant:tenant.id,p_invoice:v.invoice_id,p_amount:Number(v.amount),p_method:v.method,p_reference:v.reference||null,p_notes:v.notes||null});if(error)throw error;invalidate("school_invoices","school_payments");toast.success("Paiement enregistré · reçu "+data.receipt_number);}}/>
      </Panel>
      <Panel title="Factures et soldes" description="Suivez les montants dus, encaissés et les factures en retard.">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">Relances automatiques : les factures échues sont rappelées au responsable tous les 7 jours.</span><Button size="sm" variant="outline" onClick={async()=>{const {data:session}=await supabase.auth.getSession();const token=session.session?.access_token;if(!token)return toast.error("Session expirée.");const result=await sendSchoolOverdueInvoiceReminders({data:{accessToken:token,tenantId:tenant.id}});if(result.sent>0)toast.success(result.sent+" relance(s) envoyée(s).");else toast.info("Aucune relance à envoyer pour le moment.");}}>Relancer les impayés</Button></div>
        <Rows rows={invoices.data??[]} render={i=><><div className="flex justify-between gap-2"><div className="min-w-0"><b>{i.invoice_number}</b><p className="text-xs text-muted-foreground">{studentOptions.find(s=>s.value===i.student_id)?.label??"Élève"} · échéance {i.due_date??"—"}</p></div><span className="text-xs font-semibold">{i.status}</span></div><div className="mt-2 grid grid-cols-3 gap-2 text-xs"><div>Total <b className="block">{fmt(i.total,i.currency)}</b></div><div>Payé <b className="block">{fmt(i.paid_total,i.currency)}</b></div><div>Solde <b className="block">{fmt(Number(i.total)-Number(i.paid_total),i.currency)}</b></div></div></>}/>
      </Panel>
      <div className="school-print-area"><Panel title="Reçus de paiement" description="Historique des versements enregistrés.">
        <Rows rows={payments.data??[]} render={p=><><div className="flex items-center justify-between gap-2"><div><b>{p.payment_number}</b><p className="text-xs text-muted-foreground">{p.method} · {new Date(p.paid_at).toLocaleString("fr-FR")}</p></div><b>{fmt(p.amount,p.currency)}</b></div><Button size="sm" variant="outline" className="mt-2" onClick={()=>window.print()}><Printer className="mr-2 h-4 w-4"/>Imprimer le reçu</Button></>}/>
      </Panel></div>
    </div>}

    {tab==="families"&&<div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Panel title="Créer ou rattacher un responsable légal" description="Un même compte famille peut suivre plusieurs enfants de l’établissement. Un code familial est généré et envoyé par e-mail.">
        <ResourceForm fields={[{key:"student_id",label:"Enfant à rattacher",type:"select",required:true,options:studentOptions},{key:"full_name",label:"Nom du responsable",required:true},{key:"email",label:"E-mail",type:"email",required:true},{key:"phone",label:"Téléphone"},{key:"relationship",label:"Lien avec l’élève",type:"select",options:["Père","Mère","Tuteur","Tutrice","Autre"].map(x=>({value:x,label:x}))}]} onSubmit={async v=>{const code=crypto.randomUUID().replace(/-/g,"").slice(0,12).toUpperCase();const {data:guardianId,error}=await (db as any).rpc("school_create_guardian",{p_tenant:tenant.id,p_student:v.student_id,p_full_name:v.full_name,p_email:v.email,p_phone:v.phone||null,p_relationship:v.relationship||null,p_code:code});if(error)throw error;const {data:session}=await supabase.auth.getSession();const token=session.session?.access_token;if(!token)throw new Error("Session expirée.");const sent=await sendSchoolGuardianAccess({data:{accessToken:token,tenantId:tenant.id,guardianId,code,slug:tenant.slug}});if(!sent.ok)toast.warning("Responsable enregistré. L’e-mail d’accès n’a pas pu être envoyé.");else toast.success("Accès famille envoyé.");invalidate("school_guardians");}}/>
      </Panel>
      <Panel title="Comptes famille" description="Les responsables peuvent consulter les résultats publiés, les présences et les soldes de tous leurs enfants.">
        <Rows rows={guardians.data??[]} render={g=><div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="font-semibold">{g.full_name}</p><p className="text-xs text-muted-foreground">{g.email} · {g.phone??"Téléphone non renseigné"}</p></div><span className="rounded-full bg-muted px-2 py-1 text-xs">{g.auth_user_id?"Compte lié":"Code familial"}</span></div>}/>
        <div className="rounded-xl bg-muted/50 p-3 text-sm"><b>Portail famille</b><p className="mt-1 text-muted-foreground">Les parents se connectent avec leur e-mail et leur code familial à l’adresse :</p><p className="mt-2 break-all font-medium">https://eloogo.app/portail-famille/{tenant.slug}</p></div>
      </Panel>
    </div>}

    {tab==="staff"&&<div className="space-y-4">
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel title="Contrats et rémunération" description="Suivez les contrats du personnel et les éléments de rémunération.">
          <ResourceForm fields={[{key:"staff_id",label:"Personnel",type:"select",required:true,options:staffOptions},{key:"contract_type",label:"Type de contrat",type:"select",required:true,options:["permanent","fixed_term","part_time","hourly","internship","consultant","other"].map(x=>({value:x,label:x}))},{key:"job_title",label:"Fonction",required:true},{key:"starts_on",label:"Début",type:"date",required:true},{key:"ends_on",label:"Fin",type:"date"},{key:"salary",label:"Salaire de base",type:"number",required:true,min:0,step:1},{key:"currency",label:"Devise",type:"select",required:true,options:[{value:"XOF",label:"XOF"},{value:"EUR",label:"EUR"}]},{key:"notes",label:"Notes",type:"textarea"}]} onSubmit={async v=>insertRow("school_staff_contracts",{...v,salary:Number(v.salary),ends_on:v.ends_on||null})}/>
          <Rows rows={contracts.data??[]} render={c=><b>{staffOptions.find(s=>s.value===c.staff_id)?.label??"Personnel"} · {c.job_title}<span className="block text-xs font-normal text-muted-foreground">{c.contract_type} · {fmt(c.salary,c.currency)} · {c.status}</span></b>}/>
        </Panel>
        <Panel title="Présences du personnel" description="Suivez les présences, retards et absences de l’équipe.">
          <ResourceForm fields={[{key:"staff_id",label:"Personnel",type:"select",required:true,options:staffOptions},{key:"attendance_date",label:"Date",type:"date",required:true},{key:"status",label:"Statut",type:"select",required:true,options:[{value:"present",label:"Présent"},{value:"absent",label:"Absent"},{value:"late",label:"En retard"},{value:"authorized_absence",label:"Absence autorisée"},{value:"sick_leave",label:"Congé maladie"}]},{key:"minutes_late",label:"Minutes de retard",type:"number",min:0,step:1},{key:"note",label:"Note"}]} onSubmit={async v=>{const {data:auth}=await supabase.auth.getUser();await insertRow("school_staff_attendance",{...v,minutes_late:Number(v.minutes_late||0),recorded_by:auth.user?.id});}}/>
          <Rows rows={staffAttendance.data??[]} render={a=><div className="flex justify-between gap-2 text-sm"><span>{staffOptions.find(s=>s.value===a.staff_id)?.label??"Personnel"}<span className="block text-xs text-muted-foreground">{a.attendance_date}</span></span><b>{a.status}</b></div>}/>
        </Panel>
        <Panel title="Congés et absences du personnel" description="Soumettez et traitez les demandes de congé.">
          <ResourceForm fields={[{key:"staff_id",label:"Personnel",type:"select",required:true,options:staffOptions},{key:"leave_type",label:"Type",type:"select",required:true,options:["annual","sick","family","maternity","unpaid","other"].map(x=>({value:x,label:x}))},{key:"starts_on",label:"Début",type:"date",required:true},{key:"ends_on",label:"Fin",type:"date",required:true},{key:"reason",label:"Motif",type:"textarea"}]} onSubmit={async v=>insertRow("school_leave_requests",v)}/>
          <Rows rows={leave.data??[]} render={l=><><div className="flex items-center justify-between gap-2"><span>{staffOptions.find(s=>s.value===l.staff_id)?.label??"Personnel"} · {l.leave_type}<span className="block text-xs text-muted-foreground">{l.starts_on} → {l.ends_on}</span></span><span className="text-xs font-semibold">{l.status}</span></div>{l.status==="pending"&&<div className="mt-2 flex gap-2"><Button size="sm" onClick={async()=>{const {data:auth}=await supabase.auth.getUser();const {error}=await (db as any).from("school_leave_requests").update({status:"approved",reviewed_by:auth.user?.id,reviewed_at:new Date().toISOString()}).eq("id",l.id);if(error)return toast.error(friendlyError(error));invalidate("school_leave_requests");}}>Approuver</Button><Button size="sm" variant="outline" onClick={async()=>{const {error}=await (db as any).from("school_leave_requests").update({status:"rejected"}).eq("id",l.id);if(error)return toast.error(friendlyError(error));invalidate("school_leave_requests");}}>Refuser</Button></div>}</>}/>
        </Panel>
      </div>
      <Panel title="Préparer une paie" description="Créez une période de paie et ses lignes individuelles. Les montants nets sont calculés automatiquement.">
        <ResourceForm fields={[{key:"period_start",label:"Début de période",type:"date",required:true},{key:"period_end",label:"Fin de période",type:"date",required:true},{key:"currency",label:"Devise",type:"select",required:true,options:[{value:"XOF",label:"XOF"},{value:"EUR",label:"EUR"}]},{key:"staff_id",label:"Personnel",type:"select",required:true,options:staffOptions},{key:"base_salary",label:"Salaire de base",type:"number",required:true,min:0,step:1},{key:"bonuses",label:"Primes",type:"number",min:0,step:1},{key:"deductions",label:"Retenues",type:"number",min:0,step:1}]} onSubmit={async v=>{if(v.period_end<v.period_start)throw new Error("Période invalide.");let {data:run,error:runError}=await (db as any).from("school_payroll_runs").select("id,status").eq("tenant_id",tenant.id).eq("period_start",v.period_start).eq("period_end",v.period_end).maybeSingle();if(runError)throw runError;if(run&&run.status!=="draft")throw new Error("Cette paie est déjà approuvée ou clôturée.");if(!run){const created=await (db as any).from("school_payroll_runs").insert({tenant_id:tenant.id,period_start:v.period_start,period_end:v.period_end,currency:v.currency}).select("id").single();if(created.error)throw created.error;run=created.data;}const item=await (db as any).from("school_payroll_items").upsert({tenant_id:tenant.id,payroll_run_id:run.id,staff_id:v.staff_id,base_salary:Number(v.base_salary),bonuses:Number(v.bonuses||0),deductions:Number(v.deductions||0)},{onConflict:"tenant_id,payroll_run_id,staff_id"});if(item.error)throw item.error;const totals=await (db as any).from("school_payroll_items").select("net_amount").eq("tenant_id",tenant.id).eq("payroll_run_id",run.id);if(totals.error)throw totals.error;const total=(totals.data??[]).reduce((sum:any,row:any)=>sum+Number(row.net_amount||0),0);const updated=await (db as any).from("school_payroll_runs").update({total_amount:total}).eq("id",run.id).eq("tenant_id",tenant.id);if(updated.error)throw updated.error;invalidate("school_payroll_runs","school_payroll_items");toast.success("Ligne de paie enregistrée et total recalculé.");}}/>
        <Rows rows={payroll.data??[]} render={p=><><div className="flex items-center justify-between gap-2"><p className="font-semibold">{p.period_start} → {p.period_end}<span className="block text-xs font-normal text-muted-foreground">{p.status} · {fmt(p.total_amount,p.currency)}</span></p><div className="flex flex-wrap gap-1">{p.status==="draft"&&<Button size="sm" onClick={async()=>{const {data:auth}=await supabase.auth.getUser();const {error}=await (db as any).from("school_payroll_runs").update({status:"approved",approved_by:auth.user?.id,approved_at:new Date().toISOString()}).eq("id",p.id).eq("tenant_id",tenant.id);if(error)return toast.error(friendlyError(error));invalidate("school_payroll_runs");toast.success("Paie approuvée.");}}>Approuver</Button>}{p.status==="approved"&&<Button size="sm" onClick={async()=>{const {error}=await (db as any).from("school_payroll_items").update({status:"paid"}).eq("tenant_id",tenant.id).eq("payroll_run_id",p.id);if(error)return toast.error(friendlyError(error));const {error:runError}=await (db as any).from("school_payroll_runs").update({status:"paid"}).eq("id",p.id).eq("tenant_id",tenant.id);if(runError)return toast.error(friendlyError(runError));invalidate("school_payroll_runs","school_payroll_items");toast.success("Paie marquée comme réglée.");}}>Marquer payée</Button>}</div></div><div className="mt-2 space-y-1">{(payrollItems.data??[]).filter(i=>i.payroll_run_id===p.id).map(i=><div key={i.id} className="flex justify-between gap-2 border-t pt-1 text-xs"><span>{staffOptions.find(s=>s.value===i.staff_id)?.label??"Personnel"} · {i.status}</span><b>{fmt(i.net_amount,p.currency)}</b></div>)}</div></>}/>
      </Panel>
    </div>}

    {tab==="campus"&&<div className="space-y-4">
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel title="Discipline et vie scolaire" description="Consignez les incidents, avertissements, sanctions et félicitations.">
          <ResourceForm fields={[{key:"student_id",label:"Élève",type:"select",required:true,options:studentOptions},{key:"event_date",label:"Date",type:"date",required:true},{key:"category",label:"Catégorie",type:"select",required:true,options:["incident","warning","sanction","commendation","meeting","other"].map(x=>({value:x,label:x}))},{key:"severity",label:"Niveau",type:"select",required:true,options:["low","medium","high"].map(x=>({value:x,label:x}))},{key:"description",label:"Description",type:"textarea",required:true},{key:"action_taken",label:"Mesure prise",type:"textarea"}]} onSubmit={async v=>insertRow("school_discipline_events",v)}/>
          <Rows rows={discipline.data??[]} render={d=><b>{studentOptions.find(s=>s.value===d.student_id)?.label??"Élève"}<span className="block text-xs font-normal text-muted-foreground">{d.event_date} · {d.category} · {d.severity}</span><span className="mt-1 block text-sm font-normal">{d.description}</span></b>}/>
        </Panel>
        <Panel title="Bibliothèque" description="Catalogue, exemplaires disponibles et emprunts.">
          <ResourceForm fields={[{key:"title",label:"Titre du livre",required:true},{key:"author",label:"Auteur"},{key:"isbn",label:"ISBN"},{key:"category",label:"Catégorie"},{key:"total_copies",label:"Exemplaires",type:"number",required:true,min:0,step:1},{key:"shelf",label:"Rayon"}]} onSubmit={async v=>insertRow("school_library_books",{...v,total_copies:Number(v.total_copies),available_copies:Number(v.total_copies)})}/>
          <Rows rows={books.data??[]} render={b=><><b>{b.title}<span className="block text-xs font-normal text-muted-foreground">{b.author??"Auteur non renseigné"} · {b.available_copies}/{b.total_copies} disponibles</span></b><ResourceForm compact fields={[{key:"student_id",label:"Emprunteur",type:"select",required:true,options:studentOptions},{key:"due_at",label:"À rendre le",type:"date",required:true}]} onSubmit={async v=>insertRow("school_library_loans",{book_id:b.id,student_id:v.student_id,due_at:v.due_at,status:"borrowed"})}/></>}/>
          <Rows rows={libraryLoans.data??[]} render={loan=><div className="flex items-center justify-between gap-2 text-xs"><span>{studentOptions.find(s=>s.value===loan.student_id)?.label??"Élève"} · {loan.due_at}<span className="block text-muted-foreground">{loan.status}</span></span>{loan.status!=="returned"&&<Button size="sm" variant="outline" onClick={async()=>{const {error}=await (db as any).from("school_library_loans").update({status:"returned",returned_at:new Date().toISOString().slice(0,10)}).eq("id",loan.id).eq("tenant_id",tenant.id);if(error)return toast.error(friendlyError(error));invalidate("school_library_loans","school_library_books");toast.success("Livre retourné.");}}>Retour</Button>}</div>}/> 
        </Panel>
        <Panel title="Transport scolaire" description="Créez les circuits, véhicules, conducteurs et points d’arrêt.">
          <ResourceForm fields={[{key:"name",label:"Nom du circuit",required:true},{key:"vehicle",label:"Véhicule"},{key:"driver_name",label:"Conducteur"},{key:"driver_phone",label:"Téléphone conducteur"},{key:"fee",label:"Tarif",type:"number",min:0,step:1},{key:"pickup_points",label:"Points d’arrêt (séparés par des virgules)",type:"textarea"}]} onSubmit={async v=>insertRow("school_transport_routes",{...v,fee:Number(v.fee||0),pickup_points:String(v.pickup_points??"").split(",").map((x:string)=>x.trim()).filter(Boolean),is_active:true})}/>
          <Rows rows={routes.data??[]} render={r=><><b>{r.name}<span className="block text-xs font-normal text-muted-foreground">{r.vehicle??"Véhicule non renseigné"} · {r.driver_name??"Conducteur à affecter"} · {fmt(r.fee,tenant.currency)}</span></b><ResourceForm compact fields={[{key:"student_id",label:"Élève à affecter",type:"select",required:true,options:studentOptions},{key:"pickup_point",label:"Point d’arrêt"},{key:"starts_on",label:"Début",type:"date",required:true}]} onSubmit={async v=>insertRow("school_transport_assignments",{route_id:r.id,student_id:v.student_id,pickup_point:v.pickup_point||null,starts_on:v.starts_on,status:"active"})}/><p className="text-xs text-muted-foreground">{(transportAssignments.data??[]).filter(a=>a.route_id===r.id&&a.status==="active").length} élève(s) affecté(s)</p></>}/>
        </Panel>
        <Panel title="Cantine" description="Gérez les formules et abonnements de restauration scolaire.">
          <ResourceForm fields={[{key:"name",label:"Formule",required:true},{key:"description",label:"Description",type:"textarea"},{key:"price",label:"Prix",type:"number",min:0,step:1},{key:"meals_per_week",label:"Repas par semaine",type:"number",min:1,step:1}]} onSubmit={async v=>insertRow("school_cafeteria_plans",{...v,price:Number(v.price||0),meals_per_week:Number(v.meals_per_week||5),is_active:true})}/>
          <Rows rows={cafeteria.data??[]} render={c=><><b>{c.name}<span className="block text-xs font-normal text-muted-foreground">{fmt(c.price,tenant.currency)} · {c.meals_per_week} repas / semaine</span></b><ResourceForm compact fields={[{key:"student_id",label:"Élève",type:"select",required:true,options:studentOptions},{key:"starts_on",label:"Début",type:"date",required:true},{key:"ends_on",label:"Fin",type:"date",required:true}]} onSubmit={async v=>insertRow("school_cafeteria_orders",{plan_id:c.id,student_id:v.student_id,starts_on:v.starts_on,ends_on:v.ends_on,status:"active",paid:false})}/><p className="text-xs text-muted-foreground">{(cafeteriaOrders.data??[]).filter(o=>o.plan_id===c.id&&o.status==="active").length} abonnement(s) actif(s)</p></>}/>
        </Panel>
      </div>
      <Panel title="Documents scolaires" description="Indexez les pièces et documents rattachés à un élève ou un membre du personnel. Le fichier doit d’abord être déposé dans le stockage sécurisé de l’établissement.">
        <DocumentUpload tenantId={tenant.id} students={studentOptions} staff={staffOptions} onSaved={()=>invalidate("school_documents")}/>
        <Rows rows={documents.data??[]} render={d=><div className="flex items-center justify-between gap-2"><div className="min-w-0"><b>{d.title}</b><span className="block text-xs font-normal text-muted-foreground">{d.document_type} · {d.visibility}</span></div><Button size="sm" variant="outline" onClick={async()=>{const {data,error}=await supabase.storage.from("school-documents").createSignedUrl(d.storage_path,60);if(error)return toast.error(friendlyError(error));window.open(data.signedUrl,"_blank","noopener,noreferrer");}}>Ouvrir</Button></div>}/>
      </Panel>
    </div>}

    {tab==="imports"&&<ImportPanel tenantId={tenant.id} slug={tenant.slug} onDone={()=>{void qc.invalidateQueries({queryKey:["school-records",tenant.id]});invalidate("school_import_batches");}} batches={imports.data??[]}/>}
  </div>;
}

function DocumentUpload({tenantId,students,staff,onSaved}:{tenantId:string;students:Choice[];staff:Choice[];onSaved:()=>void}) {
  const [file,setFile]=useState<File|null>(null);const [title,setTitle]=useState("");const [documentType,setDocumentType]=useState("Autre");const [studentId,setStudentId]=useState("");const [staffId,setStaffId]=useState("");const [visibility,setVisibility]=useState("staff");const [busy,setBusy]=useState(false);
  async function upload(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!file)return;if(file.size>15*1024*1024)return toast.error("Le fichier dépasse la limite de 15 Mo.");if(!studentId&&!staffId)return toast.error("Associez le document à un élève ou un membre du personnel.");setBusy(true);
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]+/g,"_").slice(0,120);const path=tenantId+"/"+crypto.randomUUID()+"-"+safeName;
    try{const {error:uploadError}=await supabase.storage.from("school-documents").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});if(uploadError)throw uploadError;
      const {data:auth}=await supabase.auth.getUser();const {error:rowError}=await (db as any).from("school_documents").insert({tenant_id:tenantId,student_id:studentId||null,staff_id:staffId||null,title:title.trim()||file.name,document_type:documentType,storage_path:path,visibility,uploaded_by:auth.user?.id});
      if(rowError){await supabase.storage.from("school-documents").remove([path]);throw rowError;}
      setFile(null);setTitle("");setStudentId("");setStaffId("");onSaved();toast.success("Document déposé dans le stockage privé.");
    }catch(e){toast.error(friendlyError(e));}finally{setBusy(false);}
  }
  return <form onSubmit={upload} className="space-y-3">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <div className="space-y-1.5"><Label>Fichier (PDF, image, Word, Excel)</Label><Input type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" onChange={e=>setFile(e.target.files?.[0]??null)}/></div>
      <div className="space-y-1.5"><Label>Titre du document</Label><Input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Certificat de naissance"/></div>
      <div className="space-y-1.5"><Label>Type de document</Label><Input value={documentType} onChange={e=>setDocumentType(e.target.value)}/></div>
      <div className="space-y-1.5"><Label>Élève (facultatif)</Label><SelectBox value={studentId} onChange={setStudentId} options={students}/></div>
      <div className="space-y-1.5"><Label>Personnel (facultatif)</Label><SelectBox value={staffId} onChange={setStaffId} options={staff}/></div>
      <div className="space-y-1.5"><Label>Visibilité</Label><SelectBox value={visibility} onChange={setVisibility} options={[{value:"staff",label:"Personnel autorisé"},{value:"guardian",label:"Parent / responsable"},{value:"private",label:"Privé"}]}/></div>
    </div>
    <p className="text-xs text-muted-foreground">Fichiers privés, isolés par établissement, 15 Mo maximum. Les liens de consultation sont temporaires.</p>
    <Button type="submit" disabled={busy||!file} className="w-full rounded-xl sm:w-auto"><Upload className="mr-2 h-4 w-4"/>{busy?"Dépôt sécurisé…":"Déposer le document"}</Button>
  </form>;
}

function GradeEntry({student,grade,max,onSave}:{student:Row;grade?:Row;max:number;onSave:(score:number)=>Promise<void>}) {
  const [score,setScore]=useState(grade?.score===undefined?"":String(grade.score));
  const [busy,setBusy]=useState(false);
  useEffect(()=>setScore(grade?.score===undefined?"":String(grade.score)),[grade?.score]);
  return <div className="flex min-w-0 items-center gap-3 rounded-xl border p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{student.title}</p><p className="text-xs text-muted-foreground">{student.data?.matricule??"Sans matricule"} · {grade?.status??"Non noté"}</p></div><Input aria-label={"Note de "+student.title} type="number" min="0" max={max} step=".25" value={score} onChange={e=>setScore(e.target.value)} className="w-24 shrink-0"/><Button size="sm" disabled={busy||score===""||Number(score)<0||Number(score)>max} onClick={async()=>{setBusy(true);try{await onSave(Number(score));toast.success("Note enregistrée.");}catch(e){toast.error(friendlyError(e));}finally{setBusy(false);}}}>{busy?"…":"Enregistrer"}</Button></div>;
}

function normalizeImportDate(value:string) {
  const v=String(value??"").trim();if(!v)return "";
  if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;
  if(/^\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4}$/.test(v)){const parts=v.split(/[/.\-]/);return parts[2]+"-"+parts[1].padStart(2,"0")+"-"+parts[0].padStart(2,"0");}
  if(/^\d+(\.\d+)?$/.test(v)){const serial=Number(v);if(serial>20000&&serial<80000){const d=new Date(Date.UTC(1899,11,30)+serial*86400000);return d.toISOString().slice(0,10);}}
  return v;
}
function parseDelimited(text:string) {
  text=text.replace(/^\uFEFF/,"");
  const first=text.split(/\r?\n/,1)[0]??"";
  const delimiter=(first.match(/;/g)?.length??0)>(first.match(/,/g)?.length??0)?";":(first.match(/\t/g)?.length??0)>(first.match(/,/g)?.length??0)?"\t":",";
  const rows:string[][]=[];let row:string[]=[];let value="";let quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(c===delimiter&&!quoted){row.push(value);value="";}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&text[i+1]==="\n")i++;row.push(value);if(row.some(x=>x.trim()))rows.push(row);row=[];value="";}else value+=c;}
  row.push(value);if(row.some(x=>x.trim()))rows.push(row);return rows;
}
async function parseXlsx(file:File):Promise<string[][]> {
  const buffer=await file.arrayBuffer();const view=new DataView(buffer);const bytes=new Uint8Array(buffer);
  let eocd=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  if(eocd<0)throw new Error("Fichier Excel invalide.");
  const count=view.getUint16(eocd+10,true);let offset=view.getUint32(eocd+16,true);
  const decoder=new TextDecoder();const entries=new Map<string,Uint8Array>();
  for(let n=0;n<count;n++){if(view.getUint32(offset,true)!==0x02014b50)break;const method=view.getUint16(offset+10,true);const size=view.getUint32(offset+20,true);const nameLen=view.getUint16(offset+28,true);const extra=view.getUint16(offset+30,true);const comment=view.getUint16(offset+32,true);const local=view.getUint32(offset+42,true);const name=decoder.decode(bytes.slice(offset+46,offset+46+nameLen));const localName=view.getUint16(local+26,true);const localExtra=view.getUint16(local+28,true);const start=local+30+localName+localExtra;let content=bytes.slice(start,start+size);if(method===8){const stream=new Blob([content]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat));content=new Uint8Array(await new Response(stream).arrayBuffer());}else if(method!==0)throw new Error("Compression Excel non prise en charge.");entries.set(name,content);offset+=46+nameLen+extra+comment;}
  const xml=(name:string)=>{const data=entries.get(name);return data?new DOMParser().parseFromString(decoder.decode(data),"application/xml"):null;};
  const sharedDoc=xml("xl/sharedStrings.xml");const shared=sharedDoc?[...sharedDoc.getElementsByTagName("si")].map(si=>[...si.getElementsByTagName("t")].map(t=>t.textContent??"").join("")):[];
  const sheet=xml("xl/worksheets/sheet1.xml");if(!sheet)throw new Error("Aucune première feuille trouvée dans le fichier Excel.");
  const colIndex=(ref:string)=>{const letters=ref.replace(/[0-9]/g,"");let n=0;for(const c of letters)n=n*26+c.charCodeAt(0)-64;return n-1;};
  const result:string[][]=[];
  for(const r of [...sheet.getElementsByTagName("row")]){const row:string[]=[];for(const c of [...r.getElementsByTagName("c")]){const index=colIndex(c.getAttribute("r")??"A1");const type=c.getAttribute("t");const v=c.getElementsByTagName("v")[0]?.textContent??"";let cell=v;if(type==="s")cell=shared[Number(v)]??"";else if(type==="inlineStr")cell=[...c.getElementsByTagName("t")].map(t=>t.textContent??"").join("");row[index]=cell;}result.push(row.map(x=>x??""));}return result;
}
function ImportPanel({tenantId,slug,onDone,batches}:{tenantId:string;slug:string;onDone:()=>void;batches:Row[]}) {
  const [file,setFile]=useState<File|null>(null);const [rows,setRows]=useState<string[][]>([]);const [kind,setKind]=useState("student");const [mapping,setMapping]=useState<Row>({});const [busy,setBusy]=useState(false);const [summary,setSummary]=useState<{imported:number;skipped:number;errors:number}|null>(null);
  const targetFields:Record<string,FieldConfig[]>={student:[{key:"title",label:"Nom complet",required:true},{key:"matricule",label:"Matricule"},{key:"parent",label:"Responsable légal"},{key:"parent_email",label:"E-mail du parent"},{key:"phone",label:"Téléphone"},{key:"birthdate",label:"Date de naissance"},{key:"class",label:"Classe",required:true}],class:[{key:"title",label:"Nom de classe",required:true},{key:"level",label:"Cycle"},{key:"teacher",label:"Professeur principal"},{key:"capacity",label:"Effectif maximum"}],staff:[{key:"title",label:"Nom complet",required:true},{key:"role",label:"Fonction"},{key:"phone",label:"Téléphone"},{key:"email",label:"E-mail"}],grade:[{key:"student",label:"Élève (matricule ou nom)",required:true},{key:"exam",label:"Intitulé exact de l’examen",required:true},{key:"score",label:"Note",required:true},{key:"comment",label:"Commentaire"}],fee:[{key:"student",label:"Élève (matricule ou nom)",required:true},{key:"term",label:"Libellé des frais",required:true},{key:"amount",label:"Montant facturé",required:true},{key:"paid",label:"Déjà réglé"},{key:"currency",label:"Devise"},{key:"due_date",label:"Échéance"},{key:"method",label:"Mode de paiement"},{key:"reference",label:"Référence du reçu"}],attendance:[{key:"student",label:"Élève (matricule ou nom)",required:true},{key:"date",label:"Date",required:true},{key:"status",label:"Statut",required:true},{key:"reason",label:"Motif"}]};
  const fields=targetFields[kind];
  async function load(f:File|null){setFile(f);setSummary(null);if(!f)return;try{const ext=f.name.toLowerCase().split(".").pop();const parsed=ext==="xlsx"?await parseXlsx(f):parseDelimited(await f.text());if(parsed.length<2)throw new Error("Le fichier doit contenir une ligne d’en-tête et au moins une ligne de données.");setRows(parsed.slice(0,1001));const headers=parsed[0].map(x=>x.trim());const next:Row={};for(const field of fields){const match=headers.find(h=>h.toLowerCase()===field.key.toLowerCase())??headers.find(h=>h.toLowerCase().includes(field.label.toLowerCase().split(" ")[0]));if(match)next[field.key]=match;}setMapping(next);}catch(e){setRows([]);toast.error(friendlyError(e));}}
  function downloadTemplate(){const csv="\\uFEFF"+fields.map(f=>f.key).join(";")+"\\r\\n";const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="eloogo-"+kind+"-modele.csv";link.click();URL.revokeObjectURL(url);}
  async function runImport(){if(!file||rows.length<2)return;const missing=fields.filter(f=>f.required&&!mapping[f.key]);if(missing.length){toast.error("Associez les colonnes obligatoires : "+missing.map(f=>f.label).join(", "));return;}setBusy(true);let imported=0,skipped=0,errors=0;const headers=rows[0];try{
    const {data:auth}=await supabase.auth.getUser();
    const {data:session}=await supabase.auth.getSession();const accessToken=session.session?.access_token;
    if(!auth.user||!accessToken)throw new Error("Session expirée.");
    const {data:existing,error:existingError}=await db.from("records").select("id,title,data").eq("tenant_id",tenantId).eq("kind",kind);if(existingError)throw existingError;
    const {data:studentRows,error:studentError}=["grade","fee","attendance"].includes(kind)?await db.from("records").select("id,title,data").eq("tenant_id",tenantId).eq("kind","student"):{data:existing??[],error:null};if(studentError)throw studentError;
    const existingTitles=new Set((existing??[]).map(r=>r.title.trim().toLowerCase()));const existingMats=new Set((existing??[]).map(r=>String((r.data as any)?.matricule??"").trim().toLowerCase()));
    const classRows=kind==="student"?await db.from("records").select("id,title").eq("tenant_id",tenantId).eq("kind","class"):null;
    const classByName=new Map((classRows?.data??[]).map((c:any)=>[c.title.toLowerCase(),c.id]));
    const examRows=kind==="grade"?await (db as any).from("school_exams").select("id,title,max_score").eq("tenant_id",tenantId).in("status",["planned","open","submitted"]):null;
    const existingGrades=kind==="grade"?await (db as any).from("school_grades").select("exam_id,student_id").eq("tenant_id",tenantId):null;
    const existingInvoices=kind==="fee"?await (db as any).from("school_invoices").select("id,student_id,total,due_date,notes"):null;
    const existingAttendance=kind==="attendance"?await db.from("records").select("title,status,data").eq("tenant_id",tenantId).eq("kind","attendance"):null;
    if(existingGrades?.error)throw existingGrades.error;if(existingInvoices?.error)throw existingInvoices.error;if(existingAttendance?.error)throw existingAttendance.error;
    const familyCodes=new Map<string,string>();
    const errorReport:Row[]=[];
    for(let i=1;i<rows.length;i++){const line=rows[i];const raw:Row={};for(const field of fields){const header=mapping[field.key];const index=headers.indexOf(header);raw[field.key]=index>=0?String(line[index]??"").trim():"";}
      const title=String(raw.title??"").trim();
      if(kind==="attendance"){
        const studentLabel=String(raw.student??"").trim();
        const student=(studentRows.data??[]).find((r:any)=>r.title.toLowerCase()===studentLabel.toLowerCase()||String((r.data as any)?.matricule??"").toLowerCase()===studentLabel.toLowerCase());
        const date=normalizeImportDate(String(raw.date??""));const statusText=String(raw.status??"").trim().toLowerCase();
        const status=statusText==="present"||statusText==="présent"?"présent":statusText==="absent"?"absent":statusText==="late"||statusText==="retard"?"retard":statusText.includes("just")?"absence justifiée":"";
        if(!student){errors++;errorReport.push({line:i+1,error:"Élève introuvable"});continue;}
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!status){errors++;errorReport.push({line:i+1,error:"Date ou statut de présence invalide"});continue;}
        const classId=String((student.data as any)?.class??"");
        if(!classId){errors++;errorReport.push({line:i+1,error:"L’élève n’a pas de classe affectée"});continue;}
        if((existingAttendance?.data??[]).some((r:any)=>r.status===status&&(r.data as any)?.student_id===student.id&&(r.data as any)?.attendance_date===date)){skipped++;continue;}
        const {error}=await db.from("records").insert({tenant_id:tenantId,kind:"attendance",title:student.title,status,data:{student_id:student.id,class:classId,attendance_date:date,reason:String(raw.reason??""),imported:true},created_by:auth.user.id});
        if(error){errors++;errorReport.push({line:i+1,error:error.message.slice(0,180)});}else imported++;
        continue;
      }
      if(kind==="fee"){
        const studentLabel=String(raw.student??"").trim();
        const student=(studentRows.data??[]).find((r:any)=>r.title.toLowerCase()===studentLabel.toLowerCase()||String((r.data as any)?.matricule??"").toLowerCase()===studentLabel.toLowerCase());
        const amount=Number(raw.amount);const paid=Number(raw.paid||0);const currency=String(raw.currency||"XOF").toUpperCase();const dueDate=normalizeImportDate(String(raw.due_date??""));
        if(!student){errors++;errorReport.push({line:i+1,error:"Élève introuvable"});continue;}
        if(!Number.isFinite(amount)||amount<=0||!Number.isFinite(paid)||paid<0||paid>amount){errors++;errorReport.push({line:i+1,error:"Montant facturé ou réglé invalide"});continue;}
        if((existingInvoices?.data??[]).some((inv:any)=>inv.student_id===student.id&&Number(inv.total)===amount&&String(inv.due_date??"")===dueDate&&String(inv.notes??"")==="Import ancien logiciel : "+file.name+" · "+String(raw.term||"Frais scolaires"))){skipped++;continue;}
        const created=await (db as any).rpc("school_create_invoice",{p_tenant:tenantId,p_student:student.id,p_due_date:dueDate||null,p_currency:currency,p_lines:[{description:String(raw.term||"Frais scolaires"),quantity:1,unit_price:amount}],p_notes:"Import ancien logiciel : "+file.name+" · "+String(raw.term||"Frais scolaires")});
        if(created.error){errors++;errorReport.push({line:i+1,error:created.error.message.slice(0,180)});continue;}
        if(paid>0){const methodText=String(raw.method??"").toLowerCase();const method=methodText.includes("esp")||methodText.includes("cash")?"cash":methodText.includes("mobile")||methodText.includes("momo")?"mobile_money":methodText.includes("virement")||methodText.includes("bank")?"bank_transfer":methodText.includes("carte")||methodText.includes("card")?"card":methodText.includes("chèque")||methodText.includes("cheque")?"cheque":"other";const payment=await (db as any).rpc("school_record_payment",{p_tenant:tenantId,p_invoice:created.data.invoice_id,p_amount:paid,p_method:method,p_reference:raw.reference||null,p_notes:"Versement importé"});if(payment.error){errors++;errorReport.push({line:i+1,error:"Facture créée, mais versement non importé : "+payment.error.message.slice(0,120)});}}
        imported++;(existingInvoices?.data??[]).push({student_id:student.id,total:amount,due_date:raw.due_date||null});
        continue;
      }
      if(kind==="grade"){
        const studentLabel=String(raw.student??"").trim();const examLabel=String(raw.exam??"").trim();
        const student=(studentRows.data??[]).find((r:any)=>r.title.toLowerCase()===studentLabel.toLowerCase()||String((r.data as any)?.matricule??"").toLowerCase()===studentLabel.toLowerCase());
        const exam=(examRows?.data??[]).find((r:any)=>r.title.toLowerCase()===examLabel.toLowerCase());
        if(!student||!exam){errors++;errorReport.push({line:i+1,error:!student?"Élève introuvable":"Examen introuvable"});continue;}
        if((existingGrades?.data??[]).some((g:any)=>g.student_id===student.id&&g.exam_id===exam.id)){skipped++;continue;}
        const score=Number(raw.score);if(!Number.isFinite(score)||score<0||score>Number(exam.max_score)){errors++;errorReport.push({line:i+1,error:"Note invalide pour cet examen"});continue;}
        const {error}=await (db as any).from("school_grades").insert({tenant_id:tenantId,exam_id:exam.id,student_id:student.id,score,comment:String(raw.comment??""),status:"draft",entered_by:auth.user.id});
        if(error){errors++;errorReport.push({line:i+1,error:error.message.slice(0,180)});}else{imported++;(existingGrades?.data??[]).push({student_id:student.id,exam_id:exam.id});}
        continue;
      }
      if(!title){skipped++;errorReport.push({line:i+1,error:"Nom manquant"});continue;}
      const matricule=String(raw.matricule??"").trim();if(existingTitles.has(title.toLowerCase())||(kind==="student"&&matricule&&existingMats.has(matricule.toLowerCase()))){skipped++;continue;}
      const data:Row={...raw};delete data.title;let recordTitle=title;
      if(kind==="student"){if(raw.birthdate)data.birthdate=normalizeImportDate(String(raw.birthdate));if(!raw.class){errors++;errorReport.push({line:i+1,error:"Classe obligatoire"});continue;}if(raw.class){const classId=classByName.get(String(raw.class).toLowerCase());if(!classId){errors++;errorReport.push({line:i+1,error:"Classe inconnue : "+raw.class});continue;}data.class=classId;}if(!data.matricule){const {data:mat,error}=await (db as any).rpc("school_next_matricule",{p_tenant:tenantId});if(error){errors++;errorReport.push({line:i+1,error:"Matricule non généré"});continue;}data.matricule=mat;}data.portal_code=crypto.randomUUID().replace(/-/g,"").slice(0,12).toUpperCase();data.family_portal_managed=true;}
      const {data:inserted,error}=await db.from("records").insert({tenant_id:tenantId,kind,title:recordTitle,status:kind==="student"?"inscrit":"active",data,created_by:auth.user.id}).select("id").single();
      if(error||!inserted){errors++;errorReport.push({line:i+1,error:error?.message.slice(0,180)??"Insertion impossible"});continue;}
      imported++;existingTitles.add(title.toLowerCase());if(matricule)existingMats.add(matricule.toLowerCase());
      if(kind==="student"&&String(data.parent_email??"").includes("@")){
        const email=String(data.parent_email).trim().toLowerCase();let familyCode=familyCodes.get(email);
        if(!familyCode){familyCode=crypto.randomUUID().replace(/-/g,"").slice(0,12).toUpperCase();familyCodes.set(email,familyCode);}
        const {data:guardianId,error:guardianError}=await (db as any).rpc("school_create_guardian",{p_tenant:tenantId,p_student:inserted.id,p_full_name:String(data.parent||"Responsable légal"),p_email:email,p_phone:String(data.phone||""),p_relationship:"Responsable légal",p_code:familyCode});
        if(guardianError||!guardianId){errors++;errorReport.push({line:i+1,error:"Élève importé, mais compte famille non créé."});}
        else {const mailed=await sendSchoolGuardianAccess({data:{accessToken,tenantId,guardianId,code:familyCode,slug}});if(!mailed.ok){errors++;errorReport.push({line:i+1,error:"Compte famille créé, mais e-mail non envoyé."});}}
      }
    }
    await (db as any).from("school_import_batches").insert({tenant_id:tenantId,entity_type:kind,file_name:file.name,total_rows:rows.length-1,imported_rows:imported,skipped_rows:skipped,error_rows:errors,status:errors?"completed_with_errors":"completed",mapping,error_report:errorReport.slice(0,200),created_by:auth.user.id});
    setSummary({imported,skipped,errors});onDone();toast.success(imported+" ligne(s) importée(s).");
  }catch(e){toast.error(friendlyError(e));}finally{setBusy(false);}}
  return <div className="space-y-4">
    <Panel title="Importer les données de votre ancien logiciel" description="Importez des fichiers Excel (.xlsx) ou CSV. L’assistant analyse le fichier, vous laisse faire correspondre les colonnes et ignore les doublons sans écraser les données existantes.">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><div><Label>Type de données</Label><SelectBox value={kind} onChange={v=>{setKind(v);setRows([]);setMapping({});setSummary(null);}} options={[{value:"student",label:"Élèves"},{value:"class",label:"Classes"},{value:"staff",label:"Personnel"},{value:"grade",label:"Notes d’examen (brouillon)"},{value:"fee",label:"Factures et frais de scolarité"},{value:"attendance",label:"Historique des présences"}]}/></div><div className="space-y-2"><Label>Fichier Excel ou CSV</Label><Input type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={e=>void load(e.target.files?.[0]??null)} className="h-10"/><Button type="button" size="sm" variant="outline" onClick={downloadTemplate}>Télécharger le modèle CSV</Button></div></div>
      {rows.length>0&&<div className="space-y-4 border-t pt-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{rows.length-1} ligne(s) détectée(s) · aperçu limité à 1 000 lignes</p><Button disabled={busy} onClick={()=>void runImport()}><Upload className="mr-2 h-4 w-4"/>{busy?"Import en cours…":"Lancer l’import sécurisé"}</Button></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{fields.map(f=><div key={f.key}><Label>{f.label}{f.required?" *":""}</Label><SelectBox value={mapping[f.key]??""} onChange={v=>setMapping(m=>({...m,[f.key]:v}))} options={rows[0].map(h=>({value:h,label:h}))} placeholder="Colonne du fichier"/></div>)}</div>
        <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[620px] text-left text-xs"><thead className="bg-muted"><tr>{rows[0].map((h,i)=><th key={i} className="px-3 py-2">{h}</th>)}</tr></thead><tbody>{rows.slice(1,6).map((r,i)=><tr key={i} className="border-t">{rows[0].map((_,j)=><td key={j} className="max-w-48 truncate px-3 py-2">{r[j]??""}</td>)}</tr>)}</tbody></table></div>
      </div>}
      {summary&&<div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-3 text-center text-sm"><div><b className="block text-lg">{summary.imported}</b>Importées</div><div><b className="block text-lg">{summary.skipped}</b>Ignorées</div><div><b className="block text-lg">{summary.errors}</b>Erreurs</div></div>}
    </Panel>
    <Panel title="Historique des imports" description="Chaque opération conserve un journal de résultat.">
      <Rows rows={batches} render={b=><><div className="flex items-center justify-between gap-2"><div className="min-w-0"><b className="break-all">{b.file_name}</b><p className="text-xs text-muted-foreground">{b.entity_type} · {new Date(b.created_at).toLocaleString("fr-FR")}</p></div><span className="text-xs font-semibold">{b.imported_rows}/{b.total_rows} importées</span></div>{b.error_rows>0&&<p className="mt-1 text-xs text-destructive">{b.error_rows} erreur(s) · {b.skipped_rows} doublon(s) ignoré(s)</p>}</>}/>
    </Panel>
  </div>;
}
