import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Link2, Loader2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { db } from "@/lib/db";
import { createMediaPreviewUrls, createMediaUpload } from "@/lib/media.functions";
import { prepareVideoForElooGo } from "@/lib/video.functions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { MediaPreviewImage } from "@/components/forms/MediaPreviewImage";

type UploadProgress = { percent: number; stage: string; speed?: number };

async function uploadWithProgress(path: string, token: string, file: File, onProgress: (progress: number, speed: number) => void): Promise<void> {
  const { data } = await db.auth.getSession();
  const accessToken = data.session?.access_token;
  const apiKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!accessToken || !apiKey) throw new Error("Session expirée. Reconnectez-vous puis réessayez.");
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const endpoint = db.storage.url + "/object/upload/sign/media/" + encodedPath + "?token=" + encodeURIComponent(token);
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const startedAt = Date.now();
    xhr.open("PUT", endpoint);
    xhr.setRequestHeader("apikey", apiKey);
    xhr.setRequestHeader("Authorization", "Bearer " + accessToken);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("Cache-Control", "max-age=31536000");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const elapsed = Math.max((Date.now() - startedAt) / 1000, 0.25);
      onProgress(Math.min(1, event.loaded / event.total), event.loaded / elapsed);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else {
        let message = "Échec de l’envoi du fichier vers le stockage.";
        try {
          const body = JSON.parse(xhr.responseText) as { message?: string; error?: string };
          message = body.message || body.error || message;
        } catch { /* keep fallback */ }
        reject(new Error(message));
      }
    };
    xhr.onerror = () => reject(new Error("Connexion interrompue pendant l’envoi. Vérifiez Internet puis réessayez."));
    xhr.onabort = () => reject(new Error("Envoi annulé."));
    xhr.send(file);
  });
}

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
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [videoPreviewSrc, setVideoPreviewSrc] = useState("");
  const [mode, setMode] = useState<"upload" | "url">("upload");
  const sign = useServerFn(createMediaUpload);
  const preview = useServerFn(createMediaPreviewUrls);
  const onChangeRef = useRef(onChange);
  const previewRef = useRef(preview);
  const signRef = useRef(sign);
  const conversionRef = useRef("");

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  useEffect(() => { previewRef.current = preview; signRef.current = sign; }, [preview, sign]);

  // Draft media is private: use a short-lived signed URL for editor previews.
  useEffect(() => {
    let active = true;
    setVideoPreviewSrc("");
    if (!/\.(mp4|mov|webm)(?:[?#]|$)/i.test(value)) return () => { active = false; };
    const prefix = "/api/public/media/";
    if (!value.startsWith(prefix)) {
      setVideoPreviewSrc(value.startsWith(tenantId + "/") ? prefix + value : value);
      return () => { active = false; };
    }
    const path = value.slice(prefix.length);
    void previewRef.current({ data: { tenantId, paths: [path] } })
      .then((result) => { if (active) setVideoPreviewSrc(result.urls[path] ?? ""); })
      .catch(() => { if (active) setVideoPreviewSrc(""); });
    return () => { active = false; };
  }, [value, tenantId]);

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
    const videoTypes = ["video/mp4", "video/quicktime", "video/webm"];
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const supportedVideoExtensions = ["mp4", "mov", "webm"];
    const isVideo = allowVideo && (videoTypes.includes(file.type) || supportedVideoExtensions.includes(extension));
    if (!imageTypes.includes(file.type) && !isVideo) return toast.error(allowVideo ? "Formats acceptés : JPG, PNG, WebP, AVIF, SVG, MP4, MOV et WebM." : "Choisissez une image JPG, PNG, WebP, GIF, AVIF ou SVG.");
    const maxBytes = isVideo ? 256 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) return toast.error(isVideo ? "Vidéo source trop lourde (256 Mo maximum)." : "Image trop lourde (5 Mo maximum).");
    setBusy(true);
    setUploadProgress({ percent: 1, stage: isVideo ? "Initialisation de la vidéo" : "Préparation du fichier" });
    try {
      if (isVideo) {
        // FFmpeg/WASM is an optional enhancement, never a prerequisite for uploading.
        // External CDN or browser-worker restrictions must not block a normal video upload.
        if (file.size > 50 * 1024 * 1024) {
          throw new Error("La vidéo dépasse la limite de stockage de 50 Mo. Choisissez un fichier plus léger.");
        }
        let uploadFile = file;
        let videoExt = extension;
        let converted = false;
        setUploadProgress({ percent: 3, stage: "Préparation de la vidéo" });
        try {
          const prepared = await prepareVideoForElooGo(file, (progress) => {
            setUploadProgress({ percent: Math.min(69, Math.round(4 + progress * 65)), stage: "Optimisation vidéo (facultative)" });
          });
          uploadFile = prepared.file;
          videoExt = "mp4";
          converted = prepared.info.converted;
        } catch (conversionError) {
          console.warn("FFmpeg indisponible ; conservation du fichier vidéo original.", conversionError);
          const fallbackTypes: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
          if (!fallbackTypes[extension]) throw conversionError;
          if (file.type && file.type !== fallbackTypes[extension]) {
            uploadFile = new File([file], file.name, { type: fallbackTypes[extension], lastModified: file.lastModified });
          }
          toast.info("La vidéo sera envoyée dans son format d’origine ; l’optimisation automatique est momentanément indisponible.");
        }
        if (!["mp4", "mov", "webm"].includes(videoExt)) throw new Error("Format vidéo non pris en charge. Utilisez MP4, MOV ou WebM.");
        if (uploadFile.size > 50 * 1024 * 1024) throw new Error("La vidéo dépasse 50 Mo. Réduisez sa durée ou sa qualité puis réessayez.");
        const { path, token } = await sign({ data: { tenantId, ext: videoExt } });
        setUploadProgress({ percent: 72, stage: "Envoi sécurisé vers ElooGo" });
        await uploadWithProgress(path, token, uploadFile, (progress, speed) => {
          setUploadProgress({ percent: Math.min(99, 72 + Math.round(progress * 27)), stage: "Envoi sécurisé vers ElooGo", speed });
        });
        onChange(`/api/public/media/${path}`);
        toast.success(converted ? "Vidéo optimisée en MP4 et enregistrée dans ElooGo." : "Vidéo enregistrée dans ElooGo.");
        return;
      }
      const optimized = socialCompatible ? await optimizeImage(file, true) : await optimizeImage(file);
      const fromName = optimized.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
      const fromType = optimized.type.split("/")[1]?.replace("svg+xml", "svg").replace("jpeg", "jpg").replace("quicktime", "mov") ?? "jpg";
      const ext = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif"].includes(fromName) ? fromName : fromType;
      const { path, token } = await sign({ data: { tenantId, ext } });
      setUploadProgress({ percent: 5, stage: "Envoi sécurisé vers ElooGo" });
      await uploadWithProgress(path, token, optimized, (progress, speed) => {
        setUploadProgress({ percent: Math.min(99, 5 + Math.round(progress * 94)), stage: "Envoi sécurisé vers ElooGo", speed });
      });
      onChange(`/api/public/media/${path}`);
      toast.success(optimized !== file ? "Image optimisée et envoyée" : "Image envoyée");
    } catch (e) {
      console.error("upload", e);
      toast.error(e instanceof Error ? e.message : "Envoi impossible. Vérifiez le format et la taille du fichier.");
    } finally { setBusy(false); setUploadProgress(null); }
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
          {value ? (/\.(mp4|mov|webm|mkv|avi|3gp|mpeg|mpg|ts)(?:[?#]|$)/i.test(value) ? <span className="px-1 text-center text-[11px] font-semibold text-muted-foreground">VIDÉO</span> : <MediaPreviewImage src={value} tenantId={tenantId} alt="" className="h-full w-full object-cover" />) : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
        </div>
        {mode === "upload" ? (
          <div className="flex flex-1 gap-2">
            <input ref={ref} type="file" accept={allowVideo ? "image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" : "image/*"} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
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
                  toast.error(allowVideo ? "Utilisez un lien direct vers une photo JPG/JPEG ou une vidéo MP4, MOV ou WebM." : "Pour Facebook et Instagram, utilisez un lien direct vers une image JPG/JPEG ou importez la photo.");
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
      {allowVideo && value && /\.(mp4|mov|webm|mkv|avi|3gp|mpeg|mpg|ts)(?:[?#]|$)/i.test(value) && (
        <div className="mt-3 space-y-2 rounded-xl border bg-muted/20 p-2 sm:p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">Aperçu vidéo</span>
            <span className="text-xs text-muted-foreground">Lecture et navigation disponibles</span>
          </div>
          {videoPreviewSrc ? (
            <video key={videoPreviewSrc} src={videoPreviewSrc} controls playsInline preload="metadata"
              className="aspect-video max-h-[420px] w-full rounded-lg bg-black object-contain"
              aria-label={label + " — aperçu vidéo"} />
          ) : (
            <div className="grid aspect-video w-full place-items-center rounded-lg bg-muted text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Chargement de la vidéo…</span>
            </div>
          )}
        </div>
      )}
      {busy && uploadProgress && (
        <div className="space-y-1.5 rounded-xl border bg-muted/40 p-3" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium">{uploadProgress.stage}</span>
            <span className="shrink-0 font-semibold tabular-nums">{uploadProgress.percent}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress.percent}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out" style={{ width: uploadProgress.percent + "%" }} />
          </div>
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>{uploadProgress.speed ? (uploadProgress.speed / (1024 * 1024)).toFixed(2) + " Mo/s" : "Veuillez patienter…"}</span>
            <span>Ne fermez pas cette fenêtre</span>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{hint ?? (allowVideo ? "Photo : JPG, PNG, WebP, AVIF ou SVG (5 Mo). Vidéo : MP4, MOV ou WebM (50 Mo maximum). L’optimisation automatique est appliquée lorsqu’elle est disponible." : "JPG, PNG, WebP, AVIF ou SVG — 5 Mo maximum.")}</p>
    </div>
  );
}
