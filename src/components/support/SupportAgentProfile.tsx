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
  const [professionalTitle, setProfessionalTitle] = useState("");
  const [signoff, setSignoff] = useState("Cordialement,");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error || !data.user) {
        toast.error("Impossible de charger le profil. Reconnectez-vous.");
        setLoading(false);
        return;
      }
      const metadata = data.user.user_metadata || {};
      setUserId(data.user.id);
      setName(String(metadata.display_name || metadata.full_name || metadata.name || ""));
      setAvatarUrl(String(metadata.avatar_url || metadata.picture || "") || null);
      setProfessionalTitle(String(metadata.professional_title || ""));
      setSignoff(String(metadata.email_signoff ?? "Cordialement,"));
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function refreshIdentity() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["platform-support-agents"] }),
      qc.invalidateQueries({ queryKey: ["platform-support-agents-public-visitor"] }),
      qc.invalidateQueries({ queryKey: ["platform-support-agents-contact-replies"] }),
      qc.invalidateQueries({ queryKey: ["eloogo-support-message-profiles"] }),
    ]);
  }

  async function uploadAvatar(file?: File) {
    if (!file || !userId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Choisissez une image JPG, PNG ou WebP.");
      return;
    }
    if (file.size < 1 || file.size > 3 * 1024 * 1024) {
      toast.error("L’image doit peser 3 Mo maximum.");
      return;
    }
    setUploading(true);
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = userId + "/" + Date.now() + "." + ext;
      const { error: uploadError } = await supabase.storage.from("eloogo-agent-avatars").upload(path, file, {
        upsert: false, contentType: file.type, cacheControl: "3600",
      });
      if (uploadError) throw uploadError;
      const url = supabase.storage.from("eloogo-agent-avatars").getPublicUrl(path).data.publicUrl;
      const { error: profileError } = await supabase.auth.updateUser({ data: { avatar_url: url } });
      if (profileError) throw profileError;
      setAvatarUrl(url);
      await refreshIdentity();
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
    if (!professionalTitle.trim()) return toast.error("Indiquez votre titre professionnel.");
    if (!signoff.trim()) return toast.error("Indiquez votre formule de politesse.");
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: {
          full_name: name.trim(),
          display_name: name.trim(),
          professional_title: professionalTitle.trim(),
          email_signoff: signoff.trim(),
        },
      });
      if (error) throw error;
      await refreshIdentity();
      toast.success("Votre identité professionnelle est enregistrée.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’enregistrer le profil.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="w-full min-w-0 space-y-5 border-y py-4 sm:py-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Identité professionnelle individuelle</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Ces informations sont propres à votre compte et apparaissent dans vos réponses aux entreprises, visiteurs et contacts, ainsi que dans vos e-mails ElooGo. Le logo officiel ElooGo reste géré séparément par l’administration.</p>
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted">
          {avatarUrl ? <img src={avatarUrl} alt="Votre photo de profil" className="h-full w-full object-cover" /> : <LogoMark className="h-10 w-10" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium">{name.trim() || "Agent ElooGo"}</p>
          <p className="mt-1 text-xs text-muted-foreground">Photo JPG, PNG ou WebP · 3 Mo maximum</p>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => void uploadAvatar(event.target.files?.[0])} />
          <Button type="button" variant="outline" size="sm" className="mt-2" disabled={loading || uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}
            {uploading ? "Envoi…" : "Changer la photo"}
          </Button>
        </div>
      </div>
      <form onSubmit={saveProfile} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="support-agent-name">Nom affiché</Label>
          <Input id="support-agent-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} placeholder="Prénom et nom" disabled={loading} />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="support-agent-title">Titre professionnel de signature</Label>
          <Input id="support-agent-title" value={professionalTitle} onChange={(event) => setProfessionalTitle(event.target.value)} maxLength={160} placeholder="Ex. Responsable du service client" disabled={loading} />
        </div>
        <div className="min-w-0 space-y-1.5 sm:col-span-2">
          <Label htmlFor="support-agent-signoff">Formule de politesse / clôture</Label>
          <Input id="support-agent-signoff" value={signoff} onChange={(event) => setSignoff(event.target.value)} maxLength={160} placeholder="Cordialement," disabled={loading} />
        </div>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" disabled={loading || saving || uploading || !name.trim() || !professionalTitle.trim() || !signoff.trim()}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Enregistrer mon identité
          </Button>
        </div>
      </form>
      <div className="max-w-[640px] border-t pt-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Aperçu de la signature</p>
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[5px] border bg-muted">{avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : <LogoMark className="h-8 w-8" />}</div>
          <div className="min-w-0 flex-1">
            <p className="font-sans text-[15px] leading-[22px] font-semibold">{name.trim() || "Votre nom"} <span className="font-normal uppercase text-muted-foreground">(ELOOGO)</span></p>
            <p className="mt-[3px] font-sans text-[13px] leading-5 text-muted-foreground">{signoff.trim() || "Cordialement,"}</p>
            <div className="mt-[35px] font-serif text-[14px] leading-[22px] text-[#2b2e2f]">
              <p className="mb-2">{signoff.trim() || "Cordialement,"}</p>
              <p className="mb-2">{name.trim() || "Votre nom"}{professionalTitle.trim() ? " | " + professionalTitle.trim() : ""}</p>
              <p>ELOOGO</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
