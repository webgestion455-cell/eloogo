import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { getPublicSite } from "@/lib/public-site.functions";
import { SiteRenderer } from "@/modules/sites/SiteRenderer";
import type { SiteContent } from "@/modules/sites/templates";
import { db } from "@/lib/db";

export const Route = createFileRoute("/s/$slug")({
  validateSearch: z.object({ table: z.string().max(20).optional(), preview: z.string().optional() }),
  loader: async ({ params }) => {
    const site = await getPublicSite({ data: { slug: params.slug } });
    if (!site) throw notFound();
    return { site };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "Site introuvable" }, { name: "robots", content: "noindex" }] };
    const { content, tenant } = loaderData.site;
    const img = content.seo.ogImage?.startsWith("https://") ? content.seo.ogImage : undefined;
    const jsonLd = {
      "@context": "https://schema.org", "@type": "Restaurant", name: tenant.name, telephone: tenant.phone, email: tenant.email,
      address: tenant.address ? { "@type": "PostalAddress", streetAddress: tenant.address, addressLocality: tenant.city, addressCountry: tenant.country } : undefined,
      servesCuisine: "Cuisine", priceRange: "$$", acceptsReservations: true,
    };
    return {
      meta: [
        { title: content.seo.title },
        { name: "description", content: content.seo.description },
        { property: "og:title", content: content.seo.title },
        { property: "og:description", content: content.seo.description },
        { property: "og:type", content: "restaurant" },
        { name: "twitter:card", content: "summary_large_image" },
        ...(img ? [{ property: "og:image", content: img }, { name: "twitter:image", content: img }] : []),
      ],
      links: [{ rel: "canonical", href: `/s/${params.slug}` }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(jsonLd) }],
    };
  },
  notFoundComponent: () => (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-semibold">Ce site n'existe pas</h1>
      <Link to="/" className="text-primary">Créer le vôtre avec ElooGo</Link>
    </div>
  ),
  errorComponent: () => (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Ce site ne peut pas se charger pour le moment</h1>
      <p className="max-w-md text-sm text-muted-foreground">Une erreur temporaire empêche le chargement. Réessayez dans un instant.</p>
      <button type="button" onClick={() => window.location.reload()} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background">Réessayer</button>
    </div>
  ),
  component: PublicSitePage,
});

function PublicSitePage() {
  const { site } = Route.useLoaderData();
  const { table, preview } = Route.useSearch();
  const [draft, setDraft] = useState<SiteContent | null>(null);
  useEffect(() => {
    if (preview !== "draft") return;
    // Draft preview is only readable by members of this tenant (enforced by RLS).
    db.from("sites").select("draft").eq("tenant_id", site.tenant.id).maybeSingle().then(({ data }) => data && setDraft(data.draft as SiteContent));
  }, [preview, site.tenant.id]);
  return (
    <>
      {draft && <div className="sticky top-0 z-50 bg-brass py-1 text-center text-xs font-semibold text-brass-foreground">Aperçu du brouillon — non publié</div>}
      <SiteRenderer site={site} content={draft ?? site.content} table={table} />
    </>
  );
}
