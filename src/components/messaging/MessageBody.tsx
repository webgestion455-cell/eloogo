import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileAudio, FileImage, FileText, Loader2 } from "lucide-react";
import { getMessageMediaUrl } from "@/lib/message-media.functions";

type Attachment = { path: string; mimeType: string; fileName: string };

function decodeMessageEntities(value: string): string {
  const named: Record<string, string> = {
    amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " ", rsquo: "’", lsquo: "‘",
    rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", eacute: "é", Eacute: "É",
    egrave: "è", Egrave: "È", agrave: "à", Agrave: "À", ugrave: "ù", Ugrave: "Ù",
    ccedil: "ç", Ccedil: "Ç", ocirc: "ô", ecirc: "ê", icirc: "î", ucirc: "û",
  };
  return value.replace(/&(#(?:x[0-9a-f]+|[0-9]+)|[a-z][a-z0-9]+);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const hex = code[1]?.toLowerCase() === "x";
      const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
    }
    return named[code] ?? named[code.toLowerCase()] ?? entity;
  });
}

function parseAttachment(body: string): { attachment: Attachment; text: string } | null {
  const match = body.match(/^ELGOMEDIA1:([^\n]+)(?:\n\n([\s\S]*))?$/);
  if (!match) return null;
  try {
    const value = JSON.parse(decodeURIComponent(match[1])) as Partial<Attachment>;
    if (typeof value.path !== "string" || typeof value.mimeType !== "string" || typeof value.fileName !== "string") return null;
    return { attachment: value as Attachment, text: match[2] ?? "" };
  } catch {
    return null;
  }
}

/** Render message text with readable paragraph spacing and safe, clearly visible links. */
function inlineContent(text: string, keyPrefix: string): ReactNode[] {
  const pieces = text.split(/(https?:\/\/[^\s<>"']+)/gi);
  return pieces.map((piece, index) => {
    if (!/^https?:\/\//i.test(piece)) return piece;
    const trailing = piece.match(/[.,!?;:]+$/)?.[0] ?? "";
    const candidate = trailing ? piece.slice(0, -trailing.length) : piece;
    try {
      const url = new URL(candidate);
      if (url.protocol !== "https:" && url.protocol !== "http:") return piece;
      return (
        <span key={`${keyPrefix}-link-${index}`}>
          <a href={url.href} target="_blank" rel="noopener noreferrer nofollow"
            className="font-medium underline decoration-current/50 underline-offset-2 [overflow-wrap:anywhere] hover:decoration-current"
            aria-label={`Ouvrir le lien ${url.hostname} dans un nouvel onglet`}>{candidate}</a>{trailing}
        </span>
      );
    } catch {
      return piece;
    }
  });
}

function MessageAttachmentPreview({ attachment, tenantId, conversationId }: {
  attachment: Attachment; tenantId: string; conversationId: string;
}) {
  const getUrl = useServerFn(getMessageMediaUrl);
  const query = useQuery({
    queryKey: ["message-media-url", tenantId, conversationId, attachment.path],
    queryFn: () => getUrl({ data: { tenantId, conversationId, path: attachment.path } }),
    staleTime: 25 * 60 * 1000,
    retry: 1,
  });
  if (query.isLoading) return <div className="flex items-center gap-2 rounded-lg border p-3 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement de la pièce jointe…</div>;
  if (!query.data?.url) return <div className="flex items-center gap-2 rounded-lg border p-3 text-xs"><FileText className="h-4 w-4" />{attachment.fileName} <span className="text-muted-foreground">(indisponible)</span></div>;
  if (attachment.mimeType.startsWith("image/")) {
    // Keep private signed storage URLs as image sources, never as visible/clickable message links.
    // This avoids presenting an opaque storage URL as message content and reduces accidental sharing.
    return <figure className="max-w-full">
      <img src={query.data.url} alt={attachment.fileName} loading="lazy" decoding="async"
        className="max-h-72 max-w-full rounded-xl object-contain" />
      <figcaption className="mt-1 max-w-full truncate text-[11px] text-muted-foreground">{attachment.fileName}</figcaption>
    </figure>;
  }
  if (attachment.mimeType.startsWith("audio/")) {
    return <div className="max-w-full space-y-2 rounded-xl border bg-background/60 p-2">
      <div className="flex items-center gap-2 text-xs"><FileAudio className="h-4 w-4 shrink-0" /><span className="truncate">{attachment.fileName}</span></div>
      <audio controls preload="metadata" src={query.data.url} className="w-full max-w-[min(22rem,70vw)]" />
    </div>;
  }
  return <a href={query.data.url} target="_blank" rel="noopener noreferrer" className="underline">{attachment.fileName}</a>;
}

export function MessageBody({ body, className = "", tenantId, conversationId }: {
  body: string; className?: string; tenantId?: string; conversationId?: string;
}) {
  const parsed = parseAttachment(body);
  // Keep a signature separator attached to the sender name; the title remains free to wrap on narrow screens.
  const text = decodeMessageEntities(parsed?.text ?? body).replace(/[ \t]+\|(?=[ \t])/g, "\u00a0|");
  const paragraphs = text.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
  if (!paragraphs.length && !parsed) return null;
  return (
    <div style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className={`min-w-0 space-y-2 font-serif [overflow-wrap:anywhere] ${className}`}>
      {parsed && tenantId && conversationId
        ? <MessageAttachmentPreview attachment={parsed.attachment} tenantId={tenantId} conversationId={conversationId} />
        : parsed ? <div className="flex items-center gap-2 rounded-lg border p-2 text-xs"><FileText className="h-4 w-4" />Attachment: {parsed.attachment.fileName}</div>
        : null}
      {paragraphs.map((paragraph, index) => (
        <p key={`paragraph-${index}`} className="whitespace-pre-wrap break-words leading-relaxed">
          {inlineContent(paragraph, `p-${index}`)}
        </p>
      ))}
    </div>
  );
}
