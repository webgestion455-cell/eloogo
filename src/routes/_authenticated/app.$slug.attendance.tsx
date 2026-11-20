import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CheckCircle2, ClipboardCheck, Clock3, Search, Save, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { notifySchoolAttendanceParents } from "@/lib/student.functions";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/app/$slug/attendance")({
  head: () => ({
    meta: [
      { title: "Présences & absences — ElooGo" },
      { name: "description", content: "Suivi quotidien des présences scolaires." },
    ],
  }),
  component: AttendancePage,
});

type SchoolRecord = {
  id: string;
  title: string;
  status: string | null;
  data: Record<string, string>;
};
type ClassRecord = { id: string; title: string; status: string | null };
type Mark = { status: "présent" | "absent" | "retard" | "absence justifiée"; reason: string };
const EMPTY_SCHOOL_RECORDS: SchoolRecord[] = [];
const EMPTY_CLASSES: ClassRecord[] = [];

const MARKS: { value: Mark["status"]; label: string }[] = [
  { value: "présent", label: "Présent" },
  { value: "absent", label: "Absent" },
  { value: "retard", label: "En retard" },
  { value: "absence justifiée", label: "Absence justifiée" },
];

function todayLocal() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function AttendancePage() {
  const { tenant, can } = useTenant();
  const queryClient = useQueryClient();
  const allowed = tenant.sector === "school" && can("rec.attendance");
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [search, setSearch] = useState("");
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [saving, setSaving] = useState(false);

  const classesQuery = useQuery({
    queryKey: ["attendance-classes", tenant.id],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await db.from("records").select("id,title,status")
        .eq("tenant_id", tenant.id).eq("kind", "class").order("title").limit(500);
      if (error) throw error;
      return ((data ?? []) as ClassRecord[]).filter((record) => record.status !== "fermée");
    },
  });
  const classes = classesQuery.data ?? EMPTY_CLASSES;
  const selectedClass = classes.find((record) => record.id === classId);

  useEffect(() => {
    if (!classId && classes.length) setClassId(classes[0].id);
    if (classId && classes.length && !classes.some((record) => record.id === classId)) setClassId(classes[0].id);
  }, [classes, classId]);

  const studentsQuery = useQuery({
    queryKey: ["attendance-students", tenant.id, classId],
    enabled: allowed && Boolean(classId),
    queryFn: async () => {
      const { data, error } = await db.from("records").select("id,title,status,data")
        .eq("tenant_id", tenant.id).eq("kind", "student")
        .filter("data->>class", "eq", classId).order("title").limit(500);
      if (error) throw error;
      return ((data ?? []) as unknown as SchoolRecord[]).filter((record) => record.status !== "sorti");
    },
  });
  const students = studentsQuery.data ?? EMPTY_SCHOOL_RECORDS;

  const attendanceQuery = useQuery({
    queryKey: ["attendance-records", tenant.id, classId, date],
    enabled: allowed && Boolean(classId) && Boolean(date),
    queryFn: async () => {
      const { data, error } = await db.from("records").select("id,title,status,data")
        .eq("tenant_id", tenant.id).eq("kind", "attendance")
        .filter("data->>class", "eq", classId)
        .filter("data->>attendance_date", "eq", date)
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as SchoolRecord[];
    },
  });
  const existingMarks = attendanceQuery.data ?? EMPTY_SCHOOL_RECORDS;

  useEffect(() => {
    const next: Record<string, Mark> = {};
    for (const student of students) {
      const existing = existingMarks.find((record) =>
        record.data.student_id === student.id ||
        (!record.data.student_id && record.title === student.title)
      );
      const status = MARKS.some((mark) => mark.value === existing?.status)
        ? existing!.status as Mark["status"]
        : "présent";
      next[student.id] = { status, reason: existing?.data.reason ?? "" };
    }
    setMarks(next);
  }, [students, existingMarks]);

  const visibleStudents = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("fr");
    if (!term) return students;
    return students.filter((student) =>
      student.title.toLocaleLowerCase("fr").includes(term) ||
      String(student.data.matricule ?? "").toLocaleLowerCase("fr").includes(term)
    );
  }, [students, search]);

  const presentCount = students.filter((student) => marks[student.id]?.status === "présent").length;
  const absentCount = students.filter((student) => marks[student.id]?.status === "absent" || marks[student.id]?.status === "absence justifiée").length;
  const lateCount = students.filter((student) => marks[student.id]?.status === "retard").length;

  function setMark(studentId: string, patch: Partial<Mark>) {
    setMarks((current) => ({
      ...current,
      [studentId]: { status: current[studentId]?.status ?? "présent", reason: current[studentId]?.reason ?? "", ...patch },
    }));
  }

  function markAll(status: Mark["status"]) {
    setMarks((current) => Object.fromEntries(students.map((student) => [
      student.id,
      { status, reason: current[student.id]?.reason ?? "" },
    ])));
  }

  async function saveAttendance() {
    if (!classId || !date || !students.length) return;
    setSaving(true);
    try {
      const entries = students.map((student) => ({
        student_id: student.id,
        status: marks[student.id]?.status ?? "présent",
        reason: (marks[student.id]?.reason ?? "").trim().slice(0, 500),
      }));
      const { data, error } = await db.rpc("save_school_attendance", {
        p_tenant: tenant.id,
        p_class: classId,
        p_date: date,
        p_entries: entries,
      });
      if (error) throw error;
      const saved = Number((data as { saved?: number } | null)?.saved ?? entries.length);
      toast.success(`${saved} fiche(s) de présence enregistrée(s).`);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (accessToken) {
          const notices = await notifySchoolAttendanceParents({
            data: { accessToken, tenantId: tenant.id, classId, date, entries },
          });
          if (notices.sent > 0) toast.success(`${notices.sent} notification(s) envoyée(s) aux parents.`);
        }
      } catch {
        toast.warning("L’appel est enregistré, mais certaines notifications aux parents restent à vérifier.");
      }
      await queryClient.invalidateQueries({ queryKey: ["attendance-records", tenant.id, classId, date] });
      await queryClient.invalidateQueries({ queryKey: ["records", tenant.id, "attendance"] });
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setSaving(false);
    }
  }

  if (!allowed) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border bg-card p-8 text-center">
        <ShieldIcon />
        <h1 className="mt-3 text-xl font-semibold">Accès réservé au personnel scolaire autorisé</h1>
        <p className="mt-2 text-sm text-muted-foreground">Votre rôle ne permet pas de gérer les présences de cet établissement.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Vie scolaire</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Présences & absences</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Faites l’appel de toute une classe, enregistrez les retards et gardez une trace des absences.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => markAll("présent")} disabled={!students.length}>Tous présents</Button>
          <Button onClick={saveAttendance} disabled={saving || !students.length || !classId || !date}>
            <Save className="mr-2 h-4 w-4" />{saving ? "Enregistrement…" : "Enregistrer l’appel"}
          </Button>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={<CheckCircle2 className="h-5 w-5" />} label="Présents" value={presentCount} tone="green" />
        <StatCard icon={<XCircle className="h-5 w-5" />} label="Absents / justifiés" value={absentCount} tone="amber" />
        <StatCard icon={<Clock3 className="h-5 w-5" />} label="En retard" value={lateCount} tone="blue" />
      </section>

      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px_minmax(0,1fr)] sm:items-end">
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-foreground">Classe / promotion</span>
            <select className="h-10 w-full rounded-xl border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              value={classId} onChange={(event) => setClassId(event.target.value)} disabled={classesQuery.isLoading || !classes.length}>
              <option value="">Choisir une classe</option>
              {classes.map((record) => <option key={record.id} value={record.id}>{record.title}</option>)}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-foreground">Date de l’appel</span>
            <span className="relative block">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="h-10 rounded-xl pl-9" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </span>
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-foreground">Rechercher un élève</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="h-10 rounded-xl pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom ou matricule…" />
            </span>
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><Users className="h-4 w-4" /></span>
            <div>
              <h2 className="font-semibold">{selectedClass?.title || "Aucune classe sélectionnée"}</h2>
              <p className="text-xs text-muted-foreground">{students.length} élève(s) · {date}</p>
            </div>
          </div>
          <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{students.length ? Math.round((presentCount / students.length) * 100) : 0}% présents</span>
        </div>
        {classesQuery.isLoading || studentsQuery.isLoading || attendanceQuery.isLoading ? (
          <div className="p-10 text-center text-sm text-muted-foreground">Chargement de la classe…</div>
        ) : !classId || !classes.length ? (
          <div className="p-10 text-center">
            <ClipboardCheck className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 font-semibold">Aucune classe active</p>
            <p className="mt-1 text-sm text-muted-foreground">Créez d’abord vos classes et inscrivez les élèves dans leur classe.</p>
            <Button asChild variant="outline" className="mt-4"><Link to="/app/$slug/m/class" params={{ slug: tenant.slug }}>Gérer les classes</Link></Button>
          </div>
        ) : !students.length ? (
          <div className="p-10 text-center">
            <Users className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 font-semibold">Aucun élève dans cette classe</p>
            <p className="mt-1 text-sm text-muted-foreground">Vérifiez la classe affectée à chaque fiche élève.</p>
            <Button asChild variant="outline" className="mt-4"><Link to="/app/$slug/m/student" params={{ slug: tenant.slug }}>Gérer les élèves</Link></Button>
          </div>
        ) : !visibleStudents.length ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Aucun élève ne correspond à cette recherche.</div>
        ) : (
          <div className="divide-y">
            {visibleStudents.map((student, index) => {
              const mark = marks[student.id] ?? { status: "présent" as const, reason: "" };
              return (
                <div key={student.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_210px_minmax(0,1fr)] sm:items-center sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted text-xs font-bold text-muted-foreground">{index + 1}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{student.title}</p>
                      <p className="text-xs text-muted-foreground">{student.data.matricule || "Sans matricule"}</p>
                    </div>
                  </div>
                  <select aria-label={`Présence de ${student.title}`}
                    className={`h-10 w-full rounded-xl border px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-primary/30 ${mark.status === "présent" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : mark.status === "absent" ? "border-rose-200 bg-rose-50 text-rose-800" : mark.status === "retard" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-sky-200 bg-sky-50 text-sky-800"}`}
                    value={mark.status} onChange={(event) => setMark(student.id, { status: event.target.value as Mark["status"] })}>
                    {MARKS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <Input className="h-10 rounded-xl" value={mark.reason} onChange={(event) => setMark(student.id, { reason: event.target.value })} placeholder="Motif / précision (facultatif)" maxLength={500} />
                </div>
              );
            })}
          </div>
        )}
        {students.length > 0 && (
          <div className="flex flex-col gap-3 border-t bg-muted/20 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-muted-foreground">Les modifications ne sont enregistrées qu’après validation de l’appel.</p>
            <Button onClick={saveAttendance} disabled={saving || !students.length || !classId || !date}>
              <Save className="mr-2 h-4 w-4" />{saving ? "Enregistrement…" : "Enregistrer l’appel"}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

function StatCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: "green" | "amber" | "blue" }) {
  const styles = {
    green: "bg-emerald-50 text-emerald-700 border-emerald-100",
    amber: "bg-amber-50 text-amber-700 border-amber-100",
    blue: "bg-sky-50 text-sky-700 border-sky-100",
  }[tone];
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 shadow-sm">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${styles}`}>{icon}</span>
      <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
        <p className="min-w-0 text-xs font-medium leading-5 text-muted-foreground">{label}</p>
        <p className="shrink-0 text-xl font-bold tabular-nums tracking-tight sm:text-2xl">{value}</p>
      </div>
    </div>
  );
}

function ShieldIcon() {
  return <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-700"><ClipboardCheck className="h-6 w-6" /></div>;
}
