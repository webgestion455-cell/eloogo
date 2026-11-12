import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { z } from "zod";
import { getPublicSite } from "@/lib/public-site.functions";
import { getPublicProduct } from "@/lib/public-product.functions";
import { SiteRenderer } from "@/modules/sites/SiteRenderer";
import type { CatalogProduct } from "@/modules/sites/product-catalog";

export const Route = createFileRoute("/s/$slug/produit/$productId")({
  validateSearch: z.object({ table: z.string().max(20).optional() }),
  loader: async ({ params }) => {
    const site = await getPublicSite({ data: { slug: params.slug } });
    if (!site) throw notFound();

    const productId = decodeURIComponentSafe(params.productId);
    let product = (site.records ?? []).find(
      (record) => record.kind === "product" && String(record.id) === productId,
    );

    // The public-site RPC deliberately caps its catalogue payload. Resolve the
    // selected product independently so direct links never depend on list order/limits.
    if (!product) {
      const fetched = await getPublicProduct({ data: { slug: params.slug, productId } });
      if (!fetched) throw notFound();
      product = {
        ...fetched,
        data: fetched.data as Record<string, string>,
      };
      site.records = [...(site.records ?? []), product];
    }

    return { site, product };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "Produit introuvable" }, { name: "robots", content: "noindex" }] };
    const { product, site } = loaderData;
    const description = String(product.data.description ?? site.content.seo.description ?? "").slice(0, 300);
    const title = `${product.title} — ${site.content.brand.name}`;
    const imageCandidate = product.data.image || product.data.image_url;
    const rawImage = typeof imageCandidate === "string" ? imageCandidate.trim() : "";
    const image = rawImage.startsWith("https://")
      ? rawImage
      : rawImage.startsWith("/api/public/media/")
        ? "https://eloogo.app" + rawImage
        : rawImage.startsWith(site.tenant.id + "/")
          ? "https://eloogo.app/api/public/media/" + rawImage
          : undefined;
    const canonical = "https://eloogo.app/s/" + encodeURIComponent(params.slug) + "/produit/" + encodeURIComponent(params.productId);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "product" },
        { property: "og:url", content: canonical },
        ...(product.amount != null ? [
          { property: "product:price:amount", content: String(product.amount) },
          { property: "product:price:currency", content: String(site.tenant.currency || "XOF") },
          { property: "product:availability", content: "in stock" },
        ] : []),
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        ...(image ? [{ property: "og:image", content: image }, { property: "og:image:secure_url", content: image }, { property: "og:image:alt", content: title }, { name: "twitter:image", content: image }] : []),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  notFoundComponent: ProductNotFound,
  errorComponent: () => (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground">
      <h1 className="text-xl font-semibold">Impossible de charger ce produit</h1>
      <p className="max-w-md text-sm text-muted-foreground">Une erreur temporaire empêche le chargement. Réessayez dans un instant.</p>
      <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-xl bg-foreground px-5 py-2.5 text-sm font-semibold text-background">Réessayer</button>
    </div>
  ),
  component: ProductPage,
});

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function ProductNotFound() {
  const { slug } = Route.useParams();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground">
      <h1 className="text-2xl font-semibold">Produit introuvable</h1>
      <p className="max-w-md text-sm text-muted-foreground">Ce produit n’est plus disponible ou le lien n’est pas valide.</p>
      <Link to="/s/$slug" params={{ slug }} className="font-semibold underline underline-offset-4">Retour à la boutique</Link>
    </div>
  );
}

function ProductPage() {
  const { site, product } = Route.useLoaderData();
  const { productId } = Route.useParams();
  const { table } = Route.useSearch();
  // Render the exact product resolved by the server loader. Do not re-resolve it
  // from a potentially differently serialized/capped public-site record list.
  return <SiteRenderer site={site} content={site.content} table={table} productId={productId} productRecord={product as CatalogProduct} />;
}
