import { createFileRoute, notFound, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { getPublicSite } from "@/lib/public-site.functions";
import { SiteRenderer } from "@/modules/sites/SiteRenderer";

export const Route = createFileRoute("/s/$slug_/$page")({
  validateSearch: z.object({ table: z.string().max(20).optional() }),
  loader: async ({ params }) => {
    const site = await getPublicSite({ data: { slug: params.slug } });
    if (!site) throw notFound();
    const secs = Array.isArray(site.content?.sections) ? site.content.sections : [];
    const section = secs.find((s) => s.id === params.page && s.visible);
    if (!section) {
      // Hidden, renamed or legacy link: send visitors to the matching visible page, else home.
      const wanted = secs.find((s) => s.id === params.page)?.type ?? params.page;
      const preferredType = params.page === "request" && ["school", "clinic", "construction"].includes(site.tenant.sector)
        ? "request"
        : wanted;
      const alt = secs.find((s) => s.visible && s.type === preferredType)
        ?? secs.find((s) => s.visible && (site.tenant.sector === "school" ? s.type === "request" : false));
      if (alt) throw redirect({ to: "/s/$slug/$page", params: { slug: params.slug, page: alt.id } });
      throw redirect({ to: "/s/$slug", params: { slug: params.slug } });
    }
    return { site, title: section.title };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "Page introuvable" }, { name: "robots", content: "noindex" }] };
    const { content } = loaderData.site;
    const t = `${loaderData.title} — ${content.brand.name}`;
    return {
      meta: [{ title: t }, { name: "description", content: content.seo.description }, { property: "og:title", content: t }, { property: "og:description", content: content.seo.description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }],
      links: [{ rel: "canonical", href: `/s/${params.slug}/${params.page}` }],
    };
  },
  notFoundComponent: () => <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center"><h1 className="text-2xl font-semibold">Page introuvable</h1><Link to="/" className="underline">ElooGo</Link></div>,
  errorComponent: () => (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Cette page ne peut pas se charger pour le moment</h1>
      <p className="max-w-md text-sm text-muted-foreground">Une erreur temporaire empêche le chargement. Réessayez dans un instant.</p>
      <button type="button" onClick={() => window.location.reload()} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background">Réessayer</button>
    </div>
  ),
  component: Page,
});

function Page() {
  const { site } = Route.useLoaderData();
  const { page } = Route.useParams();
  const { table } = Route.useSearch();
  return <SiteRenderer site={site} content={site.content} table={table} page={page} />;
}
