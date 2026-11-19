import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Search, Pencil, Trash2, Download, Globe, FileText, Printer, Copy } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney, formatDateTime, statusText, sanitizeTechnicalReferences } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { getKind, type Field } from "@/modules/kinds";
import { validateFieldValue } from "@/modules/field-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageField } from "@/components/forms/ImageField";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { exportTableToPdf, type OfficialReceiptData } from "@/lib/pdf-export";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import { sendStudentPortalAccess } from "@/lib/student.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/m/$kind")({
  head: () => ({
    meta: [
      { title: "Gestion — ElooGo" },
      { name: "description", content: "Gestion de votre activité." },
      { property: "og:title", content: "Gestion — ElooGo" },
      { property: "og:description", content: "Gestion de votre activité." },
    ],
  }),
  component: RecordsPage,
});

async function syncSocialSource(tenantId: string, sourceId: string, sourceType: "product" | "room" | "service") {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return;
  const response = await fetch("/api/social", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ action: "sync", tenantId, sourceType, sourceId }) });
  if (!response.ok) throw new Error("La synchronisation sociale n’a pas pu démarrer.");
  return await response.json() as { synced?: number; results?: { provider?: string; ok: boolean; status?: string; error?: string; message?: string }[] };
}

export type Rec = {
  id: string;
  kind: string;
  title: string;
  status: string | null;
  amount: number | null;
  starts_at: string | null;
  is_public: boolean;
  data: Record<string, string>;
  created_at: string;
};

const COLS = ["title", "status", "amount", "starts_at"];
const SCHOOL_ID_REF_KINDS = new Set(["student", "class", "tuition_charge"]);

function RecordsPage() {
  const { kind: kindId } = Route.useParams();
  const { tenant, can } = useTenant();
  const kind = getKind(kindId);
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [edit, setEdit] = useState<Partial<Rec> | null>(null);
  const [viewRecord, setViewRecord] = useState<Rec | null>(null);
  const [existingPortalCodeHash, setExistingPortalCodeHash] = useState<string | null>(null);
  const [savedPortalCode, setSavedPortalCode] = useState<string | null>(null);
  const [receiptData, setReceiptData] = useState<OfficialReceiptData | null>(null);

  const key = ["records", tenant.id, kindId];
  const schoolReferenceKinds = useMemo(
    () => [...new Set((kind?.fields ?? [])
      .filter((field) => field.type === "ref" && SCHOOL_ID_REF_KINDS.has(field.ref ?? ""))
      .map((field) => field.ref!))],
    [kind],
  );
  const { data: referenceLabels = {} } = useQuery<Record<string, string>>({
    queryKey: ["school-reference-labels", tenant.id, kind?.id, schoolReferenceKinds],
    enabled: Boolean(kind) && can(`rec.${kindId}`) && schoolReferenceKinds.length > 0,
    queryFn: async () => {
      const results = await Promise.all(schoolReferenceKinds.map(async (referenceKind) => {
        const { data, error } = await (db.rpc as any)("get_school_reference_options", {
          p_tenant: tenant.id,
          p_parent_kind: kind!.id,
          p_reference_kind: referenceKind,
        });
        if (error) throw error;
        return (data ?? []).map((record: { id: string; label: string }) => [record.id, record.label] as const);
      }));
      return Object.fromEntries(results.flat());
    },
  });
  const { data = [], isLoading } = useQuery({
    queryKey: key,
    enabled: Boolean(kind),
    queryFn: async () => {
      const { data, error } = await db
        .from("records")
        .select("*")
        .eq("tenant_id", tenant.id)
        .eq("kind", kindId)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data as Rec[];
    },
  });

  const statusField = kind?.fields.find((f) => f.key === "status");
  const rows = useMemo(
    () =>
      data.filter(
        (r) =>
          (!status || r.status === status) &&
          JSON.stringify([r.title, r.data]).toLowerCase().includes(q.toLowerCase())
      ),
    [data, q, status]
  );
  const total = rows.reduce((a, r) => a + Number(r.amount ?? 0), 0);

  if (!kind) return <p className="text-muted-foreground p-6">Module introuvable.</p>;
  if (!can(`rec.${kind.id}`)) return <p className="text-muted-foreground p-6">Vous n'avez pas accès à ce module.</p>;

  const listFields = kind.fields.filter((f) => f.list && f.key !== "title");
  const hasAmount = kind.fields.some((f) => f.key === "amount");
  const isFinancialKind = ["fee", "payment", "invoice", "sale", "quote"].includes(kind.id);

  const val = (r: Partial<Rec>, f: Field): string => {
    const v = COLS.includes(f.key) ? (r as Record<string, unknown>)[f.key] : r.data?.[f.key];
    return v == null ? "" : String(v);
  };

  function generateStudentMatricule() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const suffix = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
    return `ELG-${new Date().getFullYear()}-${suffix}`;
  }

  function openNewRecord() {
    setExistingPortalCodeHash(null);
    setEdit({
      data: kind?.id === "student" ? { matricule: generateStudentMatricule() } : {},
      status: statusField?.options?.[0] ?? null,
      is_public: Boolean(kind?.publicable),
    });
  }

  function openRecord(record: Rec) {
    if (tenant.sector === "school" && record.kind === "student") {
      setViewRecord(record);
      return;
    }
    const storedCode = record.kind === "student" ? record.data?.portal_code ?? "" : "";
    const isHash = storedCode.startsWith("$2a$") || storedCode.startsWith("$2b$") || storedCode.startsWith("$2y$");
    setExistingPortalCodeHash(isHash ? storedCode : null);
    setEdit(isHash ? { ...record, data: { ...record.data, portal_code: "" } } : record);
  }

  function closeEdit() {
    setEdit(null);
    setExistingPortalCodeHash(null);
  }

  function generatePortalCode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  }

  const displayValue = (r: Rec, f: Field) => {
    const v = val(r, f);
    if (!v) return "";
    if (f.type === "ref" && SCHOOL_ID_REF_KINDS.has(f.ref ?? "")) return referenceLabels[v] ?? v;
    return v;
  };
  const show = (r: Rec, f: Field) => {
    const v = displayValue(r, f);
    if (!v) return "—";
    if (f.type === "money") return formatMoney(Number(v), tenant.currency);
    if (f.type === "datetime") return formatDateTime(v);
    if (f.type === "date") return new Date(v).toLocaleDateString("fr-FR");
    return v;
  };
  const displayTitle = (r: Rec) => {
    const titleField = kind?.fields.find((field) => field.key === "title");
    return titleField?.type === "ref" && SCHOOL_ID_REF_KINDS.has(titleField.ref ?? "")
      ? referenceLabels[r.title] ?? r.title
      : r.title;
  };

  async function save() {
    if (!edit || !kind) return;
    for (const f of kind.fields) {
      const value = val(edit, f).trim();
      if (f.required && !value) return toast.error(`« ${f.label} » est obligatoire.`);
      const validationError = validateFieldValue(f, value);
      if (validationError) return toast.error(validationError);
    }
    const recordData: Record<string, string> = { ...(edit.data ?? {}) };
    let portalCodeToReveal: string | null = null;
    if (kind.id === "student") {
      const requestedCode = String(recordData.portal_code ?? "").trim();
      if (requestedCode && (requestedCode.length < 6 || requestedCode.length > 40)) {
        return toast.error("Le code d'accès doit contenir entre 6 et 40 caractères.");
      }
      if (requestedCode) {
        portalCodeToReveal = requestedCode;
        recordData.portal_code = requestedCode;
      } else if (edit.id && existingPortalCodeHash) {
        // A blank password field means keep the current hash, never erase or reveal it.
        recordData.portal_code = existingPortalCodeHash;
      } else {
        portalCodeToReveal = generatePortalCode();
        recordData.portal_code = portalCodeToReveal;
      }
    }
    const payload = {
      tenant_id: tenant.id,
      kind: kind.id,
      title: (edit.title ?? "").trim().slice(0, 200),
      status: edit.status || null,
      amount:
        edit.amount === undefined || edit.amount === null || String(edit.amount) === ""
          ? null
          : Number(edit.amount),
      starts_at: edit.starts_at ? new Date(edit.starts_at).toISOString() : null,
      is_public: Boolean(edit.is_public),
      data: recordData,
    };
    const { data: savedRecord, error } = edit.id
      ? await db.from("records").update(payload).eq("id", edit.id).select("id").maybeSingle()
      : await db.from("records").insert(payload).select("id").maybeSingle();
    if (error) {
      const databaseMessage = String(error.message ?? "");
      if (databaseMessage.includes("records_school_matricule_unique")) return toast.error("Ce matricule est déjà attribué à un élève inscrit de cet établissement.");
      if (databaseMessage.includes("hotel_booking_overlap")) return toast.error("Cette chambre est déjà réservée sur tout ou partie de ces dates.");
      if (databaseMessage.includes("hotel_room_not_found")) return toast.error("Sélectionnez une chambre enregistrée dans cet établissement.");
      if (databaseMessage.includes("hotel_room_out_of_service")) return toast.error("Cette chambre est hors service. Choisissez une autre chambre ou réactivez-la.");
      if (databaseMessage.includes("clinic_appointment_overlap")) return toast.error("Ce praticien a déjà un rendez-vous sur ce créneau.");
      if (databaseMessage.includes("attendance_already_recorded")) return toast.error("La présence de cet élève est déjà enregistrée pour cette classe et cette date.");
      if (databaseMessage.includes("invalid_booking_nights")) return toast.error("La durée du séjour doit être comprise entre 1 et 365 nuits.");
      if (databaseMessage.includes("invalid_appointment_duration")) return toast.error("La durée doit être comprise entre 15 et 240 minutes, par pas de 15.");
      if (databaseMessage.includes("stock_product_required")) return toast.error("Sélectionnez un produit avant d'enregistrer le mouvement.");
      if (databaseMessage.includes("stock_product_not_found_or_ambiguous")) return toast.error("Le produit est introuvable ou son nom n'est pas unique. Vérifiez le catalogue.");
      if (databaseMessage.includes("stock_product_archived")) return toast.error("Un produit archivé ne peut plus recevoir de mouvement de stock.");
      if (databaseMessage.includes("invalid_stock_movement")) return toast.error("Vérifiez le sens et la quantité du mouvement de stock.");
      if (databaseMessage.includes("insufficient_stock")) return toast.error("Stock insuffisant pour effectuer cette sortie.");
      if (databaseMessage.includes("material_movement_material_required")) return toast.error("Sélectionnez un matériau avant d'enregistrer le mouvement.");
      if (databaseMessage.includes("material_movement_material_not_found")) return toast.error("Le matériau est introuvable ou son nom n'est pas unique.");
      if (databaseMessage.includes("invalid_material_movement")) return toast.error("Vérifiez le sens et la quantité du mouvement de matériaux.");
      return toast.error(friendlyError(error));
    }
    toast.success("Enregistré");
    if (kind.id === "student" && portalCodeToReveal && savedRecord?.id && recordData.parent_email) {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) throw new Error("Session expirée");
        const delivery = await sendStudentPortalAccess({
          data: {
            accessToken,
            tenantId: tenant.id,
            studentId: String(savedRecord.id),
            slug: tenant.slug,
            code: portalCodeToReveal,
          },
        });
        if (delivery.ok) toast.success("Les identifiants du portail ont été envoyés à l’adresse du responsable légal.");
        else toast.warning("Élève enregistré. L’e-mail d’accès n’a pas pu être envoyé ; remettez le code affiché au responsable légal.");
      } catch {
        toast.warning("Élève enregistré. L’e-mail d’accès n’a pas pu être envoyé ; remettez le code affiché au responsable légal.");
      }
    }
    const socialSourceType = kind.id === "product" && ["commerce", "fashion", "restaurant"].includes(tenant.sector) ? "product" : kind.id === "room" && tenant.sector === "hotel" ? "room" : kind.id === "service" && tenant.sector === "clinic" ? "service" : null;
    if (socialSourceType && payload.is_public && !["archived", "inactive", "unavailable"].includes(String(payload.status || "").toLowerCase()) && (socialSourceType !== "room" || String(payload.status || "").toLowerCase() === "disponible") && savedRecord?.id) {
      void syncSocialSource(tenant.id, String(savedRecord.id), socialSourceType).then((result) => {
        const outcomes = result?.results ?? [];
        const succeeded = outcomes.filter((item) => item.ok);
        const manual = outcomes.filter((item) => item.error === "manual_consent_required");
        const failed = outcomes.filter((item) => !item.ok && item.error !== "manual_consent_required");
        const names = (items: typeof outcomes) => items.map((item) => item.provider === "facebook" ? "Facebook" : item.provider === "instagram" ? "Instagram" : item.provider === "tiktok" ? "TikTok" : item.provider || "Réseau social").join(", ");
        if (failed.length) {
          const reasons = failed.map((item) => item.message || item.error || "échec").join(" ; ");
          toast.warning("Contenu enregistré. Publication réussie : " + (names(succeeded) || "aucune") + " ; échec : " + names(failed) + " — " + reasons);
        } else if (manual.length) toast.warning("Contenu enregistré. Réseaux confirmés : " + (names(succeeded) || "aucun") + ". TikTok n’est pas publié : ouvrez Réseaux sociaux et confirmez l’envoi.");
        else if (succeeded.length) toast.success("Synchronisation confirmée par " + names(succeeded) + ".");
      }).catch(() => toast.warning("Contenu enregistré ; la synchronisation sociale sera à relancer."));
    }
    setEdit(null);
    setExistingPortalCodeHash(null);
    if (portalCodeToReveal) setSavedPortalCode(portalCodeToReveal);
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["dash", tenant.id] });
  }

  async function remove(r: Rec) {
    if (!confirm(`Supprimer « ${displayTitle(r)} » ?`)) return;
    const { error } = await db.from("records").delete().eq("id", r.id);
    if (error) toast.error(friendlyError(error));
    else qc.invalidateQueries({ queryKey: key });
  }

  function exportCsv() {
    const head = kind!.fields.map((f) => f.label);
    const lines = rows.map((r) =>
      kind!.fields.map((f) => `"${displayValue(r, f).replace(/"/g, '""')}"`).join(",")
    );
    const blob = new Blob(["\ufeff" + [head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${kind!.id}-${tenant.slug}.csv`;
    a.click();
  }

  function exportPdf() {
    const headers = ["Désignation", ...listFields.map((f) => f.label)];
    if (statusField && !listFields.some((f) => f.key === "status")) headers.push("Statut");
    if (hasAmount && !listFields.some((f) => f.key === "amount")) headers.push("Montant");

    const tableRows = rows.map((r) => {
      const row = [displayTitle(r), ...listFields.map((f) => show(r, f))];
      if (statusField && !listFields.some((f) => f.key === "status")) row.push(r.status || "—");
      if (hasAmount && !listFields.some((f) => f.key === "amount"))
        row.push(r.amount != null ? formatMoney(Number(r.amount), tenant.currency) : "—");
      return row;
    });

    exportTableToPdf({
      title: `Rapport : ${kind!.label}`,
      subtitle: `Total éléments : ${rows.length}`,
      headers,
      rows: tableRows,
      tenantName: tenant.name,
      currency: tenant.currency,
      summaryText: hasAmount ? `Total cumulé : ${formatMoney(total, tenant.currency)}` : undefined,
    });
  }

  function openReceipt(r: Rec) {
    const isSchoolFee = kind!.id === "fee";
    const amountVal = Number(r.amount ?? 0);

    const doc: OfficialReceiptData = {
      type: isSchoolFee ? "school" : "general",
      receiptNumber: `REC-${tenant.slug.toUpperCase().slice(0, 4)}-${r.id.slice(0, 6).toUpperCase()}`,
      date: r.starts_at ? new Date(r.starts_at).toLocaleDateString("fr-FR") : new Date(r.created_at).toLocaleDateString("fr-FR"),
      tenantName: tenant.name,
      tenantPhone: (tenant.settings as any)?.phone || "",
      tenantEmail: (tenant.settings as any)?.email || "",
      tenantAddress: (tenant.settings as any)?.address || "",
      tenantCurrency: tenant.currency,
      studentName: isSchoolFee ? (referenceLabels[r.title] ?? r.title) : undefined,
      schoolClass: isSchoolFee ? (r.data?.class || r.data?.level || "Classe standard") : undefined,
      term: isSchoolFee ? (r.data?.term || "Frais généraux") : undefined,
      customerName: !isSchoolFee ? (r.data?.customer || r.title) : undefined,
      items: [
        {
          label: isSchoolFee ? `Frais de scolarité : ${r.data?.term || "Règlement"} - ${referenceLabels[r.title] ?? r.title}` : displayTitle(r),
          qty: 1,
          unitPrice: amountVal,
          total: amountVal,
        },
      ],
      total: amountVal,
      amountPaid: r.status === "payé" || r.status === "payée" ? amountVal : amountVal,
      balanceDue: r.status === "partiel" ? Math.round(amountVal * 0.5) : 0,
      paymentMethod: r.data?.method || "Mobile Money / Espèces",
      transactionRef: r.id.slice(0, 8),
      notes: r.data?.notes || r.data?.description || "",
    };

    setReceiptData(doc);
  }

  return (
    <div className="animate-rise max-w-full overflow-hidden">
      {/* En-tête responsive sans débordement */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground truncate">
            {kind.label}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground flex flex-wrap gap-2 items-center">
            <span>{rows.length} élément{rows.length > 1 ? "s" : ""}</span>
            {hasAmount && (
              <>
                <span>·</span>
                <span className="font-semibold text-foreground">{formatMoney(total, tenant.currency)}</span>
              </>
            )}
          </p>
        </div>

        {/* Boutons d'export et d'ajout */}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv} className="h-8 text-xs">
            <Download className="mr-1.5 h-3.5 w-3.5" />
            CSV
          </Button>
          <Button variant="outline" size="sm" onClick={exportPdf} className="h-8 text-xs">
            <FileText className="mr-1.5 h-3.5 w-3.5" />
            PDF
          </Button>
          <Button
            size="sm"
            onClick={() =>
              openNewRecord()
            }
            className="h-8 text-xs bg-primary text-primary-foreground font-semibold"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Ajouter
          </Button>
        </div>
      </div>

      {/* Barre de filtre et recherche */}
      <div className="mt-5 flex flex-col sm:flex-row gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9 h-9 text-sm"
            placeholder="Rechercher…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {statusField && (
          <div className="flex gap-1 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            {["", ...(statusField.options ?? [])].map((s) => (
              <Button
                key={s}
                size="sm"
                variant={status === s ? "default" : "outline"}
                className="shrink-0 h-9 rounded-full text-xs"
                onClick={() => setStatus(s)}
              >
                {s || "Tous"}
              </Button>
            ))}
          </div>
        )}
      </div>

      {/* Liste des enregistrements responsive */}
      <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-sm">
        {isLoading ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Chargement des données…</p>
        ) : rows.length === 0 ? (
          <div className="p-8 sm:p-12 text-center">
            <kind.icon className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 text-sm font-medium">Aucun {kind.singular} trouvé</p>
            <Button
              className="mt-4 h-8 text-xs"
              size="sm"
              onClick={() =>
                openNewRecord()
              }
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Ajouter un {kind.singular}
            </Button>
          </div>
        ) : (
          <ul className="divide-y">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 transition hover:bg-muted/40"
              >
                <button
                  className="min-w-0 flex-1 text-left focus:outline-none"
                  onClick={() => openRecord(r)}
                >
                  <p className="flex items-center gap-2 truncate font-semibold text-sm sm:text-base text-foreground">
                    <span className="truncate">{displayTitle(r)}</span>
                    {r.is_public && kind.publicable && (
                      <Globe
                        className="h-3.5 w-3.5 text-muted-foreground shrink-0"
                        aria-label="Visible sur le site public"
                      />
                    )}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {listFields
                      .filter((f) => f.key !== "status")
                      .map((f) => (
                        <span key={f.key}>
                          <strong className="font-medium text-foreground/80">{f.label} :</strong> {show(r, f)}
                        </span>
                      ))}
                    {r.amount != null && !listFields.some((f) => f.key === "amount") && (
                      <span className="font-bold text-foreground">
                        {formatMoney(Number(r.amount), tenant.currency)}
                      </span>
                    )}
                  </div>
                </button>

                {/* Badges et Actions */}
                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0">
                  {r.status && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {statusText(r.status, tenant.locale)}
                    </span>
                  )}

                  <div className="flex items-center gap-1">
                    {isFinancialKind && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-teal-600 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950"
                        title="Imprimer le reçu officiel"
                        onClick={() => openReceipt(r)}
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      aria-label="Modifier"
                      onClick={() => openRecord(r)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                      aria-label="Supprimer"
                      onClick={() => remove(r)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Dossier élève : consultation avant toute modification. */}
      <Dialog open={Boolean(viewRecord)} onOpenChange={(open) => !open && setViewRecord(null)}>
        <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Dossier de l’élève</DialogTitle>
            <p className="text-sm text-muted-foreground">Consultez les informations du dossier avant de choisir une action.</p>
          </DialogHeader>
          {viewRecord && <div className="space-y-5">
            <section className="rounded-xl border bg-muted/30 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><h3 className="break-words text-xl font-semibold">{viewRecord.title}</h3><p className="mt-1 text-sm text-muted-foreground">Matricule : {viewRecord.data?.matricule || "Non attribué"}</p></div>
                {viewRecord.status && <span className="rounded-full bg-background px-3 py-1 text-xs font-medium">{statusText(viewRecord.status, tenant.locale)}</span>}
              </div>
            </section>
            <section>
              <h3 className="mb-3 text-sm font-semibold">Informations personnelles et scolaires</h3>
              <dl className="grid gap-3 sm:grid-cols-2">
                {kind.fields.filter((field) => field.key !== "portal_code" && field.key !== "title" && field.key !== "status").map((field) => {
                  const value = displayValue(viewRecord, field);
                  return <div key={field.key} className="min-w-0 rounded-lg border p-3"><dt className="text-xs font-medium text-muted-foreground">{field.label}</dt><dd className="mt-1 break-words text-sm font-medium">{value || "Non renseigné"}</dd></div>;
                })}
              </dl>
            </section>
            <section className="rounded-xl border p-4">
              <h3 className="text-sm font-semibold">Suivi du dossier</h3>
              <p className="mt-1 text-sm text-muted-foreground">Créé le {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" }).format(new Date(viewRecord.created_at))}. Les modifications restent séparées de la consultation du dossier.</p>
            </section>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setViewRecord(null)} className="w-full sm:w-auto">Fermer</Button>
              <Button onClick={() => { const record = viewRecord; setViewRecord(null); const storedCode = record.data?.portal_code ?? ""; const isHash = storedCode.startsWith("$2a$") || storedCode.startsWith("$2b$") || storedCode.startsWith("$2y$"); setExistingPortalCodeHash(isHash ? storedCode : null); setEdit(isHash ? { ...record, data: { ...record.data, portal_code: "" } } : record); }} className="w-full sm:w-auto">Modifier le dossier</Button>
            </DialogFooter>
          </div>}
        </DialogContent>
      </Dialog>

      {/* Dialogue d'édition ultra-responsive */}
      <Dialog open={Boolean(edit)} onOpenChange={(o) => !o && closeEdit()}>
        <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              {edit?.id ? "Modifier" : "Nouveau"} {kind.singular}
            </DialogTitle>
          </DialogHeader>
          {edit && (
            <div className="grid gap-3.5 py-2">
              {kind.fields.map((f) => (
                <FieldInput
                  key={f.key}
                  tenantId={tenant.id}
                  parentKind={kind.id}
                  f={f}
                  value={val(edit, f)}
                  onChange={(v) =>
                    setEdit((e) =>
                      COLS.includes(f.key)
                        ? { ...e, [f.key]: v }
                        : { ...e, data: { ...(e?.data ?? {}), [f.key]: v } }
                    )
                  }
                />
              ))}
              {kind.publicable && (
                <label className="flex items-center gap-2 text-xs sm:text-sm text-foreground pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    className="rounded border-gray-300"
                    checked={Boolean(edit.is_public)}
                    onChange={(e) => setEdit({ ...edit, is_public: e.target.checked })}
                  />
                  <span>Afficher cet élément sur le site web public de l'établissement</span>
                </label>
              )}
            </div>
          )}
          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
            <Button variant="ghost" onClick={closeEdit} className="w-full sm:w-auto">
              Annuler
            </Button>
            <Button onClick={save} className="w-full sm:w-auto">
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(savedPortalCode)} onOpenChange={(open) => !open && setSavedPortalCode(null)}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Code d’accès du portail scolaire</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Remettez ce code au parent ou à l’élève avec son matricule. Pour protéger le compte, ce code ne sera plus affiché après fermeture de cette fenêtre.
            </p>
            <div className="rounded-xl border bg-muted/40 px-4 py-4 text-center font-mono text-xl font-bold tracking-[0.18em] select-all">
              {savedPortalCode}
            </div>
            <Button
              className="w-full"
              onClick={async () => {
                if (!savedPortalCode) return;
                try {
                  await navigator.clipboard.writeText(savedPortalCode);
                  toast.success("Code copié. Transmettez-le au parent de manière confidentielle.");
                } catch {
                  toast.error("La copie automatique n’est pas disponible. Sélectionnez le code pour le copier manuellement.");
                }
              }}
            >
              <Copy className="mr-2 h-4 w-4" /> Copier le code
            </Button>
          </div>
          <DialogFooter>
            <Button variant="outline" className="w-full" onClick={() => setSavedPortalCode(null)}>
              J’ai remis le code en lieu sûr
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modale de reçu officiel */}
      <ReceiptModal
        open={Boolean(receiptData)}
        onOpenChange={(o) => !o && setReceiptData(null)}
        data={receiptData}
      />

      {kind.publicable && (
        <p className="mt-4 text-xs text-muted-foreground">
          Les éléments cochés comme visibles apparaissent en direct sur votre{" "}
          <Link to="/app/$slug/site" params={{ slug: tenant.slug }} className="underline font-medium text-foreground">
            site public
          </Link>.
        </p>
      )}
    </div>
  );
}

function RefSelect({
  id,
  f,
  value,
  onChange,
  tenantId,
  parentKind,
}: {
  id: string;
  f: Field;
  value: string;
  onChange: (v: string) => void;
  tenantId: string;
  parentKind: string;
}) {
  const usesSchoolIds = SCHOOL_ID_REF_KINDS.has(f.ref ?? "");
  const { data = [] } = useQuery({
    queryKey: ["ref", tenantId, parentKind, f.ref],
    queryFn: async () => {
      if (usesSchoolIds) {
        const { data, error } = await (db.rpc as any)("get_school_reference_options", {
          p_tenant: tenantId,
          p_parent_kind: parentKind,
          p_reference_kind: f.ref!,
        });
        if (error) throw error;
        return (data ?? []) as { id: string; title: string; label: string }[];
      }
      const { data, error } = await db
        .from("records")
        .select("id,title")
        .eq("tenant_id", tenantId)
        .eq("kind", f.ref!)
        .order("title")
        .limit(1000);
      if (error) throw error;
      return (data ?? []).map((record: { id: string; title: string }) => ({ ...record, label: record.title }));
    },
  });
  const target = getKind(f.ref!);
  const optionValue = (record: { id: string; title: string }) => usesSchoolIds ? record.id : record.title;
  return (
    <>
      <select
        id={id}
        className="h-10 w-full rounded-md border bg-background px-3 text-sm focus:ring-2 focus:ring-primary"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choisir {target ? `un(e) ${target.singular}` : ""}…</option>
        {value && !data.some((record) => optionValue(record) === value) && <option value={value}>{sanitizeTechnicalReferences(value, tenant.locale)}</option>}
        {data.map((record) => (
          <option key={optionValue(record)} value={optionValue(record)}>{record.label || record.title}</option>
        ))}
      </select>
      {data.length === 0 && target && (
        <p className="text-xs text-muted-foreground">
          Aucun(e) {target.singular} enregistré(e). Créez-en d'abord dans « {target.label} ».
        </p>
      )}
    </>
  );
}

function FieldInput({
  f,
  value,
  onChange,
  tenantId,
  parentKind,
}: {
  f: Field;
  value: string;
  onChange: (v: string) => void;
  tenantId: string;
  parentKind: string;
}) {
  const id = `f-${f.key}`;
  const label = (
    <Label htmlFor={id} className="text-xs font-semibold text-foreground">
      {f.label}
      {f.required && " *"}
    </Label>
  );
  const hint = f.hint && f.type !== "ref" ? <p className="text-[11px] text-muted-foreground">{f.hint}</p> : null;
  const ph =
    f.type === "email"
      ? "nom@exemple.com"
      : f.type === "phone"
      ? "+229 01 23 45 67"
      : f.type === "money"
      ? "0"
      : f.label;

  if (f.type === "image")
    return <ImageField label={["product", "room", "service"].includes(parentKind) ? f.label.replace(/^Photo|^Image/, "Photo ou vidéo") : f.label} value={value} onChange={onChange} tenantId={tenantId} socialCompatible={["product", "room", "service"].includes(parentKind)} allowVideo={["product", "room", "service"].includes(parentKind)} />;
  if (f.type === "ref")
    return (
      <div className="space-y-1">
        {label}
        <RefSelect id={id} f={f} value={value} onChange={onChange} tenantId={tenantId} parentKind={parentKind} />
      </div>
    );
  if (f.type === "textarea")
    return (
      <div className="space-y-1">
        {label}
        <Textarea
          id={id}
          rows={3}
          maxLength={5000}
          placeholder={`${f.label}…`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="text-sm"
        />
        {hint}
      </div>
    );
  if (f.type === "select")
    return (
      <div className="space-y-1">
        {label}
        <select
          id={id}
          className="h-10 w-full rounded-md border bg-background px-3 text-sm focus:ring-2 focus:ring-primary"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Choisir…</option>
          {f.options?.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        {hint}
      </div>
    );

  const type =
    {
      money: "number",
      number: "number",
      date: "date",
      datetime: "datetime-local",
      email: "email",
      password: "password",
      phone: "tel",
      text: "text",
    }[f.type] ?? "text";

  const v = f.type === "datetime" && value ? new Date(value).toISOString().slice(0, 16) : value;

  return (
    <div className="space-y-1">
      {label}
      <Input
        id={id}
        type={type}
        placeholder={ph}
        inputMode={f.type === "money" || f.type === "number" ? "decimal" : undefined}
        maxLength={f.type === "password" ? 40 : 300}
        min={f.min}
        max={f.max}
        step={f.step}
        value={v}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 text-sm"
      />
      {hint}
    </div>
  );
}
