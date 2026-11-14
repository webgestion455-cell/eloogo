import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Loader2, Upload, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/app/$slug/communication-settings")({
  head: () => ({ meta: [{ title: "Identité des communications — ElooGo" }] }),
  component: CommunicationSettings,
});

async function uploadImage(file: File, tenantId: string) {
  if (!file.type.startsWith("image/") || file.size > 4 * 1024 * 1024) throw new Error("Image invalide ou supérieure à 4 Mo.");
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Session expirée. Reconnectez-vous.");
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
  const path = `${auth.user.id}/tenant-email/${tenantId}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("eloogo-agent-avatars").upload(path, file, { upsert: false, contentType: file.type, cacheControl: "3600" });
  if (error) throw new Error("Impossible de téléverser l’image.");
  return supabase.storage.from("eloogo-agent-avatars").getPublicUrl(path).data.publicUrl;
}

function CommunicationSettings() {
  const { tenant, role, can } = useTenant();
  const qc = useQueryClient();
  const owner = role === "owner";
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("");
  const [signature, setSignature] = useState("");
  const [signoff, setSignoff] = useState("Cordialement,");
  const [logo, setLogo] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  async function request(init?: RequestInit) {
    const { data } = await supabase.auth.getSession();
    if (!data.session?.access_token) throw new Error("Session expirée. Reconnectez-vous.");
    const response = await fetch("/api/internal/tenant-customer-email?tenantId=" + encodeURIComponent(tenant.id), {
      ...init, headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json", ...(init?.headers || {}) },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "La demande a échoué.");
    return result;
  }
  const profile = useQuery({ queryKey: ["tenant-customer-email-profile", tenant.id], queryFn: () => request() });
  useEffect(() => {
    const p = profile.data?.emailProfile;
    setName(p?.display_name || ""); setAvatar(p?.avatar_url || ""); setSignature(p?.signature || ""); setSignoff(p?.signoff ?? "Cordialement,"); setLogo(profile.data?.companyLogoUrl || "");
  }, [profile.data]);
  if (!can("messages.manage")) return <Forbidden />;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      await request({ method: "POST", body: JSON.stringify({ action: "save-profile", tenantId: tenant.id, displayName: name, avatarUrl: avatar || null, signature, signoff, ...(owner ? { companyLogoUrl: logo || null } : {}) }) });
      await qc.invalidateQueries({ queryKey: ["tenant-customer-email-profile", tenant.id] });
      toast.success("Identité des communications enregistrée.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Enregistrement impossible."); }
    finally { setSaving(false); }
  }
  async function choose(file: File | undefined, kind: "avatar" | "logo") {
    if (!file) return;
    if (kind === "logo" && !owner) return;
    setUploading(true);
    try { const url = await uploadImage(file, tenant.id); kind === "avatar" ? setAvatar(url) : setLogo(url); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Téléversement impossible."); }
    finally { setUploading(false); }
  }
  return <div className="mx-auto w-full max-w-4xl min-w-0 space-y-6">
    <PageHeader title="Identité des communications" desc="Personnalisez la présentation de vos e-mails envoyés aux clients." />
    <form onSubmit={save} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="border-b p-4 sm:p-6"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Mail className="h-5 w-5"/></span><div><h2 className="font-semibold">Votre identité professionnelle</h2><p className="text-sm text-muted-foreground">Ces informations accompagnent vos messages aux clients.</p></div></div></div>
      <div className="grid min-w-0 gap-5 p-4 sm:grid-cols-2 sm:p-6">
        <div className="space-y-2"><label className="text-sm font-medium">Photo de profil</label><div className="flex flex-wrap items-center gap-3"><img src={avatar || "https://eloogo.app/avatars/business.svg"} alt="" className="h-14 w-14 rounded-xl border object-cover"/><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted"><Upload className="h-4 w-4"/>Choisir une image<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={uploading} onChange={e=>{void choose(e.target.files?.[0],"avatar");e.currentTarget.value="";}}/></label></div></div>
        <label className="grid content-start gap-2 text-sm font-medium">Nom affiché<Input value={name} onChange={e=>setName(e.target.value)} maxLength={120} placeholder="Votre nom"/></label>
        <label className="grid gap-2 text-sm font-medium sm:col-span-2">Fonction ou signature courte<Input value={signature} onChange={e=>setSignature(e.target.value)} maxLength={300} placeholder="Conseiller clientèle"/></label>
        <label className="grid gap-2 text-sm font-medium sm:col-span-2">Formule de politesse<Input value={signoff} onChange={e=>setSignoff(e.target.value)} maxLength={80} placeholder="Cordialement,"/></label>
        <div className="space-y-3 sm:col-span-2"><div><h3 className="text-sm font-semibold">Logo de l’entreprise</h3><p className="text-sm text-muted-foreground">Logo commun affiché dans l’en-tête des e-mails.</p></div><div className="flex min-w-0 flex-wrap items-center gap-3">{logo ? <img src={logo} alt="Logo de l’entreprise" className="max-h-14 max-w-40 rounded-lg border bg-white p-2 object-contain"/> : <span className="grid h-14 w-14 place-items-center rounded-xl border text-muted-foreground"><ImageIcon className="h-5 w-5"/></span>}{owner ? <><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted"><Upload className="h-4 w-4"/>Choisir le logo<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={uploading} onChange={e=>{void choose(e.target.files?.[0],"logo");e.currentTarget.value="";}}/></label><Button type="button" variant="ghost" onClick={()=>setLogo("")}>Retirer le logo</Button></> : <p className="text-sm text-muted-foreground">Logo défini par le propriétaire. Sa modification lui est réservée.</p>}</div></div>
      </div>
      <div className="flex justify-end border-t p-4 sm:px-6"><Button type="submit" disabled={saving || uploading}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null}Enregistrer mon identité</Button></div>
    </form>
  </div>;
}
