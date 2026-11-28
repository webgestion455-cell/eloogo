CREATE OR REPLACE FUNCTION public.marketplace_seller_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.marketplace_sellers%rowtype;
  result jsonb;
  cur text;
BEGIN
  SELECT * INTO s
  FROM public.marketplace_sellers
  WHERE owner_user_id = auth.uid() AND status = 'active'
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'seller_account_not_active'; END IF;

  SELECT COALESCE(
    (SELECT NULLIF(upper(trim(r.data->>'currency')), '')
      FROM public.records r
      WHERE r.tenant_id = s.tenant_id AND r.kind = 'product' AND r.is_public = true
      ORDER BY r.created_at DESC LIMIT 1),
    NULLIF(upper(trim(t.currency)), ''),
    (SELECT upper(ep.currency) FROM public.marketplace_external_products ep WHERE ep.seller_id = s.id LIMIT 1),
    'XOF'
  )
  INTO cur
  FROM (SELECT 1) x
  LEFT JOIN public.tenants t ON t.id = s.tenant_id;

  SELECT jsonb_build_object(
    'seller', to_jsonb(s),
    'currency', cur,
    'products', (SELECT count(*) FROM public.marketplace_external_products WHERE seller_id = s.id)
      + CASE WHEN s.tenant_id IS NOT NULL THEN (SELECT count(*) FROM public.records r JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active' WHERE r.tenant_id = s.tenant_id AND r.kind = 'product' AND r.is_public = true AND EXISTS (SELECT 1 FROM public.sites st WHERE st.tenant_id = t.id AND st.published IS NOT NULL)) ELSE 0 END,
    'pending_products', (SELECT count(*) FROM public.marketplace_external_products WHERE seller_id = s.id AND status = 'pending'),
    'orders', (SELECT count(*) FROM public.marketplace_seller_orders WHERE seller_id = s.id),
    'open_orders', (SELECT count(*) FROM public.marketplace_seller_orders WHERE seller_id = s.id AND status NOT IN ('delivered','cancelled')),
    'gross_sales', (SELECT COALESCE(sum(subtotal),0) FROM public.marketplace_seller_orders WHERE seller_id = s.id AND status = 'delivered' AND payment_status = 'paid'),
    'commission_total', (SELECT COALESCE(sum(commission_amount),0) FROM public.marketplace_seller_orders WHERE seller_id = s.id AND status = 'delivered' AND payment_status = 'paid'),
    'payouts_pending', (SELECT COALESCE(sum(amount),0) FROM public.marketplace_payouts WHERE seller_id = s.id AND status IN ('requested','approved','processing'))
  ) INTO result;
  RETURN result;
END;
$function$;
