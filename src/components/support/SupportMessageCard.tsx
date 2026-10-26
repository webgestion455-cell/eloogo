import { LogoMark } from "@/components/Logo";
import type { ReactNode } from "react";
import { SafeSupportHtml, isSupportHtml } from "@/components/support/SafeSupportHtml";

export type SupportAgentIdentity = {
  user_id: string;
  display_name: string;
  email?: string;
  role?: string;
  avatar_url?: string | null;
};

type SupportMessageCardProps = {
  senderType: "business" | "eloogo";
  senderId: string;
  body: string;
  createdAt: string;
  businessName: string;
  agent?: SupportAgentIdentity;
  compact?: boolean;
};

function firstName(value: string) {
  return value.trim().split(/\s+/)[0] || "ElooGo";
}
function firstLetter(value: string) {
  return value.trim().charAt(0).toLocaleUpperCase("fr-FR") || "E";
}
function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  // Intl defaults to the viewer's device time zone, including its current UTC/GMT offset.
  const datePart = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const zonePart = new Intl.DateTimeFormat("en-US", {
    timeZoneName: "shortOffset",
  }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
  return datePart + ", " + timePart + " " + zonePart;
}
function LinkifiedMessage({ text }: { text: string }) {
  const urlPattern = /(?<![@\\w.-])(?:https?:\\/\\/[^\\s<>]+|www\\.[^\\s<>]+|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}(?:\\/[^\\s<>]*)?)/gi;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(urlPattern)) {
    const raw = match[0];
    const index = match.index ?? 0;
    let url = raw;
    let trailing = "";
    while (/[.,!?;:)}\\]]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    if (!url) continue;
    if (index > lastIndex) nodes.push(text.slice(lastIndex, index));
    const href = /^https?:\\/\\//i.test(url) ? url : "https://" + url;
    nodes.push(
      <a key={key++} href={href} target="_blank" rel="noopener noreferrer" className="break-words text-blue-700 underline decoration-blue-500/70 underline-offset-2 hover:text-blue-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        {url}
      </a>,
    );
    if (trailing) nodes.push(trailing);
    lastIndex = index + raw.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return <>{nodes}</>;
}
function cleanMessage(value: string) {
  return value
    .replace(/\\n/g, "\n")
    .replace(/(?:\n\s*){2,}(?:Utilisez|Utilisez une ligne vide|Séparez les paragraphes)[^\n]*/gi, "")
    .replace(/(?:Utilisez une ligne vide pour séparer les paragraphes|Séparez les paragraphes avec une ligne vide\.?)/gi, "")
    .trim();
}
function SquareAvatar({ name, src, business = false }: { name: string; src?: string | null; business?: boolean }) {
  const square = "grid h-10 w-10 shrink-0 place-items-center overflow-hidden border border-slate-200 sm:h-11 sm:w-11";
  if (business) return <span aria-label={"Logo de " + name} className={square + " bg-slate-100 text-sm font-semibold text-slate-600"}>{firstLetter(name)}</span>;
  const safeSrc = src && /^https:\/\//i.test(src) ? src : null;
  if (safeSrc) return <img src={safeSrc} alt={"Photo de profil de " + name} loading="lazy" referrerPolicy="no-referrer" className={square + " object-cover"} />;
  return <span aria-label="Logo ElooGo" className={square + " bg-white"}><LogoMark className="h-8 w-8" /></span>;
}

/** Compact, responsive message presentation shared by the support workspace and business portal. */
export function SupportMessageCard({ senderType, senderId, body, createdAt, businessName, agent }: SupportMessageCardProps) {
  const isBusiness = senderType === "business";
  const author = isBusiness ? (businessName || "Entreprise") : firstName(agent?.display_name || "ElooGo");
  const cleanBody = cleanMessage(body);
  const showHtml = !isBusiness && isSupportHtml(cleanBody);
  return (
    <article data-sender-id={senderId} className="w-full min-w-0 border-b border-dotted border-slate-200 bg-background px-3 py-3 last:border-b-0 sm:px-4 sm:py-4">
      <div className="flex min-w-0 items-start gap-3">
        <SquareAvatar name={author} src={isBusiness ? null : agent?.avatar_url} business={isBusiness} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="break-words text-sm font-semibold text-[#1b1d1e]">{author}{!isBusiness && <span className="ml-1 font-medium text-[#2b2e2f]">(ElooGo)</span>}</h3>
            {isBusiness && <span className="text-[11px] text-slate-500">Entreprise</span>}
          </div>
          <time dateTime={createdAt} className="mt-0.5 block text-[11px] leading-4 text-slate-500">{formatDate(createdAt)}</time>
          {/* Keep body and signature in the exact same right-hand column as author and timestamp. */}
          <div className="mt-3 w-full min-w-0 max-w-full overflow-hidden text-sm leading-[1.65] text-[#2b2e2f] [overflow-wrap:anywhere] [&_a]:text-blue-700 [&_a]:underline [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc">
            {showHtml ? <SafeSupportHtml body={cleanBody} /> : <p className="whitespace-pre-wrap break-words"><LinkifiedMessage text={cleanBody} /></p>}
          </div>
          {!isBusiness && (
            <div className="mt-4 space-y-2 text-xs leading-5 text-[#2b2e2f]">
              <p>Cordialement,</p>
              <p className="font-medium">{author} <span className="font-normal">| Spécialiste du service client</span></p>
              <p className="pt-1 font-semibold tracking-wide text-[#2b2e2f]">ELOOGO</p>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
