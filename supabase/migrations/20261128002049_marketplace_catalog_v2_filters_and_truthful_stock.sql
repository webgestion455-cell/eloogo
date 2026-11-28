CREATE OR REPLACE FUNCTION public.get_marketplace_catalog_v2(
  p_search text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_limit integer DEFAULT 60,
  p_offset integer DEFAULT 0,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_available_only boolean DEFAULT false,
  p_seller_id uuid DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_sort text DEFAULT 'newest'
)
RETURNS TABLE (
  product_id uuid,
  tenant_id uuid,
  seller_id uuid,
  source_type text,
  tenant_name text,
  tenant_slug text,
  title text,
  amount numeric,
  currency text,
  category text,
  image_url text,
  description text,
  created_at timestamptz,
  quantity integer,
  available boolean,
  seller_verified boolean,
  seller_city text,
  seller_country text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  WITH catalog AS (
    SELECT
      r.id AS product_id,
      t.id AS tenant_id,
      ms.id AS seller_id,
      'eloogo'::text AS source_type,
      t.name AS tenant_name,
      t.slug AS tenant_slug,
      r.title,
      COALESCE(r.amount, NULLIF(r.data->>'price', '')::numeric) AS amount,
      COALESCE(NULLIF(upper(trim(r.data->>'currency')), ''), NULLIF(upper(trim(t.currency)), ''), 'XOF') AS currency,
      COALESCE(NULLIF(trim(r.data->>'category'), ''), '') AS category,
      COALESCE(NULLIF(trim(r.data->>'image_url'), ''), NULLIF(trim(r.data->>'image'), ''), '') AS image_url,
      COALESCE(r.data->>'description', '') AS description,
      r.created_at,
      CASE
        WHEN COALESCE(r.data->>'quantity', '') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer
        ELSE NULL
      END AS quantity,
      CASE
        WHEN COALESCE(r.data->>'quantity', '') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer > 0
        ELSE lower(COALESCE(r.status, '')) IN ('en stock', 'disponible')
      END AS available,
      (ms.verified_at IS NOT NULL) AS seller_verified,
      COALESCE(ms.city, t.city) AS seller_city,
      COALESCE(ms.country, t.country) AS seller_country
    FROM public.records r
    JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active'
    JOIN public.marketplace_sellers ms ON ms.tenant_id = t.id AND ms.status = 'active'
    WHERE r.kind = 'product'
      AND r.is_public = true
      AND EXISTS (
        SELECT 1 FROM public.sites st
        WHERE st.tenant_id = t.id AND st.published IS NOT NULL
      )

    UNION ALL

    SELECT
      ep.id AS product_id,
      NULL::uuid AS tenant_id,
      s.id AS seller_id,
      'external'::text AS source_type,
      s.store_name AS tenant_name,
      s.store_slug AS tenant_slug,
      ep.title,
      ep.price AS amount,
      COALESCE(NULLIF(upper(trim(ep.currency)), ''), 'XOF') AS currency,
      COALESCE(ep.category, '') AS category,
      COALESCE(ep.image_urls->>0, '') AS image_url,
      COALESCE(ep.description, '') AS description,
      ep.created_at,
      ep.quantity,
      (ep.quantity > 0) AS available,
      (s.verified_at IS NOT NULL) AS seller_verified,
      s.city AS seller_city,
      s.country AS seller_country
    FROM public.marketplace_external_products ep
    JOIN public.marketplace_sellers s ON s.id = ep.seller_id AND s.status = 'active'
    WHERE ep.status = 'published'
  )
  SELECT c.*
  FROM catalog c
  WHERE
    (NULLIF(trim(COALESCE(p_search, '')), '') IS NULL
      OR c.title ILIKE '%' || left(trim(p_search), 100) || '%'
      OR c.description ILIKE '%' || left(trim(p_search), 100) || '%'
      OR c.category ILIKE '%' || left(trim(p_search), 100) || '%'
      OR c.tenant_name ILIKE '%' || left(trim(p_search), 100) || '%')
    AND (NULLIF(trim(COALESCE(p_category, '')), '') IS NULL OR lower(c.category) = lower(trim(p_category)))
    AND (p_min_price IS NULL OR c.amount >= greatest(0, p_min_price))
    AND (p_max_price IS NULL OR c.amount <= greatest(0, p_max_price))
    AND (NOT COALESCE(p_available_only, false) OR c.available)
    AND (p_seller_id IS NULL OR c.seller_id = p_seller_id)
    AND (NULLIF(trim(COALESCE(p_location, '')), '') IS NULL
      OR c.seller_city ILIKE '%' || left(trim(p_location), 80) || '%'
      OR c.seller_country ILIKE '%' || left(trim(p_location), 80) || '%')
  ORDER BY
    CASE WHEN p_sort = 'price-asc' THEN c.amount END ASC NULLS LAST,
    CASE WHEN p_sort = 'price-desc' THEN c.amount END DESC NULLS LAST,
    CASE WHEN p_sort = 'name' THEN c.title END ASC,
    c.created_at DESC
  LIMIT greatest(1, least(100, COALESCE(p_limit, 60)))
  OFFSET greatest(0, least(10000, COALESCE(p_offset, 0)));
$function$;

REVOKE ALL ON FUNCTION public.get_marketplace_catalog_v2(text,text,integer,integer,numeric,numeric,boolean,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_marketplace_catalog_v2(text,text,integer,integer,numeric,numeric,boolean,uuid,text,text) TO service_role;
