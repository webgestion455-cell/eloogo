CREATE OR REPLACE FUNCTION public.get_marketplace_categories()
RETURNS TABLE(category text, product_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  WITH categories AS (
    SELECT NULLIF(trim(r.data->>'category'), '') AS category
    FROM public.records r
    JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active'
    JOIN public.marketplace_sellers s ON s.tenant_id = t.id AND s.status = 'active'
    WHERE r.kind = 'product' AND r.is_public = true
      AND EXISTS (SELECT 1 FROM public.sites st WHERE st.tenant_id = t.id AND st.published IS NOT NULL)
    UNION ALL
    SELECT NULLIF(trim(ep.category), '')
    FROM public.marketplace_external_products ep
    JOIN public.marketplace_sellers s ON s.id = ep.seller_id AND s.status = 'active'
    WHERE ep.status = 'published'
  )
  SELECT min(category) AS category, count(*)::bigint AS product_count
  FROM categories
  WHERE category IS NOT NULL
  GROUP BY lower(category)
  ORDER BY count(*) DESC, min(category) ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_marketplace_categories() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_marketplace_categories() TO service_role;
