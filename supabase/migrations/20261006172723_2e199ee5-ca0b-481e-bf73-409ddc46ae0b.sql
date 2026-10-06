create table public.payment_events (id text primary key, type text not null, payload jsonb not null, created_at timestamptz not null default now());
grant all on public.payment_events to service_role;
alter table public.payment_events enable row level security;

create table public.invoices (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, provider_ref text unique, amount numeric not null, currency text not null default 'EUR', status text not null, period_end timestamptz, hosted_url text, created_at timestamptz not null default now());
grant select on public.invoices to authenticated; grant all on public.invoices to service_role;
alter table public.invoices enable row level security;
create policy "invoices billing read" on public.invoices for select to authenticated using (public.has_tenant_permission(tenant_id,'billing.manage'));

create or replace function public.get_public_site(p_slug text)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'tenant', jsonb_build_object('id',t.id,'slug',t.slug,'name',t.name,'sector',t.sector,'currency',t.currency,'locale',t.locale,
       'phone',t.phone,'email',t.email,'address',t.address,'city',t.city,'country',t.country,
       'accepts_delivery',coalesce((t.settings->>'accepts_delivery')::boolean,true),
       'accepts_takeaway',coalesce((t.settings->>'accepts_takeaway')::boolean,true),
       'payment_methods',coalesce(t.settings->'payment_methods','["cash"]'::jsonb),
       'mobile_money_number',t.settings->>'mobile_money_number',
       'bank_details',t.settings->>'bank_details',
       'branding', not coalesce((p.features->>'remove_branding')::boolean,false)),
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
  from public.tenants t join public.sites s on s.tenant_id = t.id join public.plans p on p.code = t.plan_code
  where t.slug = lower(p_slug) and s.published is not null
$function$;