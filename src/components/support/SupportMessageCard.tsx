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

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date indisponible";
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

function SafeAvatar({ name, src, business = false }: { name: string; src?: string | null; business?: boolean }) {
  // Business avatars intentionally remain blank, as requested. Only HTTPS profile images are rendered.
  if (business) {
    return <span aria-label="Photo de profil de l’entreprise non renseignée" className="h-11 w-11 shrink-0 rounded-full border-2 border-dashed border-slate-300 bg-slate-50 sm:h-12 sm:w-12" />;
  }
  const safeSrc = src && /^https:\/\//i.test(src) ? src : null;
  if (safeSrc) return <img src={safeSrc} alt={`Photo de profil de ${name}`} loading="lazy" referrerPolicy="no-referrer" className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover sm:h-12 sm:w-12" />;
  return <span aria-label={`Avatar de ${name}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 sm:h-12 sm:w-12">{name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? "").join("").toUpperCase() || "EG"}</span>;
}

/** Shared renderer: applying it to message history also formats all legacy conversations without rewriting stored data. */
export function SupportMessageCard({ senderType, senderId, body, createdAt, businessName, agent, compact = false }: SupportMessageCardProps) {
  const isBusiness = senderType === "business";
  const author = isBusiness ? (businessName || "Entreprise") : (agent?.display_name || "Équipe support ElooGo");
  const agentTitle = agent?.role === "admin" ? "Administrateur du support" : "Spécialiste du service client";
  const showHtml = !isBusiness && isSupportHtml(body);
  return (
    <article data-sender-id={senderId} className="w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {!isBusiness && (
        <div className="flex min-w-0 items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-3 sm:gap-3 sm:px-5">
          <LogoMark className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold tracking-tight text-slate-900">ElooGo</p>
            <p className="text-[11px] text-slate-500 sm:text-xs">Assistance clientèle</p>
          </div>
          <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-700 sm:text-xs">Réponse humaine</span>
        </div>
      )}
      <div className={`flex min-w-0 items-start gap-3 p-3 sm:gap-4 sm:p-5 ${compact ? "sm:p-4" : ""}`}>
        <SafeAvatar name={author} src={isBusiness ? null : agent?.avatar_url} business={isBusiness} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <h3 className="break-words text-sm font-semibold text-slate-900 sm:text-[15px]">{author}{!isBusiness && <span className="ml-1 font-medium text-slate-500">(ElooGo)</span>}</h3>
              <p className="mt-0.5 text-xs text-slate-500">{isBusiness ? "Entreprise" : agentTitle}</p>
            </div>
            <time dateTime={createdAt} className="max-w-full break-words text-[10px] leading-5 text-slate-500 sm:text-xs">{formatDate(createdAt)}</time>
          </div>
          <div className="mt-3 min-w-0 max-w-full overflow-hidden text-sm leading-6 text-slate-700 [overflow-wrap:anywhere] sm:mt-4 sm:text-[15px]">
            {showHtml ? <SafeSupportHtml body={body} /> : <p className="whitespace-pre-wrap break-words">{body}</p>}
          </div>
          <div className="mt-4 border-t border-slate-100 pt-3">
            {isBusiness ? (
              <p className="break-words text-xs font-semibold text-slate-700 sm:text-sm">{businessName || "Entreprise"}</p>
            ) : (
              <>
                <p className="break-words text-xs font-semibold text-slate-800 sm:text-sm">{author} <span className="font-normal text-slate-500">| {agentTitle}</span></p>
                <p className="mt-0.5 text-xs font-semibold text-slate-600">ElooGo</p>
                <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-500 sm:text-xs">
                  <a href="https://eloogo.app/" target="_blank" rel="noopener noreferrer" className="break-all font-medium text-indigo-600 underline-offset-2 hover:underline">eloogo.app</a>
                  <span aria-hidden="true">·</span>
                  <a href="https://eloogo.app/" target="_blank" rel="noopener noreferrer" className="break-words text-slate-500 underline-offset-2 hover:underline">Site officiel ElooGo</a>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
