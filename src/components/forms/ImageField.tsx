import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Link2, Loader2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { db } from "@/lib/db";
import { createMediaPreviewUrls, createMediaUpload, createVideoConversionUpload, finalizeVideoConversion, cancelVideoConversion } from "@/lib/media.functions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { MediaPreviewImage } from "@/components/forms/MediaPreviewImage";

async function optimizeImage(file: File, forceJpeg = false): Promise<File> {
  if (!forceJpeg && (["image/svg+xml", "image/gif"].includes(file.type) || !file.type.startsWith("image/"))) return file;
  if (typeof createImageBitmap !== "function") {
    if (forceJpeg) throw new Error("jpeg_conversion_unavailable");
    return file;
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const maxDimension = forceJpeg ? 1800 : 1920;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      if (forceJpeg) throw new Error("jpeg_conversion_unavailable");
      return file;
    }
    const encode = async (quality: number) => {
      canvas.width = width;
      canvas.height = height;
      if (forceJpeg) {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
      }
      context.drawImage(bitmap!, 0, 0, width, height);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, forceJpeg ? "image/jpeg" : "image/webp", quality));
    };
    let blob = await encode(forceJpeg ? 0.88 : 0.82);
    if (forceJpeg && blob && blob.size > 5 * 1024 * 1024) {
      const reduce = Math.min(1, 1400 / Math.max(width, height));
      width = Math.max(1, Math.round(width * reduce));
      height = Math.max(1, Math.round(height * reduce));
      blob = await encode(0.78);
    }
    if (forceJpeg) {
      if (!blob || blob.type !== "image/jpeg" || blob.size > 5 * 1024 * 1024) throw new Error("jpeg_conversion_failed");
      const base = file.name.replace(/\.[^.]+$/, "") || "image";
      return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
    }
    if (!blob || blob.size >= file.size || blob.type !== "image/webp") return file;
    const base = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${base}.webp`, { type: "image/webp", lastModified: Date.now() });
  } catch (error) {
    if (forceJpeg) throw error;
    return file;
  } finally {
    bitmap?.close();
  }
}

/** Upload a file into the tenant's media folder, or paste a link — both supported. */
export function ImageField({ label, hint, value, onChange, tenantId, socialCompatible = false, allowVideo = false }: { label: string; hint?: string; value: string; onChange: (v: string) => void; tenantId: string; socialCompatible?: boolean; allowVideo?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"upload" | "url">("upload");
  const sign = useServerFn(createMediaUpload);
  const startVideoConversion = useServerFn(createVideoConversionUpload);
  const finishVideoConversion = useServerFn(finalizeVideoConversion);
  const stopVideoConversion = useServerFn(cancelVideoConversion);
  const preview = useServerFn(createMediaPreviewUrls);
  const onChangeRef = useRef(onChange);
  const previewRef = useRef(preview);
  const signRef = useRef(sign);
  const startVideoRef = useRef(startVideoConversion);
  const finishVideoRef = useRef(finishVideoConversion);
  const stopVideoRef = useRef(stopVideoConversion);
  const conversionRef = useRef("");

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  useEffect(() => { previewRef.current = preview; signRef.current = sign; startVideoRef.current = startVideoConversion; finishVideoRef.current = finishVideoConversion; stopVideoRef.current = stopVideoConversion; }, [preview, sign, startVideoConversion, finishVideoConversion, stopVideoConversion]);

  // Existing PNG/WebP/AVIF menu and catalogue images are converted once when opened
  // for editing, so users do not have to re-upload them to publish on Instagram.
  useEffect(() => {
    const prefix = "/api/public/media/";
    if (!socialCompatible || !value.startsWith(prefix) || /\.(mp4|mov|webm)(?:[?#]|$)/i.test(value)) return;
    const path = value.slice(prefix.length);
    const [folder, filename, ...extra] = path.split("/");
    if (folder !== tenantId || !filename || extra.length || /\.jpe?g$/i.test(filename)) return;
    if (conversionRef.current === value) return;
    conversionRef.current = value;
    let cancelled = false;
    const convertExisting = async () => {
      setBusy(true);
      try {
        const { urls } = await previewRef.current({ data: { tenantId, paths: [path] } });
        const signedUrl = urls[path];
        if (!signedUrl) throw new Error("media_preview_unavailable");
        const response = await fetch(signedUrl);
        if (!response.ok) throw new Error("media_download_failed");
        const blob = await response.blob();
        const source = new File([blob], filename, { type: blob.type || "image/webp" });
        const jpeg = await optimizeImage(source, true);
        const { path: jpegPath, token } = await signRef.current({ data: { tenantId, ext: "jpg" } });
        const { error } = await db.storage.from("media").uploadToSignedUrl(jpegPath, token, jpeg, { contentType: "image/jpeg", cacheControl: "31536000" });
        if (error) throw error;
        if (!cancelled) {
          onChangeRef.current(prefix + jpegPath);
          toast.success("Photo préparée automatiquement en JPEG pour Facebook et Instagram.");
        }
      } catch (error) {
        console.error("social image conversion", error);
        if (!cancelled) toast.error("Impossible de convertir cette photo. Importez une image JPG/JPEG pour la publication sociale.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    };
    void convertExisting();
    return () => { cancelled = true; if (conversionRef.current === value) conversionRef.current = ""; };
  }, [socialCompatible, value, tenantId]);
  async function upload(file: File) {
    const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/avif"];
    const videoTypes = ["video/mp4", "video/quicktime", "video/webm", "video/x-matroska", "video/x-msvideo", "video/avi", "video/3gpp", "video/mpeg", "video/mp2t"];
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const supportedVideoExtensions = ["mp4", "mov", "webm", "mkv", "avi", "3gp", "mpeg", "mpg", "ts"];
    const isVideo = allowVideo && (file.type.startsWith("video/") || videoTypes.includes(file.type) || supportedVideoExtensions.includes(extension));
    if (!imageTypes.includes(file.type) && !isVideo) return toast.error(allowVideo ? "Formats acceptés : JPG, PNG, WebP, AVIF, SVG, MP4, MOV, WebM, MKV, AVI et 3GP." : "Choisissez une image JPG, PNG, WebP, GIF, AVIF ou SVG.");
    const maxBytes = isVideo ? 180 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) return toast.error(isVideo ? "Vidéo source trop lourde (180 Mo maximum)." : "Image trop lourde (5 Mo maximum).");
    setBusy(true);
    try {
      if (isVideo) {
        const { uid, uploadURL } = await startVideoRef.current({ data: { tenantId, fileSize: file.size, fileName: file.name } });
        try {
          const form = new FormData();
          form.append("file", file, file.name);
          const uploaded = await fetch(uploadURL, { method: "POST", body: form });
          if (!uploaded.ok) {
            const details = await uploaded.text().catch(() => "");
            throw new Error(details.slice(0, 180) || "L'envoi de la vidéo vers le convertisseur a échoué.");
          }
          let convertedPath = "";
          for (let attempt = 0; attempt < 90; attempt += 1) {
            const result = await finishVideoRef.current({ data: { tenantId, uid } });
            if (result.status === "complete") { convertedPath = result.path; break; }
            await new Promise((resolve) => setTimeout(resolve, 4000));
          }
          if (!convertedPath) throw new Error("La conversion prend trop de temps. Réessayez avec une vidéo plus courte.");
          onChange(`/api/public/media/${convertedPath}`);
          toast.success("Vidéo convertie en MP4 H.264 et enregistrée dans ElooGo. Le fichier temporaire Stream a été supprimé.");
        } catch (conversionError) {
          await stopVideoRef.current({ data: { tenantId, uid } }).catch(() => null);
          throw conversionError;
        }
        return;
      }
      const optimized = socialCompatible ? await optimizeImage(file, true) : await optimizeImage(file);
      const fromName = optimized.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
      const fromType = optimized.type.split("/")[1]?.replace("svg+xml", "svg").replace("jpeg", "jpg").replace("quicktime", "mov") ?? "jpg";
      const ext = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif"].includes(fromName) ? fromName : fromType;
      const { path, token } = await sign({ data: { tenantId, ext } });
      const { error } = await db.storage.from("media").uploadToSignedUrl(path, token, optimized, { contentType: optimized.type, cacheControl: "31536000" });
      if (error) throw error;
      onChange(`/api/public/media/${path}`);
      toast.success(optimized !== file ? "Image optimisée et envoyée" : "Image envoyée");
    } catch (e) {
      console.error("upload", e);
      toast.error(e instanceof Error ? e.message : "Envoi impossible. Vérifiez le format et la taille du fichier.");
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
          {value ? (/\.(mp4|mov|webm|mkv|avi|3gp|mpeg|mpg|ts)(?:[?#]|$)/i.test(value) ? <video src={value.startsWith(tenantId + "/") ? "/api/public/media/" + value : value} className="h-full w-full object-cover" muted playsInline controls preload="metadata" /> : <MediaPreviewImage src={value} tenantId={tenantId} alt="" className="h-full w-full object-cover" />) : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
        </div>
        {mode === "upload" ? (
          <div className="flex flex-1 gap-2">
            <input ref={ref} type="file" accept={allowVideo ? "image/*,video/*,.mp4,.mov,.webm,.mkv,.avi,.3gp,.mpeg,.mpg,.ts" : "image/*"} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
            <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => ref.current?.click()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}{value ? (allowVideo ? "Remplacer le média" : "Remplacer l'image") : (allowVideo ? "Choisir une photo ou vidéo" : "Choisir une image")}
            </Button>
            {value && <Button type="button" variant="ghost" size="icon" aria-label="Retirer l'image" onClick={() => onChange("")}><X className="h-4 w-4" /></Button>}
          </div>
        ) : (
          <div className="relative flex-1"><Link2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="https://exemple.com/image.jpg" value={value} onChange={(e) => {
            const next = e.target.value;
            if (socialCompatible && /^https?:\/\//i.test(next)) {
              try {
                const pathname = new URL(next).pathname;
                const jpegImage = /\.jpe?g$/i.test(pathname);
                const videoFile = allowVideo && /\.(mp4|mov|webm|mkv|avi|3gp|mpeg|mpg|ts)$/i.test(pathname);
                if (!jpegImage && !videoFile) {
                  toast.error(allowVideo ? "Utilisez un lien direct vers une photo JPG/JPEG ou une vidéo MP4, MOV, WebM, MKV, AVI ou 3GP." : "Pour Facebook et Instagram, utilisez un lien direct vers une image JPG/JPEG ou importez la photo.");
                  return;
                }
              } catch {
                toast.error("Lien d’image invalide.");
                return;
              }
            }
            onChange(next);
          }} /></div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{hint ?? (allowVideo ? "Photo : JPG, PNG, WebP, AVIF ou SVG (5 Mo). Vidéo : MP4, MOV, WebM, MKV, AVI ou 3GP (180 Mo maximum avant conversion, 64 Mo après). La vidéo est normalisée côté serveur en MP4 H.264/AAC, puis stockée dans ElooGo." : "JPG, PNG, WebP, AVIF ou SVG — 5 Mo maximum.")}</p>
    </div>
  );
}
