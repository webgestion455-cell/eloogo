-- 1) Fix audit trigger (plpgsql cannot reference NEW.user_id on tables without that column)
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare tid uuid; rec jsonb; prev jsonb;
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  prev := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  tid := (rec->>'tenant_id')::uuid;
  if tg_table_name = 'tenants' then tid := (rec->>'id')::uuid; end if;
  insert into public.audit_logs (tenant_id, actor_id, action, entity, details)
  values (tid, auth.uid(), lower(tg_op), tg_table_name,
    case when tg_op = 'UPDATE' and tg_table_name = 'tenant_members'
      then jsonb_build_object('user_id', rec->>'user_id', 'old_role', prev->>'role', 'new_role', rec->>'role')
      else jsonb_build_object('id', rec->>'id', 'name', coalesce(rec->>'name', rec->>'title', rec->>'code', rec->>'email')) end);
  return coalesce(new, old);
end $$;

-- 2) Generic business records powering every sector module, CRM and CMS
create table public.records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{2,30}$'),
  title text not null check (char_length(title) between 1 and 200),
  status text,
  amount numeric,
  starts_at timestamptz,
  is_public boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index records_tenant_kind on public.records(tenant_id, kind, created_at desc);
grant select, insert, update, delete on public.records to authenticated;
grant all on public.records to service_role;
alter table public.records enable row level security;
create policy "records read" on public.records for select to authenticated using (public.has_tenant_permission(tenant_id, 'rec.' || kind));
create policy "records insert" on public.records for insert to authenticated with check (public.has_tenant_permission(tenant_id, 'rec.' || kind));
create policy "records update" on public.records for update to authenticated using (public.has_tenant_permission(tenant_id, 'rec.' || kind)) with check (public.has_tenant_permission(tenant_id, 'rec.' || kind));
create policy "records delete" on public.records for delete to authenticated using (public.has_tenant_permission(tenant_id, 'rec.' || kind));
create trigger records_touch before update on public.records for each row execute function public.touch_updated_at();
create trigger records_audit after delete on public.records for each row execute function public.audit_trigger();

-- 3) Sector roles & permissions
do $$
declare
  base text[] := array['dashboard.view','site.edit','team.manage','audit.view','settings.manage','billing.manage'];
  crm text[] := array['rec.lead','rec.client','rec.quote','rec.invoice','rec.payment','rec.task','rec.document'];
  cms text[] := array['rec.service','rec.faq','rec.testimonial','rec.article'];
  school text[] := array['rec.student','rec.class','rec.grade','rec.fee','rec.timetable','rec.staff'];
  clinic text[] := array['rec.patient','rec.appointment','rec.consultation','rec.prescription'];
  hotel text[] := array['rec.room','rec.booking','rec.housekeeping'];
  btp text[] := array['rec.project','rec.site_report','rec.material','rec.equipment'];
  shop text[] := array['rec.product','rec.sale','rec.stock','rec.supplier'];
  r record;
begin
  for r in select * from (values
    ('restaurant','manager', crm || cms),
    ('school','director', base || crm || cms || school),
    ('school','teacher', array['dashboard.view','rec.student','rec.class','rec.grade','rec.timetable','rec.task']),
    ('school','accountant', array['dashboard.view','billing.manage','rec.fee','rec.invoice','rec.payment','rec.quote']),
    ('school','secretary', array['dashboard.view','rec.student','rec.class','rec.lead','rec.client','rec.document','rec.fee','rec.timetable']),
    ('clinic','admin', base || crm || cms || clinic),
    ('clinic','doctor', array['dashboard.view','rec.patient','rec.appointment','rec.consultation','rec.prescription','rec.document']),
    ('clinic','nurse', array['dashboard.view','rec.patient','rec.appointment','rec.consultation']),
    ('clinic','reception', array['dashboard.view','rec.patient','rec.appointment','rec.lead','rec.client']),
    ('clinic','accountant', array['dashboard.view','rec.invoice','rec.payment','rec.quote']),
    ('hotel','manager', base || crm || cms || hotel),
    ('hotel','reception', array['dashboard.view','rec.room','rec.booking','rec.client','rec.lead']),
    ('hotel','housekeeping', array['dashboard.view','rec.housekeeping','rec.room']),
    ('hotel','accountant', array['dashboard.view','rec.invoice','rec.payment','rec.quote']),
    ('construction','manager', base || crm || cms || btp),
    ('construction','site_manager', array['dashboard.view','rec.project','rec.site_report','rec.material','rec.equipment','rec.task','rec.document']),
    ('construction','sales', array['dashboard.view','rec.lead','rec.client','rec.quote']),
    ('construction','accountant', array['dashboard.view','rec.invoice','rec.payment','rec.quote']),
    ('commerce','manager', base || crm || cms || shop),
    ('commerce','seller', array['dashboard.view','rec.product','rec.sale','rec.client']),
    ('commerce','stock', array['dashboard.view','rec.product','rec.stock','rec.supplier']),
    ('commerce','accountant', array['dashboard.view','rec.invoice','rec.payment','rec.quote'])
  ) v(sector, role, perms) loop
    insert into public.role_permissions(sector, role, permission)
    select r.sector, r.role, p from unnest(r.perms) p on conflict do nothing;
  end loop;
end $$;

update public.tenants set enabled_modules = array(select distinct unnest(enabled_modules || array['crm','cms']));

-- 4) Tenant creation for every sector
create or replace function public.create_tenant(p_name text, p_slug text, p_sector text, p_plan text, p_currency text, p_locale text, p_phone text, p_email text, p_address text, p_city text, p_country text, p_template text, p_site jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare tid uuid; c1 uuid; c2 uuid; c3 uuid; uid uuid := auth.uid(); mods text[];
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_sector not in ('restaurant','school','clinic','hotel','construction','commerce') then raise exception 'sector_unavailable'; end if;
  if not exists (select 1 from public.plans where code = p_plan) then raise exception 'invalid_plan'; end if;
  if char_length(coalesce(p_name,'')) not between 2 and 80 then raise exception 'invalid_name'; end if;
  if exists (select 1 from public.tenants where slug = lower(p_slug)) then raise exception 'slug_taken'; end if;
  mods := case when p_sector = 'restaurant' then array['core','sites','crm','cms','restaurant','delivery','marketing']
               else array['core','sites','crm','cms', p_sector] end;
  insert into public.tenants (slug, name, sector, plan_code, currency, locale, phone, email, address, city, country, created_by, enabled_modules)
  values (lower(p_slug), p_name, p_sector, p_plan, coalesce(nullif(p_currency,''),'XOF'), coalesce(nullif(p_locale,''),'fr'), p_phone, p_email, p_address, p_city, p_country, uid, mods)
  returning id into tid;
  insert into public.tenant_members (tenant_id, user_id, role) values (tid, uid, 'owner');
  insert into public.subscriptions (tenant_id, plan_code, status, current_period_end)
  values (tid, p_plan, case when p_plan = 'essentiel' then 'active' else 'trialing' end, now() + interval '14 days');
  insert into public.sites (tenant_id, template, draft, published, published_at) values (tid, coalesce(p_template,'classique'), p_site, p_site, now());
  insert into public.site_versions (tenant_id, content, published_by) values (tid, p_site, uid);

  if p_sector = 'restaurant' then
    insert into public.menu_categories (tenant_id, name, sort) values (tid,'Entrées',1) returning id into c1;
    insert into public.menu_categories (tenant_id, name, sort) values (tid,'Plats',2) returning id into c2;
    insert into public.menu_categories (tenant_id, name, sort) values (tid,'Boissons',3) returning id into c3;
    insert into public.menu_items (tenant_id, category_id, name, description, price, sort) values
      (tid,c1,'Salade de saison','Légumes frais du marché',2500,1),(tid,c2,'Plat du jour','Selon le marché',4500,1),(tid,c3,'Jus maison','Fait maison',1000,1);
    insert into public.dining_tables (tenant_id, label, seats) values (tid,'T1',2),(tid,'T2',4),(tid,'T3',4),(tid,'T4',6);
    insert into public.delivery_zones (tenant_id, name, fee, min_order) values (tid,'Centre-ville',500,3000),(tid,'Périphérie',1000,5000);
  elsif p_sector = 'school' then
    insert into public.records (tenant_id, kind, title, status, data) values
      (tid,'class','6ème A','active','{"level":"Collège","capacity":"35"}'),(tid,'class','CM2','active','{"level":"Primaire","capacity":"30"}'),
      (tid,'service','Inscriptions ouvertes',null,'{"description":"Inscriptions pour la nouvelle année scolaire."}');
  elsif p_sector = 'clinic' then
    insert into public.records (tenant_id, kind, title, status, amount, is_public, data) values
      (tid,'service','Consultation générale',null,10000,true,'{"description":"Consultation avec un médecin généraliste."}'),
      (tid,'service','Pédiatrie',null,15000,true,'{"description":"Suivi des enfants et nourrissons."}');
  elsif p_sector = 'hotel' then
    insert into public.records (tenant_id, kind, title, status, amount, is_public, data) values
      (tid,'room','Chambre 101','disponible',35000,true,'{"type":"Standard","capacity":"2"}'),
      (tid,'room','Suite 201','disponible',75000,true,'{"type":"Suite","capacity":"4"}');
  elsif p_sector = 'construction' then
    insert into public.records (tenant_id, kind, title, status, amount, is_public, data) values
      (tid,'service','Construction neuve',null,null,true,'{"description":"Maisons et bâtiments clés en main."}'),
      (tid,'service','Rénovation',null,null,true,'{"description":"Réhabilitation et mise aux normes."}');
  elsif p_sector = 'commerce' then
    insert into public.records (tenant_id, kind, title, status, amount, is_public, data) values
      (tid,'product','Produit exemple','en stock',5000,true,'{"sku":"SKU-001","quantity":"20","description":"Remplacez ce produit par le vôtre."}');
  end if;
  insert into public.records (tenant_id, kind, title, status, is_public, data) values
    (tid,'faq','Comment vous contacter ?',null,true,jsonb_build_object('answer','Par téléphone ou via le formulaire de contact de ce site.')),
    (tid,'task','Compléter les informations de votre site','à faire',false,'{}');
  perform public.write_audit(tid,'tenant.created','tenants',jsonb_build_object('slug',lower(p_slug),'sector',p_sector));
  return jsonb_build_object('id', tid, 'slug', lower(p_slug));
end $$;

-- 5) Public site exposes public records
create or replace function public.get_public_site(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tenant', jsonb_build_object('id',t.id,'slug',t.slug,'name',t.name,'sector',t.sector,'currency',t.currency,'locale',t.locale,
       'phone',t.phone,'email',t.email,'address',t.address,'city',t.city,'country',t.country,
       'accepts_delivery',coalesce((t.settings->>'accepts_delivery')::boolean,true),
       'accepts_takeaway',coalesce((t.settings->>'accepts_takeaway')::boolean,true),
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
$$;

-- 6) Public requests (contact / appointment / room booking) from tenant sites
create or replace function public.submit_request(p_slug text, p_kind text, p_name text, p_phone text, p_email text, p_message text, p_date timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if p_kind not in ('lead','appointment','booking') then raise exception 'invalid_kind'; end if;
  if char_length(coalesce(trim(p_name),'')) not between 2 and 100 or char_length(coalesce(trim(p_phone),'')) not between 6 and 30 then raise exception 'missing_contact'; end if;
  if char_length(coalesce(p_message,'')) > 2000 or char_length(coalesce(p_email,'')) > 200 then raise exception 'too_long'; end if;
  if p_date is not null and p_date < now() - interval '1 hour' then raise exception 'past_date'; end if;
  select id into tid from public.tenants where slug = lower(p_slug);
  if tid is null then raise exception 'not_found'; end if;
  if (select count(*) from public.records where tenant_id = tid and kind = p_kind and created_at > now() - interval '1 minute' and data->>'phone' = trim(p_phone)) >= 3 then raise exception 'rate_limited'; end if;
  insert into public.records (tenant_id, kind, title, status, starts_at, data)
  values (tid, p_kind, trim(p_name), 'nouveau', p_date, jsonb_build_object('phone', trim(p_phone), 'email', trim(coalesce(p_email,'')), 'message', coalesce(p_message,''), 'source', 'site'));
end $$;
grant execute on function public.submit_request(text,text,text,text,text,text,timestamptz) to anon, authenticated;