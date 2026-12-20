import { useMemo } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { AudioLines, Lock, Mic, ShieldCheck, Truck } from "lucide-react";
import { shopApi, type ShopCategory, type ShopProduct } from "@/modules/shop/api";
import { initials } from "@/modules/shop/format";
import { useShop } from "@/modules/shop/shop-context";
import { ProductCard, ProductGridSkeleton } from "@/components/shop/ProductCard";

type HomeSearch = { q?: string; category?: string };

export const Route = createFileRoute("/shop/")({
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    ...(typeof search["q"] === "string" && search["q"].trim()
      ? { q: search["q"].trim().slice(0, 100) }
      : {}),
    ...(typeof search["category"] === "string" && /^[0-9a-f-]{36}$/i.test(search["category"])
      ? { category: search["category"] }
      : {}),
  }),
  component: ShopHome,
});

function ShopHome() {
  const { t, lang } = useShop();
  const { q, category } = Route.useSearch();
  const navigate = useNavigate();

  const categoriesQuery = useQuery({
    queryKey: ["shop-categories"],
    queryFn: () => shopApi.categories(),
    staleTime: 300_000,
  });
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const name = (c: ShopCategory) =>
    (lang === "fr" ? c.name_fr || c.name_en : c.name_en || c.name_fr) || c.slug;
  const topLevel = useMemo(() => categories.filter((c) => !c.parent_id), [categories]);
  const selected = categories.find((c) => c.id === category) ?? null;
  const parentId = selected?.parent_id ?? selected?.id ?? null;
  const children = useMemo(
    () => (parentId ? categories.filter((c) => c.parent_id === parentId) : []),
    [categories, parentId],
  );
  const idsToFetch = useMemo(() => {
    if (!selected) return [] as string[];
    const kids = categories.filter((c) => c.parent_id === selected.id).map((c) => c.id);
    return [selected.id, ...kids.slice(0, 12)];
  }, [categories, selected]);

  const productsQuery = useInfiniteQuery({
    queryKey: ["shop-products", q ?? "", category ?? "", idsToFetch.length],
    initialPageParam: 0,
    enabled: !category || categories.length > 0,
    queryFn: async ({ pageParam }): Promise<{ items: ShopProduct[]; total: number }> => {
      if (idsToFetch.length > 1) {
        const pages = await Promise.all(
          idsToFetch.map((id) =>
            shopApi.products({ ...(q ? { q } : {}), category: id, limit: 24 }),
          ),
        );
        const unique = [
          ...new Map(pages.flatMap((p) => p.items).map((item) => [item.id, item])).values(),
        ];
        return { items: unique, total: unique.length };
      }
      const page = await shopApi.products({
        ...(q ? { q } : {}),
        ...(category ? { category } : {}),
        limit: 24,
        offset: pageParam,
      });
      return { items: page.items, total: page.total };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, p) => sum + p.items.length, 0);
      return idsToFetch.length > 1 || loaded >= last.total || last.items.length === 0
        ? undefined
        : loaded;
    },
  });
  const items = productsQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const total = productsQuery.data?.pages[0]?.total ?? 0;

  const setCategory = (id?: string) =>
    void navigate({
      to: "/shop",
      search: { ...(q ? { q } : {}), ...(id ? { category: id } : {}) },
    });
  const openVoice = () => window.dispatchEvent(new Event("shop:open-voice"));

  return (
    <>
      <section className="eg-hero">
        <div className="eg-grid-bg" aria-hidden />
        <div
          className="eg-orb"
          style={{ width: 280, height: 280, right: "6%", top: "-60px", background: "#d4a64a" }}
          aria-hidden
        />
        <div
          className="eg-orb"
          style={{
            width: 240,
            height: 240,
            left: "-60px",
            bottom: "-80px",
            background: "#0f9d7a",
            animationDelay: "-6s",
          }}
          aria-hidden
        />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.2fr_.8fr] md:py-24">
          <div className="eg-rise">
            <p
              className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold uppercase tracking-[.18em]"
              style={{ color: "var(--gold-2)" }}
            >
              <AudioLines className="h-3.5 w-3.5" aria-hidden />
              {t("hero_kicker")}
            </p>
            <h1 className="eg-display whitespace-pre-line text-4xl font-bold leading-[1.05] sm:text-6xl">
              {t("hero_title")}
            </h1>
            <p className="mt-5 max-w-xl text-base text-white/75 sm:text-lg">{t("hero_sub")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={openVoice}
                className="eg-gold-btn inline-flex min-h-14 items-center gap-3 rounded-full px-7 text-base"
              >
                <Mic className="h-5 w-5" aria-hidden />
                {t("hero_cta_voice")}
              </button>
              <a
                href="#catalogue"
                className="inline-flex min-h-14 items-center rounded-full border border-white/25 px-7 text-base font-bold hover:bg-white/10"
              >
                {t("hero_cta_browse")}
              </a>
            </div>
          </div>
          <ul
            className="eg-rise grid grid-cols-2 gap-3 self-end"
            style={{ animationDelay: "120ms" }}
          >
            {(
              [
                [ShieldCheck, t("trust_verified")],
                [Truck, t("trust_tracked")],
                [Lock, t("trust_pay")],
                [AudioLines, t("trust_voice")],
              ] as const
            ).map(([Icon, label]) => (
              <li
                key={label}
                className="rounded-2xl border border-white/10 bg-white/[.06] p-4 backdrop-blur"
              >
                <Icon className="mb-3 h-6 w-6" style={{ color: "var(--gold-2)" }} aria-hidden />
                <p className="text-sm font-bold">{label}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-10 sm:px-6" aria-labelledby="cat-title">
        <h2 id="cat-title" className="eg-display mb-4 text-2xl font-bold sm:text-3xl">
          {t("categories")}
        </h2>
        <div className="eg-scroll -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <button
            type="button"
            className="eg-chip"
            aria-pressed={!category}
            onClick={() => setCategory()}
          >
            {t("all")}
          </button>
          {topLevel.map((c) => (
            <button
              key={c.id}
              type="button"
              className="eg-chip"
              aria-pressed={parentId === c.id}
              onClick={() => setCategory(c.id)}
            >
              {name(c)}
            </button>
          ))}
        </div>
        {children.length > 0 ? (
          <div className="eg-scroll -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {children.map((c) => (
              <button
                key={c.id}
                type="button"
                className="eg-chip"
                style={{ padding: "7px 14px", fontSize: 13 }}
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
              >
                {name(c)}
              </button>
            ))}
          </div>
        ) : null}
        {!category && topLevel.length > 0 ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {topLevel.slice(0, 6).map((c, i) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className="eg-card eg-rise group relative aspect-[4/3] overflow-hidden text-left"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                {c.image_url ? (
                  <img
                    src={c.image_url}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                ) : (
                  <span
                    className="eg-display absolute inset-0 grid place-items-center text-4xl font-bold"
                    style={{
                      background: "linear-gradient(135deg,#f7ecd0,#efe6d2)",
                      color: "var(--gold)",
                    }}
                  >
                    {initials(name(c))}
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-8 text-sm font-bold text-white">
                  {name(c)}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </section>

      <section
        id="catalogue"
        className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-12 sm:px-6"
        aria-labelledby="prod-title"
      >
        <div className="mb-5 flex items-end justify-between gap-4">
          <h2 id="prod-title" className="eg-display text-2xl font-bold sm:text-3xl">
            {q ? `« ${q} »` : selected ? name(selected) : t("products")}
          </h2>
          {productsQuery.isSuccess ? (
            <p className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
              {total} {t("results")}
            </p>
          ) : null}
        </div>
        {productsQuery.isLoading ? <ProductGridSkeleton /> : null}
        {productsQuery.isError ? (
          <div className="eg-card p-8 text-center">
            <p className="font-bold">{t("error_catalog")}</p>
            <button
              type="button"
              onClick={() => void productsQuery.refetch()}
              className="eg-ink-btn mt-4 rounded-full px-6 py-3"
            >
              {t("retry")}
            </button>
          </div>
        ) : null}
        {productsQuery.isSuccess && items.length === 0 ? (
          <div className="eg-card p-10 text-center">
            <p className="eg-display text-xl font-bold">{t("empty_title")}</p>
            <p className="mt-2" style={{ color: "var(--muted)" }}>
              {t("empty_text")}
            </p>
            {q || category ? (
              <Link to="/shop" className="eg-ink-btn mt-5 inline-block rounded-full px-6 py-3">
                {t("all")}
              </Link>
            ) : null}
          </div>
        ) : null}
        {items.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {items.map((product, i) => (
              <ProductCard key={product.id} product={product} index={i} />
            ))}
          </div>
        ) : null}
        {productsQuery.hasNextPage ? (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => void productsQuery.fetchNextPage()}
              disabled={productsQuery.isFetchingNextPage}
              className="eg-ink-btn rounded-full px-8 py-4"
            >
              {productsQuery.isFetchingNextPage ? t("loading") : t("see_more")}
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
