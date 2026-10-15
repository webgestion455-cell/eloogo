import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Link2, Loader2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { db } from "@/lib/db";
import { createMediaUpload } from "@/lib/media.functions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { MediaPreviewImage } from "@/components/forms/MediaPreviewImage";

async function optimizeImage(file: File): Promise<File> {
  if (["image/svg+xml", "image/gif"].includes(file.type) || !file.type.startsWith("image/")) return file;
  if (typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) { bitmap.close(); return file; }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!blob || blob.size >= file.size || blob.type !== "image/webp") return file;
    const base = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${base}.webp`, { type: "image/webp", lastModified: Date.now() });
  } catch {
    return file;
  }
}

/** Upload a file into the tenant's media folder, or paste a link — both supported. */
export function ImageField({ label, hint, value, onChange, tenantId }: { label: string; hint?: string; value: string; onChange: (v: string) => void; tenantId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"upload" | "url">("upload");
  const sign = useServerFn(createMediaUpload);
  async function upload(file: File) {
    if (!["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/avif"].includes(file.type)) return toast.error("Choisissez une image JPG, PNG, WebP, GIF, AVIF ou SVG.");
    if (file.size > 5 * 1024 * 1024) return toast.error("Image trop lourde (5 Mo maximum).");
    setBusy(true);
    try {
      const optimized = await optimizeImage(file);
      const fromName = optimized.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
      const fromType = optimized.type.split("/")[1]?.replace("svg+xml", "svg").replace("jpeg", "jpg") ?? "jpg";
      const ext = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif"].includes(fromName) ? fromName : fromType;
      const { path, token } = await sign({ data: { tenantId, ext } });
      const { error } = await db.storage.from("media").uploadToSignedUrl(path, token, optimized, { contentType: optimized.type, cacheControl: "31536000" });
      if (error) throw error;
      onChange(`/api/public/media/${path}`);
      toast.success(optimized !== file ? "Image optimisée et envoyée" : "Image envoyée");
    } catch (e) {
      console.error("upload", e);
      toast.error("Envoi impossible. Vérifiez le format (JPG, PNG, WebP, SVG) et réessayez.");
    } finally { setBusy(false); }
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between"><Label>{label}</Label>
        <div className="flex gap-1 text-xs">
          <button type="button" onClick={() => setMode("upload")} className={`rounded-full px-2 py-0.5 ${mode === "upload" ? "bg-foreground text-background" : "text-muted-foreground"}`}>Importer</button>
          <button type="button" onClick={() => setMode("url")} className={`rounded-full px-2 py-0.5 ${mode === "url" ? "bg-foreground text-background" : "text-muted-foreground"}`}>Lien</button>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted">
          {value ? <MediaPreviewImage src={value} tenantId={tenantId} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
        </div>
        {mode === "upload" ? (
          <div className="flex flex-1 gap-2">
            <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
            <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => ref.current?.click()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}{value ? "Remplacer l'image" : "Choisir une image"}
            </Button>
            {value && <Button type="button" variant="ghost" size="icon" aria-label="Retirer l'image" onClick={() => onChange("")}><X className="h-4 w-4" /></Button>}
          </div>
        ) : (
          <div className="relative flex-1"><Link2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="https://exemple.com/image.jpg" value={value} onChange={(e) => onChange(e.target.value)} /></div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{hint ?? "JPG, PNG, WebP, AVIF ou SVG — 5 Mo maximum."}</p>
    </div>
  );
}
