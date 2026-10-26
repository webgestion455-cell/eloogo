import { useEffect, useId, useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { validateSupportImage } from "@/components/support/support-attachments";
type Props = { file: File | null; onChange: (file: File | null) => void; disabled?: boolean };
export function SupportImagePicker({ file, onChange, disabled = false }: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function chooseFile(next: File | undefined) {
    if (!next) return;
    const error = validateSupportImage(next);
    if (error) { toast.error(error); if (inputRef.current) inputRef.current.value = ""; return; }
    onChange(next);
  }
  return (
    <div className="min-w-0 space-y-2">
      <input ref={inputRef} id={inputId} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={disabled} onChange={(event) => chooseFile(event.currentTarget.files?.[0])} />
      <Button type="button" variant="outline" size="sm" className="h-9 gap-2 rounded-lg" disabled={disabled} aria-label={file ? "Remplacer l’image jointe" : "Joindre une image"} onClick={() => inputRef.current?.click()}><Paperclip className="h-4 w-4" /><span>{file ? "Changer l’image" : "Joindre une image"}</span></Button>
      {file && previewUrl && <div className="flex min-w-0 items-center gap-3 rounded-xl border bg-muted/30 p-2">
        <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border bg-background"><img src={previewUrl} alt="Aperçu de l’image à envoyer" className="h-full w-full object-cover" /></div>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{file.name}</p><p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} Mo · Image prête à envoyer</p></div>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" disabled={disabled} aria-label="Retirer l’image jointe" onClick={() => { onChange(null); if (inputRef.current) inputRef.current.value = ""; }}><X className="h-4 w-4" /></Button>
      </div>}
      {!file && <p className="text-[11px] text-muted-foreground">JPG, PNG ou WebP · 5 Mo maximum</p>}
    </div>
  );
}
