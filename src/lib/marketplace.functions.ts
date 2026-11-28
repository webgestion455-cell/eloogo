import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const inputSchema = z.object({
  search: z.string().trim().max(100).optional().default(""),
  category: z.string().trim().max(80).optional().default(""),
  offset: z.number().int().min(0).max(10000).optional().default(0),
  minPrice: z.number().nonnegative().optional(),
  maxPrice: z.number().nonnegative().optional(),
  availableOnly: z.boolean().optional().default(false),
  sellerId: z.string().uuid().optional(),
  location: z.string().trim().max(80).optional().default(""),
  sort: z.enum(["newest", "price-asc", "price-desc", "name"]).optional().default("newest"),
});

export const getMarketplaceCatalog = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }) => {
    if (data.minPrice !== undefined && data.maxPrice !== undefined && data.minPrice > data.maxPrice) {
      throw new Error("invalid_price_range");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: products, error } = await (supabaseAdmin as any).rpc("get_marketplace_catalog_v2", {
      p_search: data.search || null,
      p_category: data.category || null,
      p_limit: 60,
      p_offset: data.offset,
      p_min_price: data.minPrice ?? null,
      p_max_price: data.maxPrice ?? null,
      p_available_only: data.availableOnly,
      p_seller_id: data.sellerId ?? null,
      p_location: data.location || null,
      p_sort: data.sort,
    });
    if (error) {
      console.error("Marketplace catalogue lookup failed:", error);
      throw new Error("marketplace_catalog_unavailable");
    }
    return (products ?? []).map((item: Record<string, unknown>) => ({
      id: String(item.product_id),
      tenantId: item.tenant_id == null ? null : String(item.tenant_id),
      sellerId: item.seller_id == null ? null : String(item.seller_id),
      sourceType: String(item.source_type ?? "eloogo"),
      tenantName: String(item.tenant_name ?? "Boutique ElooGo"),
      tenantSlug: String(item.tenant_slug ?? ""),
      title: String(item.title ?? "Produit"),
      amount: item.amount == null ? null : Number(item.amount),
      currency: String(item.currency ?? "XOF"),
      category: String(item.category ?? ""),
      image: (() => { const raw = typeof item.image_url === "string" ? item.image_url.trim() : ""; const tenantId = String(item.tenant_id ?? ""); return raw.startsWith("https://") ? raw : raw.startsWith("/api/public/media/") ? "https://eloogo.app" + raw : tenantId && raw.startsWith(tenantId + "/") ? "https://eloogo.app/api/public/media/" + raw : ""; })(),
      description: String(item.description ?? ""),
      createdAt: String(item.created_at ?? ""),
      quantity: item.quantity == null ? null : Number(item.quantity),
      available: Boolean(item.available),
      sellerVerified: Boolean(item.seller_verified),
      sellerCity: String(item.seller_city ?? ""),
      sellerCountry: String(item.seller_country ?? ""),
    }));
  });


const storeListInputSchema = z.object({
  limit: z.number().int().min(1).max(30).optional().default(8),
});

export const getMarketplaceStores = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => storeListInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: sellers, error } = await (supabaseAdmin as any)
      .from("marketplace_sellers")
      .select("id,tenant_id,seller_type,store_name,store_slug,description,logo_url,banner_url,country,city,verified_at,created_at,status")
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      console.error("Marketplace storefront discovery failed:", error);
      throw new Error("marketplace_stores_unavailable");
    }
    const tenantIds = [...new Set((sellers ?? []).filter((seller: any) => seller.seller_type === "eloogo" && seller.tenant_id).map((seller: any) => String(seller.tenant_id)))];
    const externalSellerIds = (sellers ?? []).filter((seller: any) => seller.seller_type === "external").map((seller: any) => String(seller.id));
    const [tenantResult, siteResult, tenantProductsResult, externalProductsResult] = await Promise.all([
      tenantIds.length ? (supabaseAdmin as any).from("tenants").select("id,sector,status").in("id", tenantIds).eq("status", "active") : Promise.resolve({ data: [], error: null }),
      tenantIds.length ? (supabaseAdmin as any).from("sites").select("tenant_id").in("tenant_id", tenantIds).not("published", "is", null) : Promise.resolve({ data: [], error: null }),
      tenantIds.length ? (supabaseAdmin as any).from("records").select("tenant_id").in("tenant_id", tenantIds).eq("kind", "product").eq("is_public", true) : Promise.resolve({ data: [], error: null }),
      externalSellerIds.length ? (supabaseAdmin as any).from("marketplace_external_products").select("seller_id").in("seller_id", externalSellerIds).eq("status", "published") : Promise.resolve({ data: [], error: null }),
    ]);
    if (tenantResult.error || siteResult.error || tenantProductsResult.error || externalProductsResult.error) {
      throw new Error("marketplace_stores_unavailable");
    }
    const activeTenants = new Set((tenantResult.data ?? []).map((row: any) => String(row.id)));
    const publishedSites = new Set((siteResult.data ?? []).map((row: any) => String(row.tenant_id)));
    const publicCatalogs = new Set((tenantProductsResult.data ?? []).map((row: any) => String(row.tenant_id)));
    const externalCatalogs = new Set((externalProductsResult.data ?? []).map((row: any) => String(row.seller_id)));
    return (sellers ?? [])
      .filter((seller: any) => seller.seller_type === "external"
        ? externalCatalogs.has(String(seller.id))
        : seller.seller_type === "eloogo" && seller.tenant_id
          && activeTenants.has(String(seller.tenant_id))
          && publishedSites.has(String(seller.tenant_id))
          && publicCatalogs.has(String(seller.tenant_id)))
      .slice(0, data.limit)
      .map((seller: any) => ({
        id: String(seller.id),
        tenantId: seller.tenant_id == null ? null : String(seller.tenant_id),
        sellerType: String(seller.seller_type),
        storeName: String(seller.store_name),
        storeSlug: String(seller.store_slug),
        description: String(seller.description ?? ""),
        logoUrl: typeof seller.logo_url === "string" && seller.logo_url.startsWith("https://") ? seller.logo_url : "",
        bannerUrl: typeof seller.banner_url === "string" && seller.banner_url.startsWith("https://") ? seller.banner_url : "",
        country: String(seller.country ?? ""),
        city: String(seller.city ?? ""),
        verifiedAt: seller.verified_at == null ? null : String(seller.verified_at),
      }));
  });

const storefrontInputSchema = z.object({
  slug: z.string().trim().min(3).max(60),
});

export const getMarketplaceStorefront = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => storefrontInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: seller, error: sellerError } = await (supabaseAdmin as any)
      .from("marketplace_sellers")
      .select("id,tenant_id,seller_type,store_name,store_slug,description,logo_url,banner_url,country,city,contact_phone,verified_at")
      .eq("store_slug", data.slug)
      .eq("status", "active")
      .maybeSingle();
    if (sellerError) {
      console.error("Marketplace storefront lookup failed:", sellerError);
      throw new Error("marketplace_store_unavailable");
    }
    if (!seller) return null;

    const safeSeller = {
      id: String(seller.id),
      tenantId: seller.tenant_id == null ? null : String(seller.tenant_id),
      sellerType: String(seller.seller_type),
      storeName: String(seller.store_name),
      storeSlug: String(seller.store_slug),
      description: String(seller.description ?? ""),
      logoUrl: typeof seller.logo_url === "string" && seller.logo_url.startsWith("https://") ? seller.logo_url : "",
      bannerUrl: typeof seller.banner_url === "string" && seller.banner_url.startsWith("https://") ? seller.banner_url : "",
      country: String(seller.country ?? ""),
      city: String(seller.city ?? ""),
      contactPhone: String(seller.contact_phone ?? ""),
      verifiedAt: seller.verified_at == null ? null : String(seller.verified_at),
    };

    if (seller.seller_type === "eloogo" && seller.tenant_id) {
      const [{ data: tenant }, { data: site }] = await Promise.all([
        (supabaseAdmin as any).from("tenants").select("id,name,slug,currency,status").eq("id", seller.tenant_id).eq("status", "active").maybeSingle(),
        (supabaseAdmin as any).from("sites").select("id").eq("tenant_id", seller.tenant_id).not("published", "is", null).limit(1).maybeSingle(),
      ]);
      if (!tenant || !site) return null;
      const { data: rows, error } = await (supabaseAdmin as any)
        .from("records")
        .select("id,tenant_id,title,amount,data,status,created_at")
        .eq("tenant_id", seller.tenant_id)
        .eq("kind", "product")
        .eq("is_public", true)
        .order("created_at", { ascending: false })
        .limit(120);
      if (error) {
        console.error("Marketplace ElooGo seller products lookup failed:", error);
        throw new Error("marketplace_store_products_unavailable");
      }
      const products = (rows ?? []).map((row: any) => {
        const fields = row.data && typeof row.data === "object" && !Array.isArray(row.data) ? row.data : {};
        const rawImage = String(fields.image_url ?? fields.image ?? "").trim();
        const image = rawImage.startsWith("https://") ? rawImage : rawImage.startsWith("/api/public/media/") ? "https://eloogo.app" + rawImage : rawImage.startsWith(String(tenant.id) + "/") ? "https://eloogo.app/api/public/media/" + rawImage : "";
        const rawQuantity = fields.quantity;
        const quantity = rawQuantity == null || rawQuantity === "" ? null : Number(rawQuantity);
        const status = String(row.status ?? "").toLocaleLowerCase("fr");
        const available = quantity == null ? ["en stock", "disponible"].includes(status) : Number.isFinite(quantity) && quantity > 0;
        const rawPrice = row.amount ?? fields.price ?? null;
        return {
          id: String(row.id), tenantId: String(tenant.id), sellerId: String(seller.id), sourceType: "eloogo",
          title: String(row.title ?? "Produit"), description: String(fields.description ?? ""),
          category: String(fields.category ?? ""), price: rawPrice == null ? null : Number(rawPrice),
          currency: String(fields.currency ?? tenant.currency ?? "XOF"), image, quantity, available,
          status: String(row.status ?? ""), createdAt: String(row.created_at ?? ""),
        };
      });
      if (!products.length) return null;
      return { seller: safeSeller, products };
    }

    const { data: rows, error } = await (supabaseAdmin as any)
      .from("marketplace_external_products")
      .select("id,title,description,category,price,currency,image_urls,quantity,status,created_at")
      .eq("seller_id", seller.id)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(120);
    if (error) {
      console.error("Marketplace independent seller products lookup failed:", error);
      throw new Error("marketplace_store_products_unavailable");
    }
    const products = (rows ?? []).map((row: any) => ({
      id: String(row.id), tenantId: null, sellerId: String(seller.id), sourceType: "external",
      title: String(row.title ?? "Produit"), description: String(row.description ?? ""),
      category: String(row.category ?? ""), price: Number(row.price), currency: String(row.currency ?? "XOF"),
      image: Array.isArray(row.image_urls) && typeof row.image_urls[0] === "string" && row.image_urls[0].startsWith("https://") ? row.image_urls[0] : "",
      quantity: Number(row.quantity ?? 0), available: Number(row.quantity ?? 0) > 0,
      status: String(row.status ?? ""), createdAt: String(row.created_at ?? ""),
    }));
    if (!products.length) return null;
    return { seller: safeSeller, products };
  });


const productDetailsInputSchema = z.object({
  productId: z.string().uuid(),
});

export const getMarketplaceProductDetails = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => productDetailsInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const publicImage = (value: unknown, tenantId?: string | null) => {
      if (typeof value !== "string") return "";
      const raw = value.trim();
      if (raw.startsWith("https://")) return raw;
      if (raw.startsWith("/api/public/media/")) return "https://eloogo.app" + raw;
      if (tenantId && raw.startsWith(tenantId + "/")) return "https://eloogo.app/api/public/media/" + raw;
      return "";
    };

    const { data: external, error: externalError } = await (supabaseAdmin as any)
      .from("marketplace_external_products")
      .select("id,title,description,category,price,compare_at_price,currency,image_urls,quantity,sku,weight_grams,created_at,seller_id")
      .eq("id", data.productId)
      .eq("status", "published")
      .maybeSingle();
    if (externalError) {
      console.error("Marketplace product lookup failed:", externalError);
      throw new Error("marketplace_product_unavailable");
    }

    if (external) {
      const { data: seller, error: sellerError } = await (supabaseAdmin as any)
        .from("marketplace_sellers")
        .select("id,store_name,store_slug,description,city,country,contact_phone,shipping_fee,logo_url,verified_at,status")
        .eq("id", external.seller_id)
        .eq("status", "active")
        .maybeSingle();
      if (sellerError || !seller) return null;
      const images = Array.isArray(external.image_urls) ? [...new Set(external.image_urls.map((url: unknown) => publicImage(url)).filter(Boolean))] : [];
      const quantity = Number(external.quantity ?? 0);
      return {
        id: String(external.id), sourceType: "external", tenantId: null, sellerId: String(seller.id),
        title: String(external.title ?? "Produit"), description: String(external.description ?? ""),
        category: String(external.category ?? ""), price: Number(external.price),
        compareAtPrice: external.compare_at_price == null ? null : Number(external.compare_at_price),
        currency: String(external.currency ?? "XOF"), images, quantity, available: quantity > 0,
        sku: String(external.sku ?? ""), weightGrams: external.weight_grams == null ? null : Number(external.weight_grams),
        createdAt: String(external.created_at ?? ""),
        seller: {
          id: String(seller.id), storeName: String(seller.store_name), storeSlug: String(seller.store_slug),
          description: String(seller.description ?? ""), city: String(seller.city ?? ""), country: String(seller.country ?? ""),
          contactPhone: String(seller.contact_phone ?? ""), shippingFee: Number(seller.shipping_fee ?? 0),
          logoUrl: publicImage(seller.logo_url), verifiedAt: seller.verified_at == null ? null : String(seller.verified_at),
          sellerType: "external",
        },
      };
    }

    const { data: record, error: recordError } = await (supabaseAdmin as any)
      .from("records")
      .select("id,tenant_id,title,amount,data,status,created_at")
      .eq("id", data.productId)
      .eq("kind", "product")
      .eq("is_public", true)
      .maybeSingle();
    if (recordError) {
      console.error("Marketplace ElooGo product lookup failed:", recordError);
      throw new Error("marketplace_product_unavailable");
    }
    if (!record) return null;

    const [{ data: tenant }, { data: site }, { data: seller }] = await Promise.all([
      (supabaseAdmin as any).from("tenants").select("id,name,slug,currency,status,city,country").eq("id", record.tenant_id).eq("status", "active").maybeSingle(),
      (supabaseAdmin as any).from("sites").select("id").eq("tenant_id", record.tenant_id).not("published", "is", null).limit(1).maybeSingle(),
      (supabaseAdmin as any).from("marketplace_sellers").select("id,store_name,store_slug,description,city,country,contact_phone,shipping_fee,logo_url,verified_at,status").eq("tenant_id", record.tenant_id).eq("status", "active").maybeSingle(),
    ]);
    if (!tenant || !site || !seller) return null;
    const fields = record.data && typeof record.data === "object" && !Array.isArray(record.data) ? record.data : {};
    const imageValues = Array.isArray(fields.image_urls) ? fields.image_urls : Array.isArray(fields.images) ? fields.images : [fields.image_url ?? fields.image];
    const images = [...new Set(imageValues.map((url: unknown) => publicImage(url, String(tenant.id))).filter(Boolean))];
    const rawQuantity = fields.quantity;
    const quantity = rawQuantity == null || rawQuantity === "" ? null : Number(rawQuantity);
    const status = String(record.status ?? "").toLocaleLowerCase("fr");
    const available = quantity == null ? ["en stock", "disponible"].includes(status) : Number.isFinite(quantity) && quantity > 0;
    const rawPrice = record.amount ?? fields.price ?? null;
    return {
      id: String(record.id), sourceType: "eloogo", tenantId: String(tenant.id), sellerId: null,
      title: String(record.title ?? "Produit"), description: String(fields.description ?? ""),
      category: String(fields.category ?? ""), price: rawPrice == null ? null : Number(rawPrice),
      compareAtPrice: fields.compare_at_price == null ? null : Number(fields.compare_at_price),
      currency: String(fields.currency ?? tenant.currency ?? "XOF"), images, quantity, available,
      sku: String(fields.sku ?? ""), weightGrams: fields.weight_grams == null ? null : Number(fields.weight_grams),
      createdAt: String(record.created_at ?? ""),
      shippingNote: typeof fields.shipping_note === "string" ? fields.shipping_note : "",
      returnPolicy: typeof fields.return_policy === "string" ? fields.return_policy : "",
      brand: typeof fields.brand === "string" ? fields.brand : "",
      unit: typeof fields.unit === "string" ? fields.unit : "",
      warranty: typeof fields.warranty === "string" ? fields.warranty : "",
      barcode: typeof fields.barcode === "string" ? fields.barcode : "",
      variants: Array.isArray(fields.variants) ? fields.variants.filter((item: unknown) => typeof item === "string" || (item && typeof item === "object")) : [],
      seller: {
        id: String(seller.id), storeName: String(seller.store_name ?? tenant.name), storeSlug: String(seller.store_slug ?? tenant.slug),
        description: String(seller.description ?? ""), city: String(seller.city ?? tenant.city ?? ""), country: String(seller.country ?? tenant.country ?? ""),
        contactPhone: String(seller.contact_phone ?? ""), shippingFee: Number(seller.shipping_fee ?? 0),
        logoUrl: publicImage(seller.logo_url), verifiedAt: seller.verified_at == null ? null : String(seller.verified_at),
        sellerType: "eloogo",
      },
    };
  });


export const getMarketplaceCategories = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any).rpc("get_marketplace_categories");
    if (error) {
      console.error("Marketplace categories lookup failed:", error);
      throw new Error("marketplace_categories_unavailable");
    }
    return (data ?? []).map((row: any) => ({
      name: String(row.category),
      count: Number(row.product_count ?? 0),
    }));
  });


export const getMarketplaceStats = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any).rpc("get_marketplace_stats");
    if (error) {
      console.error("Marketplace statistics lookup failed:", error);
      throw new Error("marketplace_stats_unavailable");
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      products: Number(row?.product_count ?? 0),
      sellers: Number(row?.seller_count ?? 0),
      verifiedSellers: Number(row?.verified_seller_count ?? 0),
      categories: Number(row?.category_count ?? 0),
    };
  });


const savedProductsInputSchema = z.object({
  productIds: z.array(z.string().uuid()).max(100),
});

export const getMarketplaceSavedProducts = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => savedProductsInputSchema.parse(input))
  .handler(async ({ data }) => {
    if (!data.productIds.length) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ids = [...new Set(data.productIds)];
    const [{ data: externalRows, error: externalError }, { data: tenantRows, error: tenantError }] = await Promise.all([
      (supabaseAdmin as any).from("marketplace_external_products")
        .select("id,title,description,category,price,compare_at_price,currency,image_urls,quantity,sku,weight_grams,created_at,seller_id")
        .in("id", ids).eq("status", "published"),
      (supabaseAdmin as any).from("records")
        .select("id,tenant_id,title,amount,data,status,created_at")
        .in("id", ids).eq("kind", "product").eq("is_public", true),
    ]);
    if (externalError || tenantError) throw new Error("marketplace_favourites_unavailable");

    const sellerIds = [...new Set((externalRows ?? []).map((row: any) => String(row.seller_id)))];
    const tenantIds = [...new Set((tenantRows ?? []).map((row: any) => String(row.tenant_id)))];
    const [externalSellerResult, tenantSellerResult, tenantResult, siteResult] = await Promise.all([
      sellerIds.length ? (supabaseAdmin as any).from("marketplace_sellers").select("id,store_name,store_slug,description,city,country,contact_phone,shipping_fee,logo_url,verified_at,status").in("id", sellerIds).eq("status", "active") : Promise.resolve({ data: [], error: null }),
      tenantIds.length ? (supabaseAdmin as any).from("marketplace_sellers").select("id,tenant_id,store_name,store_slug,description,city,country,contact_phone,shipping_fee,logo_url,verified_at,status").in("tenant_id", tenantIds).eq("status", "active") : Promise.resolve({ data: [], error: null }),
      tenantIds.length ? (supabaseAdmin as any).from("tenants").select("id,name,slug,currency,status,city,country").in("id", tenantIds).eq("status", "active") : Promise.resolve({ data: [], error: null }),
      tenantIds.length ? (supabaseAdmin as any).from("sites").select("tenant_id").in("tenant_id", tenantIds).not("published", "is", null) : Promise.resolve({ data: [], error: null }),
    ]);
    if (externalSellerResult.error || tenantSellerResult.error || tenantResult.error || siteResult.error) throw new Error("marketplace_favourites_unavailable");

    const publicImage = (value: unknown, tenantId?: string) => {
      if (typeof value !== "string") return "";
      const raw = value.trim();
      if (raw.startsWith("https://")) return raw;
      if (raw.startsWith("/api/public/media/")) return "https://eloogo.app" + raw;
      if (tenantId && raw.startsWith(tenantId + "/")) return "https://eloogo.app/api/public/media/" + raw;
      return "";
    };
    const externalSellers = new Map((externalSellerResult.data ?? []).map((seller: any) => [String(seller.id), seller]));
    const tenantSellers = new Map((tenantSellerResult.data ?? []).map((seller: any) => [String(seller.tenant_id), seller]));
    const tenants = new Map((tenantResult.data ?? []).map((tenant: any) => [String(tenant.id), tenant]));
    const publishedTenants = new Set((siteResult.data ?? []).map((site: any) => String(site.tenant_id)));
    const byId = new Map<string, any>();

    for (const row of externalRows ?? []) {
      const seller = externalSellers.get(String(row.seller_id));
      if (!seller) continue;
      const images = Array.isArray(row.image_urls) ? [...new Set(row.image_urls.map((url: unknown) => publicImage(url)).filter(Boolean))] : [];
      const quantity = Number(row.quantity ?? 0);
      byId.set(String(row.id), {
        id: String(row.id), sourceType: "external", tenantId: null, sellerId: String(seller.id),
        title: String(row.title ?? "Produit"), description: String(row.description ?? ""), category: String(row.category ?? ""),
        amount: Number(row.price), compareAtPrice: row.compare_at_price == null ? null : Number(row.compare_at_price),
        currency: String(row.currency ?? "XOF"), image: images[0] ?? "", images, quantity, available: quantity > 0,
        tenantName: String(seller.store_name), tenantSlug: String(seller.store_slug), sellerName: String(seller.store_name),
        seller: { id: String(seller.id), storeName: String(seller.store_name), storeSlug: String(seller.store_slug), city: String(seller.city ?? ""), country: String(seller.country ?? ""), verifiedAt: seller.verified_at ?? null, shippingFee: Number(seller.shipping_fee ?? 0) },
      });
    }

    for (const row of tenantRows ?? []) {
      const tenantId = String(row.tenant_id);
      const tenant = tenants.get(tenantId);
      const seller = tenantSellers.get(tenantId);
      if (!tenant || !seller || !publishedTenants.has(tenantId)) continue;
      const fields = row.data && typeof row.data === "object" && !Array.isArray(row.data) ? row.data : {};
      const imageValues = Array.isArray(fields.image_urls) ? fields.image_urls : Array.isArray(fields.images) ? fields.images : [fields.image_url ?? fields.image];
      const images = [...new Set(imageValues.map((url: unknown) => publicImage(url, tenantId)).filter(Boolean))];
      const rawQuantity = fields.quantity;
      const quantity = rawQuantity == null || rawQuantity === "" ? null : Number(rawQuantity);
      const status = String(row.status ?? "").toLocaleLowerCase("fr");
      const available = quantity == null ? ["en stock", "disponible"].includes(status) : Number.isFinite(quantity) && quantity > 0;
      const price = row.amount ?? fields.price ?? null;
      byId.set(String(row.id), {
        id: String(row.id), sourceType: "eloogo", tenantId, sellerId: null,
        title: String(row.title ?? "Produit"), description: String(fields.description ?? ""), category: String(fields.category ?? ""),
        amount: price == null ? null : Number(price), compareAtPrice: fields.compare_at_price == null ? null : Number(fields.compare_at_price),
        currency: String(fields.currency ?? tenant.currency ?? "XOF"), image: images[0] ?? "", images, quantity, available,
        tenantName: String(tenant.name), tenantSlug: String(tenant.slug), sellerName: String(seller.store_name ?? tenant.name),
        seller: { id: String(seller.id), storeName: String(seller.store_name ?? tenant.name), storeSlug: String(seller.store_slug ?? tenant.slug), city: String(seller.city ?? tenant.city ?? ""), country: String(seller.country ?? tenant.country ?? ""), verifiedAt: seller.verified_at ?? null, shippingFee: Number(seller.shipping_fee ?? 0) },
      });
    }

    return ids.map((id) => byId.get(id)).filter(Boolean);
  });

const productReviewsInputSchema = z.object({
  productId: z.string().uuid(),
  limit: z.number().int().min(1).max(20).optional().default(12),
});

export const getMarketplaceProductReviews = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => productReviewsInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reviews, error } = await (supabaseAdmin as any).from("marketplace_reviews")
      .select("id,rating,title,body,created_at")
      .eq("product_id", data.productId)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (error) {
      console.error("Marketplace product reviews lookup failed:", error);
      throw new Error("marketplace_reviews_unavailable");
    }
    return reviews ?? [];
  });
