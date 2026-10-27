import type { ReactNode } from "react";
import { MessageBody } from "@/components/messaging/MessageBody";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toLocaleUpperCase("fr-FR") || "E";
}

function formatMessageDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date indisponible";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(date);
}

export function MessageBubble({
  body, mine, createdAt, editedAt, deletedAt, tenantId, conversationId, actions,
  authorName, authorSubtitle,
}: {
  body: string;
  mine: boolean;
  createdAt: string;
  editedAt?: string | null;
  deletedAt?: string | null;
  tenantId: string;
  conversationId: string;
  actions?: ReactNode;
  authorName?: string;
  authorSubtitle?: string;
}) {
  const deleted = Boolean(deletedAt);
  const author = authorName?.trim() || (mine ? "Vous" : "Membre de l’équipe");
  return (
    <article className="w-full min-w-0 border-b border-dotted border-slate-200 bg-background px-3 py-3 last:border-b-0 sm:px-4 sm:py-4">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-label={"Profil de " + author} className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-sm border border-slate-200 bg-slate-100 text-sm font-semibold text-slate-600 sm:h-11 sm:w-11">
          {initials(author)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="break-words text-sm font-semibold text-[#1b1d1e]">{author}</h3>
            {authorSubtitle && <span className="text-[11px] text-slate-500">{authorSubtitle}</span>}
          </div>
          <time dateTime={createdAt} className="mt-0.5 block text-[11px] leading-4 text-slate-500">{formatMessageDate(createdAt)}</time>
          <div className={`mt-3 w-full min-w-0 max-w-full overflow-hidden text-sm leading-[1.65] text-[#2b2e2f] [overflow-wrap:anywhere] [&_a]:text-blue-700 [&_a]:underline [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc ${deleted ? "italic opacity-70" : ""}`}>
            <MessageBody body={body} tenantId={tenantId} conversationId={conversationId} />
          </div>
          <footer className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
            {editedAt && !deleted && <span>Modifié</span>}
            {deleted && <span>Message supprimé</span>}
            {actions}
          </footer>
        </div>
      </div>
    </article>
  );
}
