
-- ===== Platform roles =====
create type public.app_role as enum ('admin', 'support');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create policy "own roles readable" on public.user_roles for select to authenticated using (user_id = auth.uid());

-- ===== Profiles =====
create table public.profiles (
  id uuid primary key,
  full_name text,
  locale text not null default 'fr',
  created_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "profile self read" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profile self insert" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profile self update" on public.profiles for update to authenticated using (id = auth.uid());

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ===== Plans =====
create table public.plans (
  code text primary key,
  name text not null,
  price_monthly numeric not null default 0,
  currency text not null default 'EUR',
  features jsonb not null default '{}'::jsonb,
  sort int not null default 0
);
grant select on public.plans to anon, authenticated;
grant all on public.plans to service_role;
alter table public.plans enable row level security;
create policy "plans public" on public.plans for select to anon, authenticated using (true);
insert into public.plans (code, name, price_monthly, features, sort) values
 ('essentiel','Essentiel',0,'{"custom_domain":false,"max_users":2,"delivery_tracking":false,"remove_branding":false}',1),
 ('pro','Pro',19,'{"custom_domain":true,"max_users":10,"delivery_tracking":true,"remove_branding":false}',2),
 ('business','Business',49,'{"custom_domain":true,"max_users":50,"delivery_tracking":true,"remove_branding":true}',3);

-- ===== Tenants =====
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9](-?[a-z0-9])*$' and char_length(slug) between 3 and 40),
  name text not null,
  sector text not null default 'restaurant',
  plan_code text not null default 'essentiel' references public.plans(code),
  currency text not null default 'XOF',
  locale text not null default 'fr',
  timezone text not null default 'Africa/Porto-Novo',
  date_format text not null default 'dd/MM/yyyy',
  phone text, email text, address text, city text, country text,
  enabled_modules text[] not null default array['core','sites','restaurant','delivery','marketing'],
  settings jsonb not null default '{"capacity":40,"loyalty_rate":0.01,"accepts_delivery":true,"accepts_takeaway":true}'::jsonb,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
grant select, update on public.tenants to authenticated;
grant all on public.tenants to service_role;
alter table public.tenants enable row level security;

create table public.tenant_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  role text not null,
  display_name text,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);
grant select, insert, update, delete on public.tenant_members to authenticated;
grant all on public.tenant_members to service_role;
alter table public.tenant_members enable row level security;

create table public.role_permissions (
  sector text not null,
  role text not null,
  permission text not null,
  primary key (sector, role, permission)
);
grant select on public.role_permissions to authenticated;
grant all on public.role_permissions to service_role;
alter table public.role_permissions enable row level security;
create policy "role perms readable" on public.role_permissions for select to authenticated using (true);
insert into public.role_permissions (sector, role, permission)
select 'restaurant', r, p from (values
 ('manager','dashboard.view'),('manager','menu.manage'),('manager','orders.view'),('manager','orders.manage'),('manager','kitchen.view'),
 ('manager','reservations.manage'),('manager','customers.view'),('manager','delivery.manage'),('manager','site.edit'),('manager','site.publish'),
 ('manager','team.manage'),('manager','marketing.manage'),('manager','audit.view'),('manager','settings.manage'),
 ('cashier','dashboard.view'),('cashier','orders.view'),('cashier','orders.manage'),('cashier','customers.view'),('cashier','reservations.manage'),
 ('waiter','orders.view'),('waiter','orders.manage'),('waiter','reservations.manage'),('waiter','kitchen.view'),
 ('kitchen','kitchen.view'),('kitchen','orders.view'),
 ('driver','delivery.drive')
) as t(r,p);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  email text not null,
  role text not null,
  token text not null unique default encode(gen_random_bytes(18),'hex'),
  accepted_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.invitations to authenticated;
grant all on public.invitations to service_role;
alter table public.invitations enable row level security;

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.tenants(id) on delete cascade,
  plan_code text not null references public.plans(code),
  status text not null default 'trialing',
  provider text,
  provider_ref text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now()
);
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
alter table public.subscriptions enable row level security;

create table public.sites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.tenants(id) on delete cascade,
  template text not null default 'bistro',
  draft jsonb not null default '{}'::jsonb,
  published jsonb,
  published_at timestamptz,
  draft_updated_at timestamptz not null default now()
);
grant select, update on public.sites to authenticated;
grant all on public.sites to service_role;
alter table public.sites enable row level security;

create table public.site_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  content jsonb not null,
  published_by uuid,
  created_at timestamptz not null default now()
);
grant select on public.site_versions to authenticated;
grant all on public.site_versions to service_role;
alter table public.site_versions enable row level security;

-- ===== Restaurant =====
create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  sort int not null default 0
);
create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  category_id uuid references public.menu_categories(id) on delete set null,
  name text not null,
  description text,
  price numeric not null default 0 check (price >= 0),
  image_url text,
  allergens text[] not null default '{}',
  options jsonb not null default '[]'::jsonb,
  available boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  label text not null,
  seats int not null default 4,
  unique (tenant_id, label)
);
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  points int not null default 0,
  orders_count int not null default 0,
  total_spent numeric not null default 0,
  created_at timestamptz not null default now(),
  unique (tenant_id, phone)
);
create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  fee numeric not null default 0,
  min_order numeric not null default 0,
  active boolean not null default true
);
create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  phone text,
  vehicle text,
  user_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  number int not null,
  type text not null check (type in ('dine_in','takeaway','delivery')),
  status text not null default 'received' check (status in ('received','preparing','ready','out_for_delivery','delivered','completed','cancelled')),
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text,
  customer_phone text,
  table_label text,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  delivery_fee numeric not null default 0,
  discount numeric not null default 0,
  total numeric not null default 0,
  notes text,
  delivery_address text,
  dest_lat double precision, dest_lng double precision,
  zone_id uuid references public.delivery_zones(id) on delete set null,
  driver_id uuid references public.drivers(id) on delete set null,
  driver_lat double precision, driver_lng double precision,
  driver_path jsonb not null default '[]'::jsonb,
  driver_updated_at timestamptz,
  tracking_token text not null unique default encode(gen_random_bytes(16),'hex'),
  source text not null default 'online',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  customer_name text not null,
  phone text,
  email text,
  party_size int not null check (party_size between 1 and 50),
  starts_at timestamptz not null,
  table_id uuid references public.dining_tables(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','confirmed','seated','completed','cancelled','no_show')),
  notes text,
  created_at timestamptz not null default now()
);
create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  code text not null,
  percent int not null check (percent between 1 and 100),
  active boolean not null default true,
  uses int not null default 0,
  max_uses int,
  unique (tenant_id, code)
);
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  author text not null,
  rating int not null check (rating between 1 and 5),
  comment text,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid references public.tenants(id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table public.platform_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['menu_categories','menu_items','dining_tables','customers','delivery_zones','drivers','orders','reservations','promo_codes','reviews'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
grant select on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
grant all on public.platform_audit_logs to service_role;
alter table public.platform_audit_logs enable row level security;

-- ===== Helper functions =====
create or replace function public.tenant_role(_tenant uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.tenant_members where tenant_id = _tenant and user_id = auth.uid()
$$;
create or replace function public.is_tenant_member(_tenant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tenant_members where tenant_id = _tenant and user_id = auth.uid())
$$;
create or replace function public.has_tenant_permission(_tenant uuid, _perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tenant_members m join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = _tenant and m.user_id = auth.uid()
      and (m.role = 'owner' or exists (select 1 from public.role_permissions rp where rp.sector = t.sector and rp.role = m.role and rp.permission = _perm))
  )
$$;
create or replace function public.my_permissions(_tenant uuid)
returns text[] language sql stable security definer set search_path = public as $$
  select case when m.role = 'owner' then array['*']
    else coalesce((select array_agg(rp.permission) from public.role_permissions rp where rp.sector = t.sector and rp.role = m.role), '{}') end
  from public.tenant_members m join public.tenants t on t.id = m.tenant_id
  where m.tenant_id = _tenant and m.user_id = auth.uid()
$$;
create or replace function public.write_audit(_tenant uuid, _action text, _entity text, _details jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (tenant_id, actor_id, action, entity, details) values (_tenant, auth.uid(), _action, _entity, coalesce(_details,'{}'::jsonb))
$$;
revoke execute on function public.write_audit(uuid,text,text,jsonb) from public, anon, authenticated;

-- ===== Policies =====
create policy "members read tenant" on public.tenants for select to authenticated using (public.is_tenant_member(id));
create policy "settings update tenant" on public.tenants for update to authenticated using (public.has_tenant_permission(id,'settings.manage'));

create policy "members read members" on public.tenant_members for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "team manage update" on public.tenant_members for update to authenticated using (public.has_tenant_permission(tenant_id,'team.manage') and role <> 'owner') with check (role <> 'owner');
create policy "team manage delete" on public.tenant_members for delete to authenticated using (public.has_tenant_permission(tenant_id,'team.manage') and role <> 'owner');

create policy "inv read" on public.invitations for select to authenticated using (public.has_tenant_permission(tenant_id,'team.manage'));
create policy "inv insert" on public.invitations for insert to authenticated with check (public.has_tenant_permission(tenant_id,'team.manage') and role <> 'owner' and created_by = auth.uid());
create policy "inv delete" on public.invitations for delete to authenticated using (public.has_tenant_permission(tenant_id,'team.manage'));

create policy "sub read" on public.subscriptions for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "site read" on public.sites for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "site edit" on public.sites for update to authenticated using (public.has_tenant_permission(tenant_id,'site.edit'));
create policy "versions read" on public.site_versions for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "audit read" on public.audit_logs for select to authenticated using (public.has_tenant_permission(tenant_id,'audit.view'));

do $$ declare r record; begin
  for r in select * from (values
    ('menu_categories','menu.manage'),('menu_items','menu.manage'),('dining_tables','reservations.manage'),
    ('customers','orders.manage'),('delivery_zones','delivery.manage'),('drivers','delivery.manage'),
    ('orders','orders.manage'),('reservations','reservations.manage'),('promo_codes','marketing.manage'),('reviews','marketing.manage')
  ) as x(t,p) loop
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_tenant_member(tenant_id))', r.t);
    execute format('create policy "perm insert" on public.%I for insert to authenticated with check (public.has_tenant_permission(tenant_id,%L))', r.t, r.p);
    execute format('create policy "perm update" on public.%I for update to authenticated using (public.has_tenant_permission(tenant_id,%L))', r.t, r.p);
    execute format('create policy "perm delete" on public.%I for delete to authenticated using (public.has_tenant_permission(tenant_id,%L))', r.t, r.p);
  end loop;
end $$;
-- kitchen can update order status
create policy "kitchen update orders" on public.orders for update to authenticated using (public.has_tenant_permission(tenant_id,'kitchen.view'));

-- ===== Audit triggers =====
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare tid uuid; rec jsonb;
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  tid := (rec->>'tenant_id')::uuid;
  if tg_table_name = 'tenants' then tid := (rec->>'id')::uuid; end if;
  insert into public.audit_logs (tenant_id, actor_id, action, entity, details)
  values (tid, auth.uid(), lower(tg_op), tg_table_name,
    case when tg_op = 'UPDATE' and tg_table_name = 'tenant_members' then jsonb_build_object('user_id', new.user_id, 'old_role', old.role, 'new_role', new.role)
         else jsonb_build_object('id', rec->>'id', 'name', coalesce(rec->>'name', rec->>'code', rec->>'email')) end);
  return coalesce(new, old);
end $$;
create trigger audit_members after insert or update or delete on public.tenant_members for each row execute function public.audit_trigger();
create trigger audit_tenants after update on public.tenants for each row execute function public.audit_trigger();
create trigger audit_subs after insert or update on public.subscriptions for each row execute function public.audit_trigger();
create trigger audit_invites after insert or delete on public.invitations for each row execute function public.audit_trigger();
create trigger audit_items_del after delete on public.menu_items for each row execute function public.audit_trigger();
create trigger audit_orders_del after delete on public.orders for each row execute function public.audit_trigger();
create trigger audit_promos after insert or delete on public.promo_codes for each row execute function public.audit_trigger();
create trigger audit_drivers after insert or delete on public.drivers for each row execute function public.audit_trigger();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

-- ===== RPC: create tenant =====
create or replace function public.create_tenant(
  p_name text, p_slug text, p_sector text, p_plan text, p_currency text, p_locale text,
  p_phone text, p_email text, p_address text, p_city text, p_country text,
  p_template text, p_site jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare tid uuid; c1 uuid; c2 uuid; c3 uuid; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_sector <> 'restaurant' then raise exception 'sector_unavailable'; end if;
  if not exists (select 1 from public.plans where code = p_plan) then raise exception 'invalid_plan'; end if;
  if exists (select 1 from public.tenants where slug = lower(p_slug)) then raise exception 'slug_taken'; end if;
  insert into public.tenants (slug, name, sector, plan_code, currency, locale, phone, email, address, city, country, created_by)
  values (lower(p_slug), p_name, p_sector, p_plan, coalesce(nullif(p_currency,''),'XOF'), coalesce(nullif(p_locale,''),'fr'), p_phone, p_email, p_address, p_city, p_country, uid)
  returning id into tid;
  insert into public.tenant_members (tenant_id, user_id, role) values (tid, uid, 'owner');
  insert into public.subscriptions (tenant_id, plan_code, status, current_period_end)
  values (tid, p_plan, case when p_plan = 'essentiel' then 'active' else 'trialing' end, now() + interval '14 days');
  insert into public.sites (tenant_id, template, draft, published, published_at) values (tid, coalesce(p_template,'bistro'), p_site, p_site, now());
  insert into public.site_versions (tenant_id, content, published_by) values (tid, p_site, uid);
  insert into public.menu_categories (tenant_id, name, sort) values (tid,'Entrées',1) returning id into c1;
  insert into public.menu_categories (tenant_id, name, sort) values (tid,'Plats',2) returning id into c2;
  insert into public.menu_categories (tenant_id, name, sort) values (tid,'Boissons',3) returning id into c3;
  insert into public.menu_items (tenant_id, category_id, name, description, price, sort) values
    (tid,c1,'Salade de saison','Légumes frais du marché, vinaigrette maison',2500,1),
    (tid,c2,'Poulet braisé','Servi avec alloco et sauce pimentée',4500,1),
    (tid,c2,'Poisson grillé','Poisson du jour, attiéké',5500,2),
    (tid,c3,'Jus de bissap','Fait maison',1000,1);
  insert into public.dining_tables (tenant_id, label, seats) values (tid,'T1',2),(tid,'T2',4),(tid,'T3',4),(tid,'T4',6);
  insert into public.delivery_zones (tenant_id, name, fee, min_order) values (tid,'Centre-ville',500,3000),(tid,'Périphérie',1000,5000);
  perform public.write_audit(tid,'tenant.created','tenants',jsonb_build_object('slug',lower(p_slug)));
  return jsonb_build_object('id', tid, 'slug', lower(p_slug));
end $$;
grant execute on function public.create_tenant(text,text,text,text,text,text,text,text,text,text,text,text,jsonb) to authenticated;

create or replace function public.slug_available(p_slug text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.tenants where slug = lower(p_slug))
$$;
grant execute on function public.slug_available(text) to authenticated;

-- ===== RPC: publish site =====
create or replace function public.publish_site(p_tenant uuid)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare d jsonb; ts timestamptz := now();
begin
  if not public.has_tenant_permission(p_tenant,'site.publish') then raise exception 'forbidden'; end if;
  select draft into d from public.sites where tenant_id = p_tenant;
  update public.sites set published = d, published_at = ts where tenant_id = p_tenant;
  insert into public.site_versions (tenant_id, content, published_by) values (p_tenant, d, auth.uid());
  perform public.write_audit(p_tenant,'site.published','sites','{}'::jsonb);
  return ts;
end $$;
grant execute on function public.publish_site(uuid) to authenticated;

create or replace function public.restore_site_version(p_version uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from public.site_versions where id = p_version;
  if v is null or not public.has_tenant_permission(v.tenant_id,'site.edit') then raise exception 'forbidden'; end if;
  update public.sites set draft = v.content, draft_updated_at = now() where tenant_id = v.tenant_id;
  perform public.write_audit(v.tenant_id,'site.version_restored','sites',jsonb_build_object('version',p_version));
end $$;
grant execute on function public.restore_site_version(uuid) to authenticated;

-- ===== RPC: invitations =====
create or replace function public.accept_invitation(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare inv record; em text; s text;
begin
  select email into em from auth.users where id = auth.uid();
  select * into inv from public.invitations where token = p_token and accepted_at is null;
  if inv is null or lower(inv.email) <> lower(em) then raise exception 'invalid_invitation'; end if;
  insert into public.tenant_members (tenant_id, user_id, role) values (inv.tenant_id, auth.uid(), inv.role)
  on conflict (tenant_id, user_id) do update set role = excluded.role;
  update public.invitations set accepted_at = now() where id = inv.id;
  if inv.role = 'driver' then
    insert into public.drivers (tenant_id, name, user_id) values (inv.tenant_id, split_part(em,'@',1), auth.uid());
  end if;
  select slug into s from public.tenants where id = inv.tenant_id;
  return jsonb_build_object('slug', s);
end $$;
grant execute on function public.accept_invitation(text) to authenticated;

-- ===== Public RPCs =====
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
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('author',r.author,'rating',r.rating,'comment',r.comment)) from (select * from public.reviews r where r.tenant_id = t.id and r.approved order by created_at desc limit 12) r),'[]')
  )
  from public.tenants t join public.sites s on s.tenant_id = t.id join public.plans p on p.code = t.plan_code
  where t.slug = lower(p_slug) and s.published is not null
$$;
grant execute on function public.get_public_site(text) to anon, authenticated;

create or replace function public.list_public_slugs()
returns table(slug text, published_at timestamptz) language sql stable security definer set search_path = public as $$
  select t.slug, s.published_at from public.tenants t join public.sites s on s.tenant_id = t.id where s.published is not null
$$;
grant execute on function public.list_public_slugs() to anon, authenticated;

create or replace function public.place_order(
  p_slug text, p_type text, p_name text, p_phone text, p_email text,
  p_address text, p_lat double precision, p_lng double precision, p_zone uuid,
  p_table text, p_notes text, p_items jsonb, p_promo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; it jsonb; mi record; qty int; sub numeric := 0; lines jsonb := '[]'; fee numeric := 0; disc numeric := 0;
  z record; pr record; cid uuid; num int; oid uuid; tok text; tot numeric;
begin
  select * into t from public.tenants where slug = lower(p_slug);
  if t is null then raise exception 'not_found'; end if;
  if p_type not in ('dine_in','takeaway','delivery') then raise exception 'invalid_type'; end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_phone),'') = '' then raise exception 'missing_contact'; end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 or jsonb_array_length(p_items) > 50 then raise exception 'invalid_items'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    qty := greatest(1, least(50, coalesce((it->>'qty')::int,1)));
    select * into mi from public.menu_items where id = (it->>'item_id')::uuid and tenant_id = t.id and available;
    if mi is null then raise exception 'item_unavailable'; end if;
    sub := sub + mi.price * qty;
    lines := lines || jsonb_build_object('item_id',mi.id,'name',mi.name,'price',mi.price,'qty',qty);
  end loop;
  if p_type = 'delivery' then
    select * into z from public.delivery_zones where id = p_zone and tenant_id = t.id and active;
    if z is null then raise exception 'invalid_zone'; end if;
    if sub < z.min_order then raise exception 'below_minimum'; end if;
    fee := z.fee;
  end if;
  if coalesce(p_promo,'') <> '' then
    select * into pr from public.promo_codes where tenant_id = t.id and upper(code) = upper(p_promo) and active and (max_uses is null or uses < max_uses);
    if pr is not null then disc := round(sub * pr.percent / 100.0); update public.promo_codes set uses = uses + 1 where id = pr.id; end if;
  end if;
  tot := sub + fee - disc;
  insert into public.customers (tenant_id, name, phone, email, orders_count, total_spent, points)
  values (t.id, p_name, p_phone, nullif(p_email,''), 1, tot, floor(tot * coalesce((t.settings->>'loyalty_rate')::numeric,0.01)))
  on conflict (tenant_id, phone) do update set name = excluded.name, orders_count = customers.orders_count + 1,
    total_spent = customers.total_spent + excluded.total_spent, points = customers.points + excluded.points
  returning id into cid;
  select coalesce(max(number),1000) + 1 into num from public.orders where tenant_id = t.id;
  insert into public.orders (tenant_id, number, type, customer_id, customer_name, customer_phone, table_label, items, subtotal, delivery_fee, discount, total, notes, delivery_address, dest_lat, dest_lng, zone_id)
  values (t.id, num, p_type, cid, p_name, p_phone, nullif(p_table,''), lines, sub, fee, disc, tot, nullif(p_notes,''), nullif(p_address,''), p_lat, p_lng, case when p_type='delivery' then p_zone end)
  returning id, tracking_token into oid, tok;
  return jsonb_build_object('order_id',oid,'number',num,'tracking_token',tok,'total',tot);
end $$;
grant execute on function public.place_order(text,text,text,text,text,text,double precision,double precision,uuid,text,text,jsonb,text) to anon, authenticated;

create or replace function public.create_reservation(p_slug text, p_name text, p_phone text, p_email text, p_party int, p_starts timestamptz, p_notes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; booked int; cap int; rid uuid;
begin
  select * into t from public.tenants where slug = lower(p_slug);
  if t is null then raise exception 'not_found'; end if;
  if coalesce(trim(p_name),'') = '' or p_party < 1 or p_party > 50 then raise exception 'invalid'; end if;
  if p_starts < now() then raise exception 'past_date'; end if;
  cap := coalesce((t.settings->>'capacity')::int, 40);
  select coalesce(sum(party_size),0) into booked from public.reservations
   where tenant_id = t.id and status in ('pending','confirmed','seated') and starts_at between p_starts - interval '2 hours' and p_starts + interval '2 hours';
  if booked + p_party > cap then raise exception 'full'; end if;
  insert into public.reservations (tenant_id, customer_name, phone, email, party_size, starts_at, notes)
  values (t.id, p_name, p_phone, nullif(p_email,''), p_party, p_starts, nullif(p_notes,'')) returning id into rid;
  return jsonb_build_object('id', rid);
end $$;
grant execute on function public.create_reservation(text,text,text,text,int,timestamptz,text) to anon, authenticated;

create or replace function public.submit_review(p_slug text, p_author text, p_rating int, p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  select id into tid from public.tenants where slug = lower(p_slug);
  if tid is null or coalesce(trim(p_author),'') = '' or p_rating not between 1 and 5 then raise exception 'invalid'; end if;
  insert into public.reviews (tenant_id, author, rating, comment) values (tid, left(p_author,80), p_rating, left(p_comment,1000));
end $$;
grant execute on function public.submit_review(text,text,int,text) to anon, authenticated;

create or replace function public.get_order_tracking(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number',o.number,'type',o.type,'status',o.status,'items',o.items,'total',o.total,'currency',t.currency,
    'restaurant',t.name,'slug',t.slug,'restaurant_phone',t.phone,'created_at',o.created_at,'updated_at',o.updated_at,
    'dest_lat',o.dest_lat,'dest_lng',o.dest_lng,'delivery_address',o.delivery_address,
    'driver_name',d.name,'driver_phone',d.phone,'driver_lat',o.driver_lat,'driver_lng',o.driver_lng,'driver_path',o.driver_path,'driver_updated_at',o.driver_updated_at)
  from public.orders o join public.tenants t on t.id = o.tenant_id left join public.drivers d on d.id = o.driver_id
  where o.tracking_token = p_token
$$;
grant execute on function public.get_order_tracking(text) to anon, authenticated;

create or replace function public.update_driver_location(p_order uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public as $$
declare o record;
begin
  select o.*, d.user_id as driver_user into o from public.orders o left join public.drivers d on d.id = o.driver_id where o.id = p_order;
  if o is null then raise exception 'not_found'; end if;
  if not (o.driver_user = auth.uid() or public.has_tenant_permission(o.tenant_id,'delivery.manage')) then raise exception 'forbidden'; end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'invalid'; end if;
  update public.orders set driver_lat = p_lat, driver_lng = p_lng, driver_updated_at = now(),
    driver_path = (case when jsonb_array_length(driver_path) >= 300 then driver_path - 0 else driver_path end) || jsonb_build_array(jsonb_build_array(p_lat,p_lng))
  where id = p_order;
end $$;
grant execute on function public.update_driver_location(uuid,double precision,double precision) to authenticated;

create or replace function public.driver_set_status(p_order uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare o record;
begin
  select o.*, d.user_id as driver_user into o from public.orders o left join public.drivers d on d.id = o.driver_id where o.id = p_order;
  if o is null or not (o.driver_user = auth.uid() or public.has_tenant_permission(o.tenant_id,'delivery.manage')) then raise exception 'forbidden'; end if;
  if p_status not in ('out_for_delivery','delivered') then raise exception 'invalid'; end if;
  update public.orders set status = p_status where id = p_order;
end $$;
grant execute on function public.driver_set_status(uuid,text) to authenticated;

create or replace function public.my_driver_orders()
returns setof public.orders language sql stable security definer set search_path = public as $$
  select o.* from public.orders o join public.drivers d on d.id = o.driver_id
  where d.user_id = auth.uid() and o.status in ('ready','out_for_delivery') order by o.created_at
$$;
grant execute on function public.my_driver_orders() to authenticated;

alter publication supabase_realtime add table public.orders;
