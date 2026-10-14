import { useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { createMediaUpload } from "@/lib/media.functions";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { UploadCloud, Image as ImageIcon, CheckCircle2, AlertCircle, X, Loader2 } from "lucide-react";

interface MultiImageFieldProps {
  bucket?: string;
  basePath: string;
  onUploaded: (urls: string[]) => void;
  maxFiles?: number;
  label?: string;
}

export function MultiImageField({
  bucket = "media",
  basePath,
  onUploaded,
  maxFiles = 100,
  label = "Sélectionner ou glisser plusieurs photos",
}: MultiImageFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const signMediaUpload = useServerFn(createMediaUpload);

  const handleFiles = async (files: FileList | File[]) => {
    const selected = Array.from(files);
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/avif"]);
    const list = selected.filter((file) => allowedTypes.has(file.type) && file.size <= 5 * 1024 * 1024);
    const rejected = selected.length - list.length;
    if (list.length === 0) {
      setErrorMsg(selected.length ? "Choisissez des images JPG, PNG, WebP, GIF, AVIF ou SVG de 5 Mo maximum." : null);
      return;
    }

    if (list.length > maxFiles) {
      setErrorMsg(`Vous pouvez ajouter au maximum ${maxFiles} image(s) supplémentaire(s) à votre galerie.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploading(true);
    setProgress(0);
    setErrorMsg(rejected ? `${rejected} fichier(s) ignoré(s) : format non pris en charge ou taille supérieure à 5 Mo.` : null);

    const uploadedUrls: (string | undefined)[] = new Array(list.length);
    let completedCount = 0;
    let failedCount = 0;

    const uploadOne = async (file: File, index: number) => {
      try {
        if (bucket === "media") {
          // Private media uses a server-issued signed upload URL and stays private until publication.
          const tenantId = basePath.split("/")[0] ?? "";
          if (!/^[0-9a-f-]{36}$/i.test(tenantId)) throw new Error("Identifiant d'entreprise invalide pour le téléversement.");
          const fromName = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
          const fromType = file.type.split("/")[1]?.replace("svg+xml", "svg").replace("jpeg", "jpg") ?? "jpg";
          const ext = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif"].includes(fromName) ? fromName : fromType;
          const { path, token } = await signMediaUpload({ data: { tenantId, ext } });
          const { error } = await supabase.storage.from("media").uploadToSignedUrl(path, token, file, {
            contentType: file.type,
            cacheControl: "31536000",
          });
          if (error) throw error;
          return `/api/public/media/${path}`;
        }

        const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
        const filePath = `${basePath}/${Date.now()}_${index}_${cleanName}`;
        const { data, error } = await supabase.storage.from(bucket).upload(filePath, file, {
          cacheControl: "3600",
          upsert: false,
        });
        if (error) throw error;
        const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(data.path);
        if (!pubData?.publicUrl) throw new Error("URL d'image indisponible");
        return pubData.publicUrl;
      } catch (error) {
        failedCount++;
        console.error("Upload error for file", file.name, error);
        return undefined;
      }
    };

    try {
      // A small worker pool keeps large galleries responsive without flooding storage.
      let nextIndex = 0;
      const worker = async () => {
        while (true) {
          const index = nextIndex++;
          if (index >= list.length) return;
          uploadedUrls[index] = await uploadOne(list[index]!, index);
          completedCount++;
          setProgress(Math.round((completedCount / list.length) * 100));
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, list.length) }, () => worker()));
      const successful = uploadedUrls.filter((url): url is string => Boolean(url));
      if (successful.length > 0) onUploaded(successful);

      const messages = [];
      if (failedCount > 0) messages.push(`${failedCount} image(s) n’ont pas pu être importées ; vous pouvez réessayer.`);
      if (rejected > 0) messages.push(`${rejected} fichier(s) ignoré(s) : format non pris en charge ou taille supérieure à 5 Mo.`);
      if (successful.length === 0 && messages.length === 0) messages.push("Aucune image n'a pu être téléchargée. Réessayez.");
      setErrorMsg(messages.length ? messages.join(" ") : null);
    } catch (err) {
      console.error("Multi upload error:", err);
      setErrorMsg(err instanceof Error ? err.message : "Erreur lors du téléchargement des images.");
    } finally {
      setUploading(false);
      setProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files) {
            handleFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => !uploading && fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
          dragOver
            ? "border-slate-900 bg-slate-50 scale-[0.99]"
            : "border-slate-200 hover:border-slate-400 bg-white"
        } ${uploading ? "opacity-60 cursor-not-allowed pointer-events-none" : ""}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
        />

        <div className="flex flex-col items-center justify-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-700 shadow-sm">
            {uploading ? (
              <Loader2 className="w-6 h-6 animate-spin text-slate-900" />
            ) : (
              <UploadCloud className="w-6 h-6 text-slate-800" />
            )}
          </div>
          <div className="text-sm font-bold text-slate-900">{label}</div>
          <p className="text-xs text-slate-500">
            JPG, PNG, WebP, GIF, AVIF ou SVG · 5 Mo maximum par image · sélection multiple.
          </p>
        </div>
      </div>

      {uploading && (
        <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
          <div className="flex justify-between text-xs font-semibold text-slate-700">
            <span>Import groupé en cours…</span>
            <span>{progress}%</span>
          </div>
          <Progress value={progress} className="h-2 rounded-full" />
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
