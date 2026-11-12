import { useEffect } from "react";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { getPublicSite } from "@/lib/public-site.functions";
import { getPublicSocialRecord } from "@/lib/public-social-record.functions";
import { formatMoney } from "@/lib/i18n";

export const Route = createFileRoute("/s/$slug/partage/$kind/$recordId")({
  loader: async ({ params }) => {
    if (params.kind !== "room" && params.kind !== "service") throw notFound();
    const [site, resolved] = await Promise.all([
      getPublicSite({ data: { slug: params.slug } }),
      getPublicSocialRecord({ data: { slug: params.slug, recordId: params.recordId, kind: params.kind } }),
    ]);
    if (!site || !resolved) throw notFound();
    return { site, tenant: resolved.tenant, record: resolved.record, kind: params.kind };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "Page introuvable" }, { name: "robots", content: "noindex" }] };
    const { tenant, record, kind } = loaderData;
    const title = record.title + " — " + tenant.name;
    const description = String(record.data.description || (kind === "room" ? "Découvrez cette chambre et réservez votre séjour." : "Découvrez ce service et prenez rendez-vous.")).slice(0, 300);
    const raw = String(record.data.image || record.data.image_url || "").trim();
    const image = raw.startsWith("https://") ? raw : raw.startsWith("/api/public/media/") ? "https://eloogo.app" + raw : raw.startsWith(tenant.id + "/") ? "https://eloogo.app/api/public/media/" + raw : undefined;
    const canonical = "https://eloogo.app/s/" + encodeURIComponent(params.slug) + "/partage/" + kind + "/" + encodeURIComponent(params.recordId);
    return {
      meta: [
        { title }, { name: "description", content: description },
        { property: "og:title", content: title }, { property: "og:description", content: description },
        { property: "og:type", content: "product" }, { property: "og:url", content: canonical },
        ...(record.amount != null ? [{ property: "product:price:amount", content: String(record.amount) }, { property: "product:price:currency", content: String(tenant.currency || "XOF") }] : []),
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        ...(image ? [{ property: "og:image", content: image }, { property: "og:image:secure_url", content: image }, { property: "og:image:alt", content: title }, { name: "twitter:image", content: image }] : []),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  notFoundComponent: () => <div className="flex min-h-screen items-center justify-center p-6 text-center"><div><h1 className="text-2xl font-semibold">Contenu introuvable</h1><p className="mt-2 text-muted-foreground">Ce contenu n’est plus publié ou disponible.</p><Link to="/s/$slug" params={{ slug: Route.useParams().slug }} className="mt-4 inline-block underline">Retour au site</Link></div></div>,
  component: SocialRecordLandingPage,
});

function SocialRecordLandingPage() {
  const { site, record, kind } = Route.useLoaderData();
  const raw = String(record.data.image || record.data.image_url || "").trim();
  const image = raw.startsWith("https://") ? raw : raw.startsWith("/api/public/media/") ? raw : raw.startsWith(site.tenant.id + "/") ? "/api/public/media/" + raw : "";
  const sectionType = kind === "room" ? "rooms" : "services";
  const section = (site.content.sections ?? []).find((entry) => entry.type === sectionType && entry.visible)
    ?? (site.content.sections ?? []).find((entry) => entry.type === sectionType);
  const destination = "/s/" + site.tenant.slug + (section?.id ? "/" + encodeURIComponent(section.id) : "") + "#social-record-" + encodeURIComponent(record.id);
  useEffect(() => {
    const timer = window.setTimeout(() => window.location.replace(destination), 180);
    return () => window.clearTimeout(timer);
  }, [destination]);
  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:py-14">
      <article className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border bg-card shadow-xl md:grid-cols-2">
        {image ? <img src={image} alt={record.title} className="h-72 w-full object-cover sm:h-96 md:h-full md:min-h-[520px]" /> : <div className="flex min-h-72 items-center justify-center bg-muted text-muted-foreground">Image non disponible</div>}
        <div className="flex flex-col justify-center p-6 sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">{site.tenant.name}</p>
          <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{record.title}</h1>
          {record.data.description && <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-muted-foreground">{String(record.data.description)}</p>}
          {record.amount != null && <p className="mt-6 text-2xl font-bold">{formatMoney(Number(record.amount), site.tenant.currency)}</p>}
          <a href={destination} className="mt-8 inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-6 py-3 font-semibold text-primary-foreground shadow-sm transition hover:opacity-90">{kind === "room" ? "Voir cette chambre" : "Voir ce service"}</a>
          <p className="mt-3 text-xs text-muted-foreground">Ouverture de la page publique à l’emplacement exact de ce contenu…</p>
        </div>
      </article>
    </main>
  );
}
