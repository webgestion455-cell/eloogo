import { createFileRoute, notFound, Link, Outlet, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getPublicSite } from "@/lib/public-site.functions";
import { getPublicProduct } from "@/lib/public-product.functions";
import { getPublicSocialRecord } from "@/lib/public-social-record.functions";
import type { CatalogProduct } from "@/modules/sites/product-catalog";
import { SiteRenderer } from "@/modules/sites/SiteRenderer";
import type { SiteContent } from "@/modules/sites/templates";
import { db } from "@/lib/db";
import { buildSectorStructuredData, serializeStructuredData } from "@/modules/sites/seo-schema";
import { createMediaPreviewUrls } from "@/lib/media.functions";

export const Route = createFileRoute("/s/$slug")({
  validateSearch: z.object({ table: z.string().max(20).optional(), preview: z.string().optional(), product: z.string().uuid().optional(), menuItem: z.string().uuid().optional(), recordKind: z.enum(["room", "service"]).optional(), recordId: z.string().uuid().optional(), socialImage: z.string().max(64).optional() }),
  loaderDeps: ({ search }) => ({ product: search.product, menuItem: search.menuItem, recordKind: search.recordKind, recordId: search.recordId, socialImage: search.socialImage }),
  loader: async ({ params, deps }) => {
    const site = await getPublicSite({ data: { slug: params.slug } });
    if (!site) throw notFound();
    const [product, record] = await Promise.all([
      deps.product ? getPublicProduct({ data: { slug: params.slug, productId: deps.product } }) : Promise.resolve(null),
      deps.recordKind && deps.recordId ? getPublicSocialRecord({ data: { slug: params.slug, kind: deps.recordKind, recordId: deps.recordId } }) : Promise.resolve(null),
    ]);
    const menuItem = deps.menuItem ? (site.items ?? []).find((item) => String(item.id) === deps.menuItem) ?? null : null;
    if (deps.product && !product) throw notFound();
    if (deps.menuItem && (!menuItem || site.tenant.sector !== "restaurant")) throw notFound();
    if ((deps.recordKind || deps.recordId) && !record) throw notFound();
    return { site, product, menuItem, record, socialImage: deps.socialImage };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "Site introuvable" }, { name: "robots", content: "noindex" }] };
    const { content, tenant } = loaderData.site;
    const selectedTitle = loaderData.product?.title || loaderData.menuItem?.name || loaderData.record?.record.title;
    const title = selectedTitle ? String(selectedTitle) + " — " + tenant.name : content.seo.title;
    const description = String(loaderData.product?.data.description || loaderData.menuItem?.description || loaderData.record?.record.data.description || content.seo.description).slice(0, 300);
    const fallbackImage = content.seo.ogImage?.startsWith("https://") ? content.seo.ogImage : undefined;
    const candidateImage = loaderData.product?.data?.image || loaderData.product?.data?.image_url || loaderData.menuItem?.image_url || loaderData.record?.record.data?.image || loaderData.record?.record.data?.image_url;
    const selectedImage = typeof candidateImage === "string" ? candidateImage : "";
    const ogImage = selectedImage.startsWith("https://")
      ? selectedImage
      : selectedImage.startsWith("/api/public/media/")
        ? "https://eloogo.app" + selectedImage
        : fallbackImage;
    const ogImageType = ogImage && /\\.jpe?g(?:[?#]|$)/i.test(ogImage) ? "image/jpeg"
      : ogImage && /\\.png(?:[?#]|$)/i.test(ogImage) ? "image/png"
      : ogImage && /\\.webp(?:[?#]|$)/i.test(ogImage) ? "image/webp"
      : undefined;
    const canonicalUrl = new URL("/s/" + encodeURIComponent(params.slug), "https://eloogo.app");
    if (loaderData.product) canonicalUrl.searchParams.set("product", String(loaderData.product.id));
    else if (loaderData.menuItem) canonicalUrl.searchParams.set("menuItem", String(loaderData.menuItem.id));
    else if (loaderData.record) {
      canonicalUrl.searchParams.set("recordKind", loaderData.record.kind);
      canonicalUrl.searchParams.set("recordId", String(loaderData.record.record.id));
    }
    if (loaderData.socialImage) canonicalUrl.searchParams.set("socialImage", loaderData.socialImage);
    const jsonLd = buildSectorStructuredData(tenant);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonicalUrl.toString() },
        { name: "twitter:card", content: "summary_large_image" },
        ...(ogImage ? [
          { property: "og:image", content: ogImage },
          { property: "og:image:secure_url", content: ogImage },
          { property: "og:image:alt", content: String(selectedTitle || tenant.name) },
          { name: "twitter:image", content: ogImage },
          ...(ogImageType ? [{ property: "og:image:type", content: ogImageType }] : []),
        ] : []),
      ],
      links: [{ rel: "canonical", href: canonicalUrl.toString() }],
      scripts: [{ type: "application/ld+json", children: serializeStructuredData(jsonLd) }],
    };
  },,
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

function mediaPath(value?: string) {
  const prefix = "/api/public/media/";
  return value?.startsWith(prefix) ? value.slice(prefix.length) : undefined;
}

function applyPreviewMedia(content: SiteContent, urls: Record<string, string>): SiteContent {
  const replace = (value?: string) => {
    if (!value) return value;
    const path = mediaPath(value);
    return path ? urls[path] ?? value : value;
  };
  return {
    ...content,
    brand: { ...content.brand, logoUrl: replace(content.brand.logoUrl) },
    hero: { ...content.hero, image: replace(content.hero.image) },
    gallery: content.gallery.map((image) => replace(image) ?? image),
    seo: { ...content.seo, ogImage: replace(content.seo.ogImage) },
    sections: content.sections.map((section) => ({ ...section, image: replace(section.image) })),
  };
}

function PublicSitePage() {
  const { site, product, menuItem, record } = Route.useLoaderData();
  const { table, preview } = Route.useSearch();
  const pathname = useLocation({ select: (location) => location.pathname });
  const isProductDetail = pathname.startsWith(`/s/${site.tenant.slug}/produit/`);
  const [draft, setDraft] = useState<SiteContent | null>(null);
  const resolvePreview = useServerFn(createMediaPreviewUrls);
  useEffect(() => {
    if (preview !== "draft") return;
    let active = true;
    // The draft itself is protected by tenant RLS. Private media is served through
    // short-lived signed URLs after a second server-side membership check.
    void db.from("sites").select("draft").eq("tenant_id", site.tenant.id).maybeSingle().then(async ({ data }) => {
      if (!data || !active) return;
      const content = data.draft as SiteContent;
      const values = [
        content.brand.logoUrl, content.hero.image, content.seo.ogImage,
        ...content.gallery, ...content.sections.map((section) => section.image),
      ];
      const paths = [...new Set(values.map(mediaPath).filter((path): path is string => Boolean(path)))];
      let urls: Record<string, string> = {};
      if (paths.length) {
        try { urls = (await resolvePreview({ data: { tenantId: site.tenant.id, paths } })).urls; }
        catch (error) { console.error("Impossible de charger les images du brouillon :", error); }
      }
      if (active) setDraft(applyPreviewMedia(content, urls));
    }).catch((error) => console.error("Impossible de charger le brouillon du site :", error));
    return () => { active = false; };
  }, [preview, site.tenant.id, resolvePreview]);
  // Product-detail routes share the public-site layout. Render the matched child route
  // instead of the homepage so its resolved product, recommendations and actions are visible.
  if (isProductDetail) return <Outlet />;
  if (product) return <SiteRenderer site={site} content={site.content} table={table} productId={product.id} productRecord={product as CatalogProduct} />;
  if (menuItem) { const section = site.content.sections.find((item) => item.type === "menu" && item.visible) ?? site.content.sections.find((item) => item.type === "menu"); return <SiteRenderer site={site} content={site.content} table={table} page={section?.id} />; }
  if (record) { const section = site.content.sections.find((item) => item.type === (record.kind === "room" ? "rooms" : "services") && item.visible) ?? site.content.sections.find((item) => item.type === (record.kind === "room" ? "rooms" : "services")); return <SiteRenderer site={site} content={site.content} table={table} page={section?.id} />; }
  return (
    <>
      {draft && <div className="sticky top-0 z-50 bg-brass py-1 text-center text-xs font-semibold text-brass-foreground">Aperçu du brouillon — non publié</div>}
      <SiteRenderer site={site} content={draft ?? site.content} table={table} />
    </>
  );
}
