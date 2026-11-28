CREATE OR REPLACE FUNCTION public.marketplace_seller_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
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
      + CASE WHEN s.tenant_id IS NOT NULL THEN (SELECT count(*) FROM public.records WHERE tenant_id = s.tenant_id AND kind = 'product' AND is_public = true) ELSE 0 END,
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

CREATE OR REPLACE FUNCTION public.marketplace_cart_get()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  u uuid := auth.uid();
  result jsonb;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'authentication_required'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_id', ci.product_id,
    'quantity', ci.quantity,
    'tenant_id', ci.tenant_id,
    'seller_id', ci.seller_id,
    'title', COALESCE(r.title, ep.title),
    'price', COALESCE(r.amount, NULLIF(r.data->>'price','')::numeric, ep.price),
    'currency', COALESCE(NULLIF(upper(trim(r.data->>'currency')),''), NULLIF(upper(trim(t.currency)),''), upper(ep.currency), 'XOF'),
    'image', COALESCE(NULLIF(trim(r.data->>'image_url'),''), NULLIF(trim(r.data->>'image'),''), ep.image_urls->>0, ''),
    'seller_name', COALESCE(t.name, s.store_name),
    'seller_slug', COALESCE(t.slug, s.store_slug),
    'source_type', CASE WHEN ci.tenant_id IS NULL THEN 'external' ELSE 'eloogo' END,
    'shipping_fee', COALESCE(s.shipping_fee, 0),
    'available_quantity', CASE WHEN ci.tenant_id IS NOT NULL
      THEN CASE WHEN COALESCE(r.data->>'quantity','') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer ELSE NULL END
      ELSE ep.quantity END,
    'available', CASE WHEN ci.tenant_id IS NOT NULL
      THEN CASE WHEN COALESCE(r.data->>'quantity','') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer > 0 ELSE lower(COALESCE(r.status,'')) IN ('en stock','disponible') END
      ELSE COALESCE(ep.quantity,0) > 0 END
  )), '[]'::jsonb)
  INTO result
  FROM public.marketplace_carts c
  JOIN public.marketplace_cart_items ci ON ci.cart_id = c.id
  LEFT JOIN public.records r ON r.id = ci.product_id AND r.kind = 'product'
  LEFT JOIN public.tenants t ON t.id = ci.tenant_id
  LEFT JOIN public.marketplace_external_products ep ON ep.id = ci.product_id
  LEFT JOIN public.marketplace_sellers s ON s.id = ci.seller_id OR s.tenant_id = ci.tenant_id
  WHERE c.user_id = u;
  RETURN result;
END;
$function$;
