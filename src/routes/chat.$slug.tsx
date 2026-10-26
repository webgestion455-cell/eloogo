import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, LoaderCircle, MessageCircle, ShieldCheck } from "lucide-react";
import { PublicCustomerChatWidget } from "@/components/sites/PublicCustomerChatWidget";
import { getPublicChatConfig } from "@/lib/customer-chat.functions";

export const Route = createFileRoute("/chat/$slug")({
  head: () => ({
    meta: [
      { title: "Chat client — ElooGo" },
      { name: "description", content: "Échangez directement avec l'équipe de cette entreprise via sa messagerie sécurisée." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PublicChatPage,
});

function PublicChatPage() {
  const { slug } = Route.useParams();
  const getConfig = useServerFn(getPublicChatConfig);
  const config = useQuery({
    queryKey: ["public-customer-chat-config", slug],
    queryFn: () => getConfig({ data: { slug } }),
    staleTime: 30_000,
    retry: 1,
  });

  if (config.isLoading) {
    return <main className="grid min-h-[100dvh] place-items-center bg-muted/20 px-5">
      <div className="flex items-center gap-3 text-sm text-muted-foreground"><LoaderCircle className="h-5 w-5 animate-spin" /> Chargement de la messagerie…</div>
    </main>;
  }

  if (config.isError || !config.data?.enabled) {
    return <main className="grid min-h-[100dvh] place-items-center bg-muted/20 px-5 py-10">
      <section className="w-full max-w-lg rounded-3xl border bg-card p-8 text-center shadow-soft">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-muted"><MessageCircle className="h-7 w-7 text-muted-foreground" /></span>
        <h1 className="mt-5 text-2xl font-semibold">Cette messagerie n'est pas disponible</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">L'entreprise a peut-être désactivé son chat ou le lien n'est plus actif. Vous pouvez réessayer plus tard ou visiter son site officiel.</p>
        <a href="https://eloogo.app" className="mt-6 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium hover:bg-muted">Découvrir ElooGo <ArrowUpRight className="h-4 w-4" /></a>
      </section>
    </main>;
  }

  const businessName = config.data.businessName || "Notre équipe";
  return <main className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-primary/10 via-background to-background px-3 py-5 sm:px-6 sm:py-8">
    <div className="mx-auto max-w-5xl">
      <header className="mb-5 flex flex-col gap-4 rounded-2xl border bg-card/90 p-4 shadow-soft backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl bg-primary text-primary-foreground">{config.data.logoUrl ? <img src={config.data.logoUrl} alt="" className="h-full w-full bg-background object-contain" /> : <MessageCircle className="h-6 w-6" />}</span>
          <div className="min-w-0"><p className="truncate text-lg font-semibold">{businessName}</p><p className="text-sm text-muted-foreground">Messagerie officielle · Support client</p></div>
        </div>
        <span className="inline-flex items-center gap-2 self-start rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 sm:self-auto"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Conversation sécurisée</span>
      </header>
      <section className="mb-5 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Nous sommes à votre écoute</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Comment pouvons-nous vous aider ?</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Écrivez directement à l'équipe de {businessName}. Votre conversation reste accessible dans cette session sur cet appareil.</p></div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 text-primary" /> Connexion protégée</div>
      </section>
      <PublicCustomerChatWidget slug={slug} mode="page" />
      <footer className="mt-5 flex flex-col gap-2 px-1 text-center text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:text-left"><span>Ne partagez pas de mots de passe ni de données bancaires sensibles dans le chat.</span><a href="https://eloogo.app" className="inline-flex items-center justify-center gap-1 hover:text-foreground">Propulsé par ElooGo <ArrowUpRight className="h-3 w-3" /></a></footer>
    </div>
  </main>;
}
