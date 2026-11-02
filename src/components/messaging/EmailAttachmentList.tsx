import { Download, FileText, Image as ImageIcon } from "lucide-react";

export type EmailAttachment = {
  id: string;
  filename: string;
  content_type: string;
  size: number;
  is_image?: boolean;
  signed_url: string | null;
  sent_as_email?: boolean;
};

export function EmailAttachmentList({ attachments }: { attachments?: EmailAttachment[] | null }) {
  if (!attachments?.length) return null;
  return <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
    {attachments.map((file) => <a key={file.id} href={file.signed_url || undefined} target="_blank" rel="noreferrer" download={file.filename}
      className="group flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border bg-background p-2.5 transition-colors hover:bg-muted/50">
      {file.is_image && file.signed_url
        ? <img src={file.signed_url} alt={file.filename} loading="lazy" className="h-16 w-16 shrink-0 rounded-lg border object-cover"/>
        : <span className="grid h-16 w-16 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">{file.content_type?.startsWith("image/")?<ImageIcon className="h-6 w-6"/>:<FileText className="h-6 w-6"/>}</span>}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{file.filename}</span><span className="mt-1 block text-xs text-muted-foreground">{file.content_type} · {file.size<1024*1024?Math.max(1,Math.round(file.size/1024))+" Ko":(file.size/1024/1024).toFixed(1)+" Mo"}</span><span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary">{file.signed_url?"Ouvrir / télécharger":file.sent_as_email?"Envoyée par e-mail":"Fichier indisponible"} <Download className="h-3 w-3"/></span></span>
    </a>)}
  </div>;
}
