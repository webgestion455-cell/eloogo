import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SafeSupportHtml, isSupportHtml } from "@/components/support/SafeSupportHtml";
import { formatMessageDate } from "@/lib/message-date";

export type SupportAgentIdentity = {
  user_id: string;
  display_name: string;
  email?: string;
  role?: string;
  avatar_url?: string | null;
  professional_title?: string | null;
};

type SupportMessageCardProps = {
  senderType: "business" | "eloogo" | "visitor";
  senderId: string;
  body: string;
  createdAt: string;
  businessName: string;
  visitorName?: string;
  viewer?: "support" | "business";
  agent?: SupportAgentIdentity;
  compact?: boolean;
  attachmentPath?: string | null;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
};

function LinkifiedMessage({ text }: { text: string }) {
  const urlPattern = /(?<![@\w.-])(?:https?:\/\/[^\s<>]+|www\.[^\s<>]+|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s<>]*)?)/gi;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  for (const match of text.matchAll(urlPattern)) {
    const raw = match[0];
    const index = match.index ?? 0;
    let url = raw;
    let trailing = "";
    while (/[.,!?;:)}\]]$/.test(url)) { trailing = url.slice(-1) + trailing; url = url.slice(0, -1); }
    if (!url) continue;
    if (index > lastIndex) nodes.push(text.slice(lastIndex, index));
    const href = /^https?:\/\//i.test(url) ? url : "https://" + url;
    nodes.push(<a key={key++} href={href} target="_blank" rel="noopener noreferrer" className="break-words text-blue-700 underline decoration-blue-500/70 underline-offset-2 hover:text-blue-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">{url}</a>);
    if (trailing) nodes.push(trailing);
    lastIndex = index + raw.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return <>{nodes}</>;
}
function decodeMessageEntities(value: string) {
  const named: Record<string, string> = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", eacute: "é", Eacute: "É", egrave: "è", agrave: "à", ccedil: "ç" };
  return value.replace(/&(#(?:x[0-9a-f]+|[0-9]+)|[a-z][a-z0-9]+);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const hex = code[1]?.toLowerCase() === "x";
      const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
    }
    return named[code] ?? named[code.toLowerCase()] ?? entity;
  });
}
function cleanMessage(value: string) {
  return decodeMessageEntities(value).replace(/\\n/g, "\n").replace(/(?:\n\s*){2,}(?:Utilisez|Utilisez une ligne vide|Séparez les paragraphes)[^\n]*/gi, "").replace(/(?:Utilisez une ligne vide pour séparer les paragraphes|Séparez les paragraphes avec une ligne vide\.?)/gi, "").trim();
}
function ProfileAvatar({ name, src, business = false, brand = false }: { name: string; src?: string | null; business?: boolean; brand?: boolean }) {
  const base = "grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl sm:h-11 sm:w-11";
  const safeSrc = !business && src && /^https:\/\//i.test(src) ? src : null;
  if (safeSrc) return <img src={safeSrc} alt={"Photo de profil de " + name} loading="lazy" referrerPolicy="no-referrer" className={base + " object-cover"} />;
  if (brand) return <span aria-label="Profil de l’agent ElooGo" className={base}><LogoMark className="h-full w-full" /></span>;
  return (
    <span aria-label={business ? "Profil de l’entreprise " + name : "Profil de " + name} className={base + " text-slate-500"}>
      <svg viewBox="0 0 48 48" aria-hidden="true" className="h-full w-full">
        <rect width="48" height="48" rx="12" fill={business ? "#e8f1ff" : "#f1f5f9"} />
        {business ? (
          <g fill="none" stroke="#315b91" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 39h30M13 39V17l11-6 11 6v22M19 21h2m6 0h2M19 27h2m6 0h2M21 39V32h6v7" />
          </g>
        ) : (
          <g fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
            <circle cx="24" cy="17" r="7" />
            <path d="M10.5 38c1.7-7.1 6.5-10.8 13.5-10.8S35.8 30.9 37.5 38" />
          </g>
        )}
      </svg>
    </span>
  );
}

export function SupportMessageCard({ senderType, senderId, body, createdAt, businessName, visitorName, viewer = "support", agent, attachmentPath, attachmentName, attachmentMimeType }: SupportMessageCardProps) {
  const isBusiness = senderType === "business";
  const isVisitor = senderType === "visitor";
  const isSupport = senderType === "eloogo";
  const author = isBusiness ? (businessName || "Entreprise") : isVisitor ? (visitorName || "Visiteur") : (viewer === "business" ? "Support ElooGo" : (agent?.display_name?.trim() || "Équipe support ElooGo"));
  const cleanBody = cleanMessage(body);
  const isAttachmentPlaceholder = Boolean(attachmentPath) && (cleanBody === "Image jointe" || cleanBody === "[[ELOOGO_HTML_V1]]:<p>Image jointe</p>");
  const displayBody = isAttachmentPlaceholder ? "" : cleanBody;
  const showHtml = (isSupport || isBusiness) && Boolean(displayBody.trim()) && isSupportHtml(displayBody);
  const [signedImageUrl, setSignedImageUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [platformIdentity, setPlatformIdentity] = useState<{ signoff: string; title: string } | null>(null);

  useEffect(() => {
    if (!isSupport) return;
    let active = true;
    void supabase.from("platform_settings").select("email_default_signoff,email_default_title").eq("id", 1).maybeSingle()
      .then(({ data }) => {
        if (active && data) setPlatformIdentity({
          signoff: (data.email_default_signoff || "Cordialement,").trim(),
          title: (data.email_default_title || "Équipe ElooGo").trim(),
        });
      });
    return () => { active = false; };
  }, [isSupport]);

  useEffect(() => {
    let active = true;
    setSignedImageUrl(null);
    setImageError(false);
    if (!attachmentPath || !attachmentMimeType?.startsWith("image/")) return;
    void supabase.storage.from("eloogo-support-attachments").createSignedUrl(attachmentPath, 60 * 60)
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data?.signedUrl) setImageError(true);
        else setSignedImageUrl(data.signedUrl);
      })
      .catch(() => { if (active) setImageError(true); });
    return () => { active = false; };
  }, [attachmentPath, attachmentMimeType]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded]);

  return (
    <article data-sender-id={senderId} style={{ fontFamily: 'Verdana, Arial, sans-serif' }} className="w-full min-w-0 border-b border-solid border-slate-300 bg-background px-3 py-4 last:border-b-0 sm:px-4 sm:py-5">
      <div className="flex min-w-0 items-start gap-3">
        <ProfileAvatar name={author} src={isSupport ? agent?.avatar_url : null} business={isBusiness} brand={isSupport} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="break-words text-base font-semibold leading-6 text-[#1b1d1e]">{author}{isSupport && <span className="ml-1 font-normal uppercase text-[#2b2e2f]">(ELOOGO)</span>}</h3>
            {isBusiness && <span className="text-[11px] text-[#2b2e2f]">{viewer === "business" ? "Vous" : "Entreprise"}</span>}
            {isVisitor && <span className="text-[11px] text-slate-500">Visiteur</span>}
          </div>
          <time dateTime={createdAt} className="mt-1 block text-sm leading-5 text-slate-500">{formatMessageDate(createdAt)}</time>
          <div style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className="mt-3 w-full min-w-0 max-w-full overflow-hidden font-serif text-[14px] leading-[1.65] text-[#2b2e2f] [overflow-wrap:anywhere] [&_a]:text-blue-700 [&_a]:underline [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc">
            {showHtml ? <SafeSupportHtml body={displayBody} /> : displayBody ? <p className="whitespace-pre-wrap break-words"><LinkifiedMessage text={displayBody} /></p> : null}
            {attachmentPath && (
              <div className="mt-3 w-full max-w-full">
                {signedImageUrl ? (
                  <button type="button" onClick={() => setExpanded(true)} aria-label={"Afficher l’image en grand : " + (attachmentName || "Image jointe")} className="group block max-w-full overflow-hidden rounded-xl border bg-muted/20 text-left shadow-sm transition hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                    <img src={signedImageUrl} alt={attachmentName || "Image jointe"} loading="lazy" className="block h-auto max-h-[min(360px,55vh)] max-w-full w-auto rounded-xl object-contain" onError={() => setImageError(true)} />
                    <span className="block max-w-full truncate border-t bg-background/90 px-3 py-1.5 text-[11px] text-muted-foreground">{attachmentName || "Image jointe"} · Cliquer pour agrandir</span>
                  </button>
                ) : imageError ? (
                  <div className="inline-flex max-w-full items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">Image indisponible ou accès expiré.</div>
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-xs text-muted-foreground"><span className="h-3 w-3 animate-pulse rounded-full bg-muted-foreground/40" />Chargement de l’image…</div>
                )}
              </div>
            )}
          </div>
          {isSupport && (
            <div style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className="mt-[55px] flex flex-col text-[14px] leading-[1.7] text-[#2b2e2f]">
              <p className="m-0 mb-[8px]">{platformIdentity?.signoff || "Cordialement,"}</p>
              <p className="m-0 mb-[8px] font-medium">{author}<span className="font-normal"> | {platformIdentity?.title || agent?.professional_title?.trim() || "Spécialiste Senior du Service Client"}</span></p>
              <p className="m-0 font-normal">ELOOGO</p>
            </div>
          )}
        </div>
      </div>
      {expanded && signedImageUrl && (
        <div role="dialog" aria-modal="true" aria-label="Aperçu de l’image jointe" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 p-3 sm:p-6" onClick={() => setExpanded(false)}>
          <button type="button" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" aria-label="Fermer l’aperçu" onClick={() => setExpanded(false)}><X className="h-5 w-5" /></button>
          <img src={signedImageUrl} alt={attachmentName || "Image jointe"} className="max-h-[90dvh] max-w-full object-contain" onClick={(event) => event.stopPropagation()} />
        </div>
      )}
    </article>
  );
}
