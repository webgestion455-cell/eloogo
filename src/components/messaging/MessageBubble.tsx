import type { ReactNode } from "react";
import { MessageBody } from "@/components/messaging/MessageBody";
import { formatMessageDate } from "@/lib/message-date";

function ProfileAvatar({ name }: { name: string }) {
  return (
    <span aria-label={"Profil de " + name} className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100 text-slate-500 sm:h-11 sm:w-11">
      <svg viewBox="0 0 48 48" aria-hidden="true" className="h-full w-full">
        <rect width="48" height="48" rx="12" fill="#f1f5f9" />
        <circle cx="24" cy="17" r="7" fill="none" stroke="currentColor" strokeWidth="2.8" />
        <path d="M10.5 38c1.7-7.1 6.5-10.8 13.5-10.8S35.8 30.9 37.5 38" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    </span>
  );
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
    <article style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} className="w-full min-w-0 border-b border-dotted border-slate-200 bg-background px-3 py-3 last:border-b-0 sm:px-4 sm:py-4">
      <div className="flex min-w-0 items-start gap-3">
        <ProfileAvatar name={author} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="break-words text-sm font-semibold text-[#1b1d1e]">{author}</h3>
            {authorSubtitle && <span className="text-[11px] text-[#2b2e2f]">{authorSubtitle}</span>}
          </div>
          <time dateTime={createdAt} className="mt-0.5 block text-[11px] leading-4 text-slate-500">{formatMessageDate(createdAt)}</time>
          <div className={`mt-3 w-full min-w-0 max-w-full overflow-hidden font-serif text-sm leading-[1.65] text-[#2b2e2f] [overflow-wrap:anywhere] [&_a]:text-blue-700 [&_a]:underline [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc ${deleted ? "italic opacity-70" : ""}`}>
            {deleted ? <p className="text-sm text-muted-foreground">Message masqué par la protection de sécurité ElooGo.</p> : <MessageBody body={body} tenantId={tenantId} conversationId={conversationId} />}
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
