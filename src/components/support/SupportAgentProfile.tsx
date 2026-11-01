import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2, Save, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogoMark } from "@/components/Logo";

export function SupportAgentProfile() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [userId, setUserId] = useState("");
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error || !data.user) {
        toast.error("Impossible de charger le profil. Reconnectez-vous.");
        setLoading(false);
        return;
      }
      setUserId(data.user.id);
      setName(String(data.user.user_metadata?.full_name || data.user.user_metadata?.name || ""));
      setAvatarUrl(String(data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture || "") || null);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function uploadAvatar(file?: File) {
    if (!file || !userId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Choisissez une image JPG, PNG ou WebP.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error("L’image doit peser 3 Mo maximum.");
      return;
    }
    setUploading(true);
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = userId + "/" + Date.now() + "." + ext;
      const { error: uploadError } = await supabase.storage.from("eloogo-agent-avatars").upload(path, file, { upsert: false, contentType: file.type, cacheControl: "3600" });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("eloogo-agent-avatars").getPublicUrl(path);
      const { error: profileError } = await supabase.auth.updateUser({ data: { avatar_url: data.publicUrl } });
      if (profileError) throw profileError;
      setAvatarUrl(data.publicUrl);
      await Promise.all([qc.invalidateQueries({ queryKey: ["platform-support-agents"] }), qc.invalidateQueries({ queryKey: ["eloogo-support-message-profiles"] })]);
      toast.success("Photo de profil mise à jour.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’envoyer la photo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return toast.error("Indiquez votre prénom et votre nom.");
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: name.trim() } });
      if (error) throw error;
      await Promise.all([qc.invalidateQueries({ queryKey: ["platform-support-agents"] }), qc.invalidateQueries({ queryKey: ["eloogo-support-message-profiles"] })]);
      toast.success("Profil enregistré.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’enregistrer le profil.");
    } finally { setSaving(false); }
  }

  return (
    <section className="rounded-2xl border bg-background p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Identité de l’expéditeur</h2>
          <p className="mt-1 text-sm text-muted-foreground">Votre nom et votre photo identifient vos réponses dans les discussions et les e-mails ElooGo. Le titre et la formule de clôture sont définis dans l’identité officielle des e-mails.</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden border bg-muted">
          {avatarUrl ? <img src={avatarUrl} alt="Votre photo de profil" className="h-full w-full object-cover" /> : <LogoMark className="h-10 w-10" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{name.trim() || "Agent ElooGo"}</p>
          <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · 3 Mo maximum</p>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => void uploadAvatar(event.target.files?.[0])} />
          <Button type="button" variant="outline" size="sm" className="mt-2" disabled={loading || uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}
            {uploading ? "Envoi…" : "Changer la photo"}
          </Button>
        </div>
      </div>
      <form onSubmit={saveProfile} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="support-agent-name">Prénom et nom</Label>
          <Input id="support-agent-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} placeholder="Ex. Elisabeth Adjo" disabled={loading} />
        </div>
        <Button type="submit" disabled={loading || saving || !name.trim()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Enregistrer</Button>
      </form>
    </section>
  );
}
