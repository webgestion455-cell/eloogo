import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Save, Image as ImageIcon, Upload, X } from "lucide-react";

const EMAIL_LOGO_BUCKET = "eloogo-email-brand-assets";
const EMAIL_LOGO_MAX_BYTES = 2 * 1024 * 1024;
const EMAIL_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function PlatformEmailBrandSettings() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [logo, setLogo] = useState("");
  const [signoff, setSignoff] = useState("Cordialement,");
  const [title, setTitle] = useState("Équipe ElooGo");
  const settings = useQuery({
    queryKey: ["platform-email-brand"],
    queryFn: async () => {
      const { data, error } = await db.from("platform_settings")
        .select("email_brand_logo_url,email_default_signoff,email_default_title")
        .eq("id", 1).single();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!settings.data) return;
    setLogo(settings.data.email_brand_logo_url || "");
    setSignoff(settings.data.email_default_signoff || "Cordialement,");
    setTitle(settings.data.email_default_title || "Équipe ElooGo");
  }, [settings.data]);

  async function uploadLogo(file: File) {
    if (!EMAIL_LOGO_TYPES.includes(file.type)) {
      toast.error("Format accepté : PNG, JPG ou WebP.");
      return;
    }
    if (file.size < 1 || file.size > EMAIL_LOGO_MAX_BYTES) {
      toast.error("Le logo doit peser 2 Mo maximum.");
      return;
    }
    setUploading(true);
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = "platform/email-logo-" + crypto.randomUUID() + "." + ext;
      const { error } = await supabase.storage.from(EMAIL_LOGO_BUCKET).upload(path, file, {
        contentType: file.type, cacheControl: "3600", upsert: false,
      });
      if (error) throw error;
      setLogo(supabase.storage.from(EMAIL_LOGO_BUCKET).getPublicUrl(path).data.publicUrl);
      toast.success("Logo importé. Enregistrez pour appliquer l’identité.");
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const { data, error } = await db.rpc("admin_update_platform_email_brand", {
        p_logo_url: logo.trim() || null,
        p_default_signoff: signoff.trim(),
        p_default_title: title.trim(),
      });
      if (error) throw error;
      if (!data) throw new Error("Paramètres ElooGo introuvables.");
      toast.success("Identité des e-mails ElooGo enregistrée.");
      await qc.invalidateQueries({ queryKey: ["platform-email-brand"] });
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="w-full min-w-0 space-y-5 rounded-2xl border bg-background p-3 shadow-soft sm:p-5 lg:p-6">
      <header className="flex min-w-0 items-start gap-3">
        <div className="shrink-0 rounded-xl bg-primary/10 p-3 text-primary"><ImageIcon className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold sm:text-lg">Identité officielle des e-mails ElooGo</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Personnalisez les messages envoyés par la plateforme. Ces réglages ne modifient pas les e-mails des entreprises.</p>
        </div>
      </header>

      {settings.isLoading && <p className="text-sm text-muted-foreground">Chargement des paramètres…</p>}
      {settings.isError && <p role="alert" className="text-sm text-destructive">Impossible de charger les paramètres d’identité.</p>}

      {!settings.isError && (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-2 lg:col-span-2">
            <p className="text-sm font-medium">Logo officiel</p>
            <div className="grid min-w-0 grid-cols-1 items-center gap-3 rounded-xl border p-3 sm:grid-cols-[4rem_minmax(0,1fr)] sm:p-4">
              <div className="grid h-16 w-16 place-items-center overflow-hidden rounded-xl bg-muted">
                {logo ? <img src={logo} alt="Logo ElooGo pour les e-mails" className="h-full w-full object-contain p-1" /> : <ImageIcon className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div className="min-w-0 space-y-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-snug">Importer le logo depuis votre appareil</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">PNG, JPG ou WebP · 2 Mo maximum</p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                    onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void uploadLogo(file); event.currentTarget.value = ""; }} />
                  <Button type="button" variant="outline" className="max-w-full whitespace-normal" disabled={uploading} onClick={() => fileRef.current?.click()}>
                    <Upload className="mr-2 h-4 w-4 shrink-0" />{uploading ? "Importation…" : "Importer un logo"}
                  </Button>
                  {logo && <Button type="button" variant="ghost" size="icon" aria-label="Retirer le logo" onClick={() => setLogo("")}><X className="h-4 w-4" /></Button>}
                </div>
              </div>
            </div>
            <label className="block min-w-0 space-y-1.5 text-sm">
              <span className="text-muted-foreground">Ou utiliser une URL HTTPS existante</span>
              <Input value={logo} onChange={(event) => setLogo(event.target.value)} placeholder="https://…" maxLength={2048} />
            </label>
          </div>
          <label className="block min-w-0 space-y-1.5 text-sm font-medium">Titre professionnel par défaut
            <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} placeholder="Équipe ElooGo" />
          </label>
          <label className="block min-w-0 space-y-1.5 text-sm font-medium">Signature / formule de clôture
            <Input value={signoff} onChange={(event) => setSignoff(event.target.value)} maxLength={160} placeholder="Cordialement," />
          </label>
        </div>
      )}

      <div className="flex min-w-0 flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-end">
        <Button onClick={() => void save()} disabled={saving || uploading || settings.isLoading || !title.trim() || !signoff.trim()} className="w-full sm:w-auto">
          <Save className="mr-2 h-4 w-4" />{saving ? "Enregistrement…" : "Enregistrer l’identité"}
        </Button>
      </div>
    </section>
  );
}
