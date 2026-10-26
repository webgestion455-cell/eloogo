import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Save, Loader2, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type Settings = { widget_enabled: boolean; welcome_message: string; accent_color: string; require_name: boolean };

const defaults: Settings = {
  widget_enabled: false,
  welcome_message: "Bonjour ! Comment pouvons-nous vous aider ?",
  accent_color: "#2563eb",
  require_name: false,
};

export function CustomerChatSettings() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [form, setForm] = useState<Settings>(defaults);
  const [saving, setSaving] = useState(false);
  const query = useQuery({
    queryKey: ["customer-chat-settings", tenant.id],
    enabled: can("settings.manage"),
    queryFn: async () => {
      const { data, error } = await db.from("tenant_chat_settings")
        .select("widget_enabled,welcome_message,accent_color,require_name")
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
        updated_at: new Date().toISOString(),
      };
      const { data: existing, error: readError } = await db.from("tenant_chat_settings")
        .select("tenant_id").eq("tenant_id", tenant.id).maybeSingle();
      if (readError) throw readError;
      const result = existing
        ? await db.from("tenant_chat_settings").update(payload).eq("tenant_id", tenant.id)
        : await db.from("tenant_chat_settings").insert({ tenant_id: tenant.id, ...payload });
      if (result.error) throw result.error;
      await qc.invalidateQueries({ queryKey: ["customer-chat-settings", tenant.id] });
      toast.success(form.widget_enabled ? "Le chat client est activé sur votre site public." : "Le chat client est désactivé.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'enregistrer les paramètres du chat.");
    } finally { setSaving(false); }
  }

  return <section className="space-y-5 rounded-2xl border bg-card p-6 shadow-soft">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></span><div><h2 className="text-lg font-bold">Chat natif avec vos clients</h2><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Ajoutez une bulle de discussion à votre site public ElooGo. Les messages restent dans votre espace privé, sans fournisseur externe de chat.</p></div></div>
      <Button onClick={() => void save()} disabled={saving || query.isLoading || !form.welcome_message.trim()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Enregistrer le chat</Button>
    </div>
    {query.isError && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Les paramètres du chat ne peuvent pas être chargés. Réessayez.</p>}
    <div className="flex items-center justify-between gap-4 rounded-xl border p-4"><div><p className="font-medium">Afficher le widget sur le site public</p><p className="mt-1 text-xs text-muted-foreground">Le widget apparaît après publication et activation de cette option.</p></div><Switch checked={form.widget_enabled} onCheckedChange={(value) => setForm((previous) => ({ ...previous, widget_enabled: value }))} /></div>
    <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div><p className="font-medium">Page de chat dédiée à vos clients</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Partagez ce lien dans vos SMS, e-mails, profils sociaux ou sur vos supports. La page est optimisée pour les téléphones et reprend la couleur configurée ci-dessus. Activez le widget et publiez votre site pour recevoir les messages.</p></div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <code className="flex min-h-10 min-w-0 flex-1 items-center overflow-hidden rounded-lg border bg-background px-3 text-xs break-all">{typeof window !== "undefined" ? new URL(`/chat/${tenant.slug}`, window.location.origin).toString() : `/chat/${tenant.slug}`}</code>
        <Button type="button" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(new URL(`/chat/${tenant.slug}`, window.location.origin).toString()); toast.success("Lien de chat copié."); } catch { toast.error("Copie impossible. Sélectionnez le lien manuellement."); } }}><Copy className="mr-2 h-4 w-4" />Copier le lien</Button>
        <Button asChild variant="outline"><a href={`/chat/${tenant.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Prévisualiser</a></Button>
      </div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5 sm:col-span-2"><Label>Message d'accueil</Label><Input maxLength={500} value={form.welcome_message} onChange={(event) => setForm((previous) => ({ ...previous, welcome_message: event.target.value }))} /><p className="text-xs text-muted-foreground">{form.welcome_message.length}/500 caractères</p></div>
      <div className="space-y-1.5"><Label>Couleur du widget</Label><div className="flex items-center gap-3"><Input type="color" className="h-10 w-16 p-1" value={form.accent_color} onChange={(event) => setForm((previous) => ({ ...previous, accent_color: event.target.value }))} /><span className="text-sm text-muted-foreground">{form.accent_color}</span></div></div>
      <div className="flex items-center justify-between gap-4 rounded-xl border p-3"><div><p className="text-sm font-medium">Demander le nom du visiteur</p><p className="mt-1 text-xs text-muted-foreground">Le visiteur doit renseigner son nom avant d'envoyer un message.</p></div><Switch checked={form.require_name} onCheckedChange={(value) => setForm((previous) => ({ ...previous, require_name: value }))} /></div>
    </div>
    <div className="rounded-xl bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">Les sessions anonymes sont identifiées par un jeton aléatoire stocké côté navigateur de session et haché en base. Les visiteurs ne reçoivent jamais d'accès direct aux tables de messages.</div>
  </section>;
}
