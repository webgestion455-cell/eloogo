import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, LoaderCircle, MessageCircle } from "lucide-react";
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

  return <main className="h-[100dvh] min-h-0 overflow-hidden bg-background">
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-3 border-b px-3 py-2.5 sm:px-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-primary text-primary-foreground">{config.data.logoUrl ? <img src={config.data.logoUrl} alt="" className="h-full w-full bg-background object-contain" /> : <MessageCircle className="h-5 w-5" />}</span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{config.data.businessName || "Notre équipe"}</p><p className="text-xs text-muted-foreground">Messagerie client</p></div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 sm:text-xs"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Sécurisée</span>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden"><PublicCustomerChatWidget slug={slug} mode="page" /></div>
      <footer className="shrink-0 border-t px-3 py-1.5 text-center text-[10px] text-muted-foreground">Ne partagez pas de mots de passe ni de données bancaires sensibles. · Propulsé par ElooGo</footer>
    </div>
  </main>;
}
