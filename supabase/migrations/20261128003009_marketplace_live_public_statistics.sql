CREATE OR REPLACE FUNCTION public.get_marketplace_stats()
RETURNS TABLE(product_count bigint, seller_count bigint, verified_seller_count bigint, category_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT
    (
      SELECT count(*) FROM public.records r
      JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active'
      JOIN public.marketplace_sellers s ON s.tenant_id = t.id AND s.status = 'active'
      WHERE r.kind = 'product' AND r.is_public = true
        AND EXISTS (SELECT 1 FROM public.sites st WHERE st.tenant_id = t.id AND st.published IS NOT NULL)
    ) + (
      SELECT count(*) FROM public.marketplace_external_products ep
      JOIN public.marketplace_sellers s ON s.id = ep.seller_id AND s.status = 'active'
      WHERE ep.status = 'published'
    ) AS product_count,
    (SELECT count(*) FROM public.marketplace_sellers WHERE status = 'active') AS seller_count,
    (SELECT count(*) FROM public.marketplace_sellers WHERE status = 'active' AND verified_at IS NOT NULL) AS verified_seller_count,
    (SELECT count(*) FROM public.get_marketplace_categories()) AS category_count;
$function$;

REVOKE ALL ON FUNCTION public.get_marketplace_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_marketplace_stats() TO service_role;
