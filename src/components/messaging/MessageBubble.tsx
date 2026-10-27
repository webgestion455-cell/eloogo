import type { ReactNode } from "react";
import { MessageBody } from "@/components/messaging/MessageBody";

export function MessageBubble({
  body,
  mine,
  createdAt,
  editedAt,
  deletedAt,
  tenantId,
  conversationId,
  actions,
}: {
  body: string;
  mine: boolean;
  createdAt: string;
  editedAt?: string | null;
  deletedAt?: string | null;
  tenantId: string;
  conversationId: string;
  actions?: ReactNode;
}) {
  const deleted = Boolean(deletedAt);
  return (
    <div className={`flex w-full ${mine ? "justify-end" : "justify-start"}`}>
      <article className={`min-w-0 max-w-[min(90%,44rem)] overflow-hidden rounded-2xl border px-4 py-3 text-sm leading-relaxed shadow-sm transition-shadow hover:shadow-md ${mine
        ? "rounded-br-md border-primary/20 bg-gradient-to-br from-primary to-primary/90 text-primary-foreground shadow-primary/10"
        : "rounded-bl-md border-border/70 bg-card text-card-foreground shadow-black/[0.03]"}`}>
        <MessageBody
          body={body}
          tenantId={tenantId}
          conversationId={conversationId}
          className={`[overflow-wrap:anywhere] [&_a]:underline [&_a]:underline-offset-2 [&_p]:my-1 ${deleted ? "italic opacity-70" : ""}`}
        />
        <footer className="mt-2 flex min-h-4 flex-wrap items-center justify-end gap-2 border-t border-current/10 pt-1.5 text-[10px] opacity-75">
          {editedAt && !deleted && <span>Modifié</span>}
          <time dateTime={createdAt}>{new Date(createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</time>
          {actions}
        </footer>
      </article>
    </div>
  );
}
