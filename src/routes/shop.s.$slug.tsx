import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { shopApi } from "@/modules/shop/api";
import { initials } from "@/modules/shop/format";
import { useShop } from "@/modules/shop/shop-context";
import { ProductCard, ProductGridSkeleton } from "@/components/shop/ProductCard";

export const Route = createFileRoute("/shop/s/$slug")({ component: StorePage });

function StorePage() {
  const { slug } = Route.useParams();
  const { t } = useShop();
  const query = useQuery({
    queryKey: ["shop-store", slug],
    queryFn: () => shopApi.store(slug),
    retry: false,
  });
  const store = query.data?.store;
  return (
    <>
      <section className="eg-hero">
        <div className="eg-grid-bg" aria-hidden />
        <div className="relative mx-auto flex max-w-7xl items-center gap-5 px-4 py-12 sm:px-6">
          <span className="eg-mic eg-display h-20 w-20 text-3xl font-bold">
            {initials(store?.name ?? "E")}
          </span>
          <div>
            <p
              className="text-xs font-bold uppercase tracking-[.2em]"
              style={{ color: "var(--gold-2)" }}
            >
              {t("store_title")}
            </p>
            <h1 className="eg-display text-3xl font-bold sm:text-5xl">
              {store?.name ?? (query.isError ? t("store_missing") : t("loading"))}
            </h1>
            {store?.description ? (
              <p className="mt-2 max-w-2xl text-white/75">{store.description}</p>
            ) : null}
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        {query.isLoading ? <ProductGridSkeleton /> : null}
        {query.data ? (
          <div className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {query.data.products.map((p, i) => (
              <ProductCard key={p.id} product={p} index={i} />
            ))}
          </div>
        ) : null}
      </section>
    </>
  );
}
