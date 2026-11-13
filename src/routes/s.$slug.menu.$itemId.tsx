import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { getPublicSite } from "@/lib/public-site.functions";
import { formatMoney } from "@/lib/i18n";

export const Route = createFileRoute("/s/$slug/menu/$itemId")({
  loader: async ({ params }) => {
    const site = await getPublicSite({ data: { slug: params.slug } });
    if (!site || site.tenant.sector !== "restaurant") throw notFound();
    const item = (site.items ?? []).find((entry) => String(entry.id) === decodeURIComponentSafe(params.itemId));
    if (!item) throw notFound();
    return { site, item };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "Plat introuvable" }, { name: "robots", content: "noindex" }] };
    const { site, item } = loaderData;
    const title = `${item.name} — ${site.tenant.name}`;
    const description = String(item.description || `Découvrez ${item.name} et commandez auprès de ${site.tenant.name}.`).slice(0, 300);
    const raw = String(item.image_url || "").trim();
    const image = raw.startsWith("https://") ? raw : raw.startsWith("/api/public/media/") ? "https://eloogo.app" + raw : raw.startsWith(site.tenant.id + "/") ? "https://eloogo.app/api/public/media/" + raw : undefined;
    const canonical = "https://eloogo.app/s/" + encodeURIComponent(params.slug) + "/menu/" + encodeURIComponent(params.itemId);
    return {
      meta: [
        { title }, { name: "description", content: description },
        { property: "og:title", content: title }, { property: "og:description", content: description },
        { property: "og:type", content: "product" }, { property: "og:url", content: canonical },
        { property: "product:price:amount", content: String(item.price) },
        { property: "product:price:currency", content: String(site.tenant.currency || "XOF") },
        { property: "product:availability", content: "in stock" },
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        ...(image ? [{ property: "og:image", content: image }, { property: "og:image:secure_url", content: image }, { property: "og:image:alt", content: title }, { name: "twitter:image", content: image }] : []),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  notFoundComponent: () => <div className="flex min-h-screen items-center justify-center p-6 text-center"><div><h1 className="text-2xl font-semibold">Plat introuvable</h1><p className="mt-2 text-muted-foreground">Ce plat n’est plus disponible.</p><Link to="/s/$slug" params={{ slug: Route.useParams().slug }} className="mt-4 inline-block underline">Retour au restaurant</Link></div></div>,
  component: MenuItemSocialPage,
});

function decodeURIComponentSafe(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function MenuItemSocialPage() {
  const { site, item } = Route.useLoaderData();
  const raw = String(item.image_url || "").trim();
  const image = raw.startsWith("https://") ? raw : raw.startsWith("/api/public/media/") ? raw : raw.startsWith(site.tenant.id + "/") ? "/api/public/media/" + raw : "";
  const menuSection = (site.content.sections ?? []).find((section) => section.type === "menu" && section.visible)
    ?? (site.content.sections ?? []).find((section) => section.type === "menu");
  const menuUrl = "/s/" + site.tenant.slug + (menuSection?.id ? "/" + encodeURIComponent(menuSection.id) : "") + "#menu-item-" + encodeURIComponent(item.id);
  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:py-14">
      <article className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border bg-card shadow-xl md:grid-cols-2">
        {image ? (/\\.(mp4|mov|webm)(?:[?#]|$)/i.test(image) ? <video src={image} aria-label={item.name} controls playsInline preload="metadata" className="h-72 w-full object-cover sm:h-96 md:h-full md:min-h-[520px]" /> : <img src={image} alt={item.name} className="h-72 w-full object-cover sm:h-96 md:h-full md:min-h-[520px]" />) : <div className="flex min-h-72 items-center justify-center bg-muted text-muted-foreground">Média non disponible</div>}
        <div className="flex flex-col justify-center p-6 sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">{site.tenant.name}</p>
          <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{item.name}</h1>
          {item.description && <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-muted-foreground">{item.description}</p>}
          <p className="mt-6 text-2xl font-bold">{formatMoney(Number(item.price), site.tenant.currency)}</p>
          <a href={menuUrl} className="mt-8 inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-6 py-3 font-semibold text-primary-foreground shadow-sm transition hover:opacity-90">Ouvrir ce plat dans Notre carte</a>
          <p className="mt-3 text-xs text-muted-foreground">Vous pouvez retrouver ce plat directement dans la carte du restaurant.</p>
        </div>
      </article>
    </main>
  );
}
