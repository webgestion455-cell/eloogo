import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Save, Loader2, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { createChatBrandLogoUpload } from "@/lib/customer-chat.functions";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type Settings = { widget_enabled: boolean; welcome_message: string; accent_color: string; require_name: boolean; brand_logo_path: string | null };

const defaults: Settings = {
  widget_enabled: false,
  welcome_message: "Bonjour ! Comment pouvons-nous vous aider ?",
  accent_color: "#2563eb",
  require_name: false,
  brand_logo_path: null,
};

export function CustomerChatSettings() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [form, setForm] = useState<Settings>(defaults);
  const [saving, setSaving] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const createLogoUpload = useServerFn(createChatBrandLogoUpload);
  const query = useQuery({
    queryKey: ["customer-chat-settings", tenant.id],
    enabled: can("settings.manage"),
    queryFn: async () => {
      const { data, error } = await db.from("tenant_chat_settings")
        .select("widget_enabled,welcome_message,accent_color,require_name,brand_logo_path")
        .eq("tenant_id", tenant.id).maybeSingle();
      if (error) throw error;
      return data ? { ...defaults, ...data } as Settings : defaults;
    },
  });

  useEffect(() => { if (query.data) setForm(query.data); }, [query.data]);
  if (!can("settings.manage")) return null;

  async function save() {
    setSaving(true);
    try {
      const payload = {
        widget_enabled: form.widget_enabled,
        welcome_message: form.welcome_message.trim(),
        accent_color: form.accent_color,
        require_name: form.require_name,
        brand_logo_path: form.brand_logo_path,
        updated_at: new Date().toISOString(),
      };
      // Avoid upsert's implicit UPDATE of the primary-key tenant_id column.
      // The database deliberately grants UPDATE only on editable settings columns.
      const { data: existing, error: lookupError } = await db.from("tenant_chat_settings")
        .select("tenant_id")
        .eq("tenant_id", tenant.id)
        .maybeSingle();
      if (lookupError) throw lookupError;

      if (existing) {
        const { error } = await db.from("tenant_chat_settings")
          .update(payload)
          .eq("tenant_id", tenant.id);
        if (error) throw error;
      } else {
        const { error } = await db.from("tenant_chat_settings")
          .insert({ tenant_id: tenant.id, ...payload });
        if (error?.code === "23505") {
          // Another save may have created the row between the read and insert.
          const { error: retryError } = await db.from("tenant_chat_settings")
            .update(payload)
            .eq("tenant_id", tenant.id);
          if (retryError) throw retryError;
        } else if (error) {
          throw error;
        }
      }
      await qc.invalidateQueries({ queryKey: ["customer-chat-settings", tenant.id] });
      toast.success(form.widget_enabled ? "Le chat client est activé sur votre site public." : "Le chat client est désactivé.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'enregistrer les paramètres du chat.");
    } finally { setSaving(false); }
  }

  return <section className="space-y-5 rounded-2xl border bg-card p-6 shadow-soft">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></span><div><h2 className="text-lg font-bold">Chat natif avec vos clients</h2><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Ajoutez une bulle de discussion à votre site public ElooGo. Les messages restent dans votre espace privé, sans fournisseur externe de chat.</p></div></div>
      <Button onClick={() => void save()} disabled={saving || logoUploading || query.isLoading || !form.welcome_message.trim()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Enregistrer le chat</Button>
    </div>
    {query.isError && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Les paramètres du chat ne peuvent pas être chargés. Réessayez.</p>}
    <div className="flex items-center justify-between gap-4 rounded-xl border p-4"><div><p className="font-medium">Afficher le widget sur le site public</p><p className="mt-1 text-xs text-muted-foreground">Le widget apparaît après publication et activation de cette option.</p></div><Switch checked={form.widget_enabled} onCheckedChange={(value) => setForm((previous) => ({ ...previous, widget_enabled: value }))} /></div>
    <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div><p className="font-medium">Logo de votre entreprise</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Ajoutez votre logo PNG, JPG ou WebP (2 Mo maximum). Il sera affiché sur la page de chat publique après l'enregistrement.</p></div>
      <input ref={logoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { toast.error("Choisissez un logo JPG, PNG ou WebP."); event.target.value = ""; return; }
        if (file.size > 2 * 1024 * 1024) { toast.error("Le logo ne peut pas dépasser 2 Mo."); event.target.value = ""; return; }
        setLogoUploading(true);
        try {
          const upload = await createLogoUpload({ data: { tenantId: tenant.id, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp", size: file.size } });
          const { error } = await supabase.storage.from("media").uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type, upsert: false });
          if (error) throw new Error("upload_failed");
          setForm((previous) => ({ ...previous, brand_logo_path: upload.path }));
          toast.success("Logo téléversé. Enregistrez le chat pour le publier.");
        } catch {
          toast.error("Impossible de téléverser ce logo. Vérifiez vos droits et réessayez.");
        } finally {
          setLogoUploading(false);
          if (logoInputRef.current) logoInputRef.current.value = "";
        }
      }} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="button" variant="outline" disabled={logoUploading} onClick={() => logoInputRef.current?.click()}>{logoUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageCircle className="mr-2 h-4 w-4" />}{logoUploading ? "Téléversement…" : form.brand_logo_path ? "Remplacer le logo" : "Choisir un logo"}</Button>
        <span className="text-xs text-muted-foreground">{form.brand_logo_path ? "Un logo est prêt à être publié après enregistrement." : "Aucun logo personnalisé. Le nom de l'entreprise sera affiché."}</span>
        {form.brand_logo_path && <Button type="button" variant="ghost" size="sm" onClick={() => setForm((previous) => ({ ...previous, brand_logo_path: null }))}>Retirer</Button>}
      </div>
    </div>
    <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div><p className="font-medium">Page de chat dédiée à vos clients</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Partagez ce lien dans vos SMS, e-mails, profils sociaux ou sur vos supports. La page est optimisée pour les téléphones et reprend la couleur configurée ci-dessus. Activez le widget et publiez votre site pour recevoir les messages.</p></div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <code className="flex min-h-10 min-w-0 flex-1 items-center overflow-hidden rounded-lg border bg-background px-3 text-xs break-all">{typeof window !== "undefined" ? new URL(`/chat/${tenant.slug}`, window.location.origin).toString() : `/chat/${tenant.slug}`}</code>
        <Button type="button" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(new URL(`/chat/${tenant.slug}`, window.location.origin).toString()); toast.success("Lien de chat copié."); } catch { toast.error("Copie impossible. Sélectionnez le lien manuellement."); } }}><Copy className="mr-2 h-4 w-4" />Copier le lien</Button>
        <Button asChild variant="outline"><a href={`/chat/${tenant.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Prévisualiser</a></Button>
      </div>
    </div>
    <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div><p className="font-medium">Intégrer le chat sur votre propre site web</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Copiez ce code dans le HTML de votre site (WordPress, Shopify, site sur mesure, etc.). Le chat s’affichera dans un cadre responsive et les messages arriveront dans votre espace ElooGo.</p></div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg border bg-background p-3 text-xs leading-relaxed"><code>{'<iframe src="' + (typeof window !== "undefined" ? window.location.origin : "https://eloogo.app") + '/chat/' + tenant.slug + '" title="Chat ElooGo" width="100%" height="620" style="max-width:420px;border:0;border-radius:16px;overflow:hidden;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>'}</code></pre>
      <Button type="button" variant="outline" onClick={async () => {
        const code = '<iframe src="' + window.location.origin + '/chat/' + tenant.slug + '" title="Chat ElooGo" width="100%" height="620" style="max-width:420px;border:0;border-radius:16px;overflow:hidden;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
        try { await navigator.clipboard.writeText(code); toast.success("Code d’intégration copié. Collez-le dans le HTML de votre site."); }
        catch { toast.error("Copie impossible. Sélectionnez le code et copiez-le manuellement."); }
      }}><Copy className="mr-2 h-4 w-4" />Copier le code d’intégration</Button>
      <p className="text-xs text-muted-foreground">Avant l’intégration, activez le widget et enregistrez les paramètres. Vous pouvez aussi connecter votre propre domaine depuis la section « Domaines ».</p>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5 sm:col-span-2"><Label>Message d'accueil</Label><Input maxLength={500} value={form.welcome_message} onChange={(event) => setForm((previous) => ({ ...previous, welcome_message: event.target.value }))} /><p className="text-xs text-muted-foreground">{form.welcome_message.length}/500 caractères</p></div>
      <div className="space-y-1.5"><Label>Couleur du widget</Label><div className="flex items-center gap-3"><Input type="color" className="h-10 w-16 p-1" value={form.accent_color} onChange={(event) => setForm((previous) => ({ ...previous, accent_color: event.target.value }))} /><span className="text-sm text-muted-foreground">{form.accent_color}</span></div></div>
      <div className="flex items-center justify-between gap-4 rounded-xl border p-3"><div><p className="text-sm font-medium">Demander le nom du visiteur</p><p className="mt-1 text-xs text-muted-foreground">Le visiteur doit renseigner son nom avant d'envoyer un message.</p></div><Switch checked={form.require_name} onCheckedChange={(value) => setForm((previous) => ({ ...previous, require_name: value }))} /></div>
    </div>
    <div className="rounded-xl bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">Les sessions anonymes sont identifiées par un jeton aléatoire stocké côté navigateur de session et haché en base. Les visiteurs ne reçoivent jamais d'accès direct aux tables de messages.</div>
  </section>;
}
