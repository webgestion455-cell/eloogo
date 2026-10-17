import type { ReactNode } from "react";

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

export function MessageBody({ body, className = "" }: { body: string; className?: string }) {
  const paragraphs = body.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
  if (!paragraphs.length) return null;
  return (
    <div className={`min-w-0 space-y-2 [overflow-wrap:anywhere] ${className}`}>
      {paragraphs.map((paragraph, index) => (
        <p key={`paragraph-${index}`} className="whitespace-pre-wrap break-words leading-relaxed">
          {inlineContent(paragraph, `p-${index}`)}
        </p>
      ))}
    </div>
  );
}
