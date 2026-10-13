CREATE OR REPLACE FUNCTION public.get_public_site(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'tenant', jsonb_build_object('id',t.id,'slug',t.slug,'name',t.name,'sector',t.sector,'currency',t.currency,'locale',t.locale,
       'phone',t.phone,'email',t.email,'address',t.address,'city',t.city,'country',t.country,
       'accepts_delivery',coalesce((t.settings->>'accepts_delivery')::boolean,true),
       'accepts_takeaway',coalesce((t.settings->>'accepts_takeaway')::boolean,true),
       'payment_methods',coalesce(t.settings->'payment_methods','["cash","mobile_money"]'::jsonb),
       'mobile_money_number',t.settings->>'mobile_money_number',
       'bank_details',t.settings->>'bank_details',
       'branding', not coalesce((public.tenant_features(t.id)->>'remove_branding')::boolean,false)),
    'template', s.template,
    'content', s.published,
    'published_at', s.published_at,
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.sort) from public.menu_categories c where c.tenant_id = t.id),'[]'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'category_id',i.category_id,'name',i.name,'description',i.description,'price',i.price,'image_url',i.image_url,'allergens',i.allergens) order by i.sort) from public.menu_items i where i.tenant_id = t.id and i.available),'[]'),
    'zones', coalesce((select jsonb_agg(jsonb_build_object('id',z.id,'name',z.name,'fee',z.fee,'min_order',z.min_order)) from public.delivery_zones z where z.tenant_id = t.id and z.active),'[]'),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('author',r.author,'rating',r.rating,'comment',r.comment)) from (select * from public.reviews r where r.tenant_id = t.id and r.approved order by created_at desc limit 12) r),'[]'),
    'records', coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'title',x.title,'status',x.status,'amount',x.amount,
        'data', x.data - 'internal') order by x.created_at) from (select * from public.records x where x.tenant_id = t.id and x.is_public
        and x.kind in ('service','faq','testimonial','article','room','product') limit 200) x),'[]')
  )
  from public.tenants t join public.sites s on s.tenant_id = t.id
  where t.slug = lower(p_slug) and s.published is not null and t.status = 'active'
$function$;

CREATE OR REPLACE FUNCTION public.submit_request(
  p_slug text,
  p_kind text,
  p_name text,
  p_phone text,
  p_email text,
  p_message text,
  p_date timestamp with time zone
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  tid uuid;
begin
  if p_kind not in ('lead','appointment','booking','student') then
    raise exception 'invalid_kind';
  end if;
  if char_length(coalesce(trim(p_name),'')) not between 2 and 100
     or char_length(coalesce(trim(p_phone),'')) not between 6 and 30 then
    raise exception 'missing_contact';
  end if;
  if char_length(coalesce(p_message,'')) > 2000 or char_length(coalesce(p_email,'')) > 200 then
    raise exception 'too_long';
  end if;
  if p_date is not null and p_date < now() - interval '1 hour' then
    raise exception 'past_date';
  end if;
  select id into tid from public.tenants where slug = lower(p_slug);
  if tid is null then raise exception 'not_found'; end if;
  if (select count(*) from public.records
      where tenant_id = tid and kind = p_kind
        and created_at > now() - interval '1 minute'
        and data->>'phone' = trim(p_phone)) >= 3 then
    raise exception 'rate_limited';
  end if;
  insert into public.records (tenant_id, kind, title, status, starts_at, data)
  values (tid, p_kind, trim(p_name), 'nouveau', p_date,
    jsonb_build_object('phone', trim(p_phone), 'email', trim(coalesce(p_email,'')),
      'message', coalesce(p_message,''), 'source', 'site'));
end
$function$;
