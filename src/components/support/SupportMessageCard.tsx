import { LogoMark } from "@/components/Logo";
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
  return value.trim().split(/\s+/)[0] || "Service clientèle";
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date indisponible";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(date);
}

function cleanMessage(value: string) {
  return value
    .replace(/\\n/g, "\n")
    .replace(/(?:\n\s*){2,}(?:Utilisez|Utilisez une ligne vide|Séparez les paragraphes)[^\n]*/gi, "")
    .replace(/(?:Utilisez une ligne vide pour séparer les paragraphes|Séparez les paragraphes avec une ligne vide\.?)/gi, "")
    .trim();
}

function SquareAvatar({ name, src, business = false }: { name: string; src?: string | null; business?: boolean }) {
  const square = "h-10 w-10 shrink-0 border border-slate-200 object-cover sm:h-11 sm:w-11";
  if (business) {
    return <span aria-label="Photo de profil de l’entreprise non renseignée" className={`${square} border-dashed bg-slate-50`} />;
  }
  const safeSrc = src && /^https:\/\//i.test(src) ? src : null;
  if (safeSrc) return <img src={safeSrc} alt={`Photo de profil de ${name}`} loading="lazy" referrerPolicy="no-referrer" className={square} />;
  return <span aria-label={`Avatar de ${name}`} className={`${square} grid place-items-center bg-slate-100 text-xs font-semibold text-slate-600`}>{name.trim().slice(0, 1).toUpperCase() || "E"}</span>;
}

/** Shared professional message renderer. Existing messages use this presentation without modifying stored history. */
export function SupportMessageCard({ senderType, senderId, body, createdAt, businessName, agent, compact = false }: SupportMessageCardProps) {
  const isBusiness = senderType === "business";
  const author = isBusiness ? (businessName || "Entreprise") : firstName(agent?.display_name || "Service clientèle");
  const agentTitle = agent?.role === "admin" ? "Spécialiste du service client" : "Spécialiste du service client";
  const cleanBody = cleanMessage(body);
  const showHtml = !isBusiness && isSupportHtml(cleanBody);
  return (
    <article data-sender-id={senderId} className="w-full min-w-0 bg-white">
      {!isBusiness && (
        <div className="border-b border-dotted border-slate-300 px-3 pb-3 pt-4 sm:px-5">
          <div className="flex justify-center">
            <a href="https://eloogo.app/" target="_blank" rel="noopener noreferrer" aria-label="ElooGo — Site officiel">
              <LogoMark className="h-10 w-10" />
            </a>
          </div>
        </div>
      )}
      <div className={`flex min-w-0 items-start gap-3 border-b border-dotted border-slate-300 px-3 py-4 sm:gap-4 sm:px-5 ${compact ? "sm:py-4" : "sm:py-5"}`}>
        <SquareAvatar name={author} src={isBusiness ? null : agent?.avatar_url} business={isBusiness} />
        <div className="min-w-0 flex-1">
          <div className="min-w-0">
            <h3 className="break-words text-sm font-semibold text-[#1b1d1e] sm:text-[15px]">
              {author}{!isBusiness && <span className="ml-1 font-medium text-slate-500">(ElooGo)</span>}
            </h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">{isBusiness ? "Entreprise" : "Communication officielle"}</p>
            <time dateTime={createdAt} className="mt-0.5 block text-xs leading-5 text-slate-500">{formatDate(createdAt)}</time>
          </div>
          <div className="mt-4 min-w-0 max-w-full overflow-hidden text-sm leading-[1.65] text-[#2b2e2f] [overflow-wrap:anywhere] sm:text-[15px]">
            {showHtml ? <SafeSupportHtml body={cleanBody} /> : <p className="whitespace-pre-wrap break-words">{cleanBody}</p>}
          </div>
          <div className="mt-5 border-t border-dotted border-slate-300 pt-4 text-sm leading-[1.65] text-[#2b2e2f]">
            {isBusiness ? (
              <p className="break-words font-semibold">{businessName || "Entreprise"}</p>
            ) : (
              <>
                <p className="my-3">Cordialement,</p>
                <p className="my-3 font-semibold">{author} <span className="font-normal">| {agentTitle}</span></p>
                <p className="my-3 font-semibold">Service clientèle ElooGo</p>
                <p className="my-3"><a href="https://eloogo.app/" target="_blank" rel="noopener noreferrer" className="text-[#1769aa] no-underline">https://eloogo.app/</a></p>
                <div className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-[#666666]">
                  <p>ElooGo s’engage à assurer la sécurité de ses communications et à protéger les informations de ses utilisateurs. Pour votre sécurité, vérifiez toujours que vous consultez notre site officiel avant de communiquer des informations personnelles.</p>
                  <p className="mt-3"><a href="https://eloogo.app/" target="_blank" rel="noopener noreferrer" className="text-[#1769aa] underline">ElooGo — Site officiel</a><br /><span>© 2026 ElooGo. Tous droits réservés.</span></p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
