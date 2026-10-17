-- Keep the public commerce catalogue stable and prevent editorial records from crowding products out.
-- Products are the primary conversion path for commerce/fashion sites; return the newest 1,000
-- public products plus up to 200 recent public editorial/service records in deterministic order.
CREATE OR REPLACE FUNCTION public.get_public_site(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'tenant', jsonb_build_object(
      'id', t.id, 'slug', t.slug, 'name', t.name, 'sector', t.sector, 'currency', t.currency, 'locale', t.locale,
      'phone', t.phone, 'email', t.email, 'address', t.address, 'city', t.city, 'country', t.country,
      'accepts_delivery', coalesce((t.settings->>'accepts_delivery')::boolean, true),
      'accepts_takeaway', coalesce((t.settings->>'accepts_takeaway')::boolean, true),
      'payment_methods', coalesce(t.settings->'payment_methods', '[]'::jsonb),
      'mobile_money_number', t.settings->>'mobile_money_number',
      'bank_details', t.settings->>'bank_details',
      'branding', NOT coalesce((public.tenant_features(t.id)->>'remove_branding')::boolean, false)
    ),
    'template', s.template,
    'content', s.published,
    'published_at', s.published_at,
    'categories', coalesce(
      (SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) ORDER BY c.sort)
       FROM public.menu_categories c WHERE c.tenant_id = t.id), '[]'::jsonb
    ),
    'items', coalesce(
      (SELECT jsonb_agg(jsonb_build_object(
        'id', i.id, 'category_id', i.category_id, 'name', i.name, 'description', i.description,
        'price', i.price, 'image_url', i.image_url, 'allergens', i.allergens
       ) ORDER BY i.sort)
       FROM public.menu_items i WHERE i.tenant_id = t.id AND i.available), '[]'::jsonb
    ),
    'zones', coalesce(
      (SELECT jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'fee', z.fee, 'min_order', z.min_order))
       FROM public.delivery_zones z WHERE z.tenant_id = t.id AND z.active), '[]'::jsonb
    ),
    'reviews', coalesce(
      (SELECT jsonb_agg(jsonb_build_object('author', r.author, 'rating', r.rating, 'comment', r.comment))
       FROM (SELECT * FROM public.reviews r WHERE r.tenant_id = t.id AND r.approved ORDER BY created_at DESC LIMIT 12) r), '[]'::jsonb
    ),
    'records', coalesce(
      (SELECT jsonb_agg(jsonb_build_object(
        'id', x.id, 'kind', x.kind, 'title', x.title, 'status', x.status, 'amount', x.amount, 'data', x.data - 'internal'
       ) ORDER BY x.created_at)
       FROM (
         (SELECT * FROM public.records x
          WHERE x.tenant_id = t.id AND x.is_public AND x.kind = 'product'
          ORDER BY x.created_at DESC LIMIT 1000)
         UNION ALL
         (SELECT * FROM public.records x
          WHERE x.tenant_id = t.id AND x.is_public
            AND x.kind IN ('service', 'faq', 'testimonial', 'article', 'room')
          ORDER BY x.created_at DESC LIMIT 200)
       ) x), '[]'::jsonb
    )
  )
  FROM public.tenants t
  JOIN public.sites s ON s.tenant_id = t.id
  WHERE t.slug = lower(p_slug) AND s.published IS NOT NULL AND t.status = 'active'
$function$;
