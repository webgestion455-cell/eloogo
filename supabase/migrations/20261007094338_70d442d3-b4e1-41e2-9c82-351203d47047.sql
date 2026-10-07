alter table public.tenants add column if not exists status text not null default 'active' check (status in ('active','suspended'));
alter table public.tenants add column if not exists suspended_reason text;

update public.plans set features = '{"max_users":2,"custom_domain":false,"delivery_tracking":false,"remove_branding":false,"finance":false,"marketing":false,"audit":false,"online_payments":false,"multi_site":false,"priority_support":false,"commission":3}'::jsonb where code='essentiel';
update public.plans set features = '{"max_users":5,"custom_domain":true,"delivery_tracking":true,"remove_branding":false,"finance":true,"marketing":true,"audit":true,"online_payments":true,"multi_site":false,"priority_support":false,"commission":1.5}'::jsonb where code='pro';
update public.plans set features = '{"max_users":25,"custom_domain":true,"delivery_tracking":true,"remove_branding":true,"finance":true,"marketing":true,"audit":true,"online_payments":true,"multi_site":true,"priority_support":true,"commission":0}'::jsonb where code='business';

-- Effective plan: paid plan only while subscription is active/trialing and not expired
create or replace function public.effective_plan(_tenant uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select s.plan_code from public.subscriptions s where s.tenant_id = _tenant
     and s.status in ('active','trialing') and (s.current_period_end is null or s.current_period_end > now())), 'essentiel')
$$;
create or replace function public.tenant_features(_tenant uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select features from public.plans where code = public.effective_plan(_tenant)), '{}'::jsonb)
    || jsonb_build_object('plan', public.effective_plan(_tenant))
$$;
grant execute on function public.effective_plan(uuid), public.tenant_features(uuid) to authenticated;

-- Block writes for suspended tenants
create or replace function public.block_suspended() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from public.tenants where id = new.tenant_id and status = 'suspended') then raise exception 'tenant_suspended'; end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['orders','reservations','records','reviews','menu_items','invitations','domains','ledger_entries'] loop
    execute format('drop trigger if exists zz_block_suspended on public.%I', t);
    execute format('create trigger zz_block_suspended before insert on public.%I for each row execute function public.block_suspended()', t);
  end loop; end $$;

-- Plan limits
create or replace function public.enforce_plan_limits() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare f jsonb; n int;
begin
  f := public.tenant_features(new.tenant_id);
  if tg_table_name = 'invitations' then
    select (select count(*) from public.tenant_members where tenant_id = new.tenant_id) + (select count(*) from public.invitations where tenant_id = new.tenant_id and accepted_at is null) into n;
    if n >= coalesce((f->>'max_users')::int, 2) then raise exception 'plan_limit_users'; end if;
  elsif tg_table_name = 'domains' then
    if not coalesce((f->>'custom_domain')::boolean, false) then raise exception 'plan_limit_domain'; end if;
  end if;
  return new;
end $$;
drop trigger if exists plan_limits on public.invitations;
create trigger plan_limits before insert on public.invitations for each row execute function public.enforce_plan_limits();
drop trigger if exists plan_limits on public.domains;
create trigger plan_limits before insert on public.domains for each row execute function public.enforce_plan_limits();

-- Public site hidden when suspended
CREATE OR REPLACE FUNCTION public.get_public_site(p_slug text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'tenant', jsonb_build_object('id',t.id,'slug',t.slug,'name',t.name,'sector',t.sector,'currency',t.currency,'locale',t.locale,
       'phone',t.phone,'email',t.email,'address',t.address,'city',t.city,'country',t.country,
       'accepts_delivery',coalesce((t.settings->>'accepts_delivery')::boolean,true),
       'accepts_takeaway',coalesce((t.settings->>'accepts_takeaway')::boolean,true),
       'payment_methods',coalesce(t.settings->'payment_methods','["cash"]'::jsonb),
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

create or replace function public.platform_log(_action text, _details jsonb) returns void
language sql security definer set search_path to 'public' as $$
  insert into public.platform_audit_logs (actor_id, action, details) values (auth.uid(), _action, coalesce(_details,'{}'::jsonb))
$$;
revoke execute on function public.platform_log(text, jsonb) from public, anon, authenticated;

create or replace function public.admin_set_tenant_status(p_tenant uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  if p_status not in ('active','suspended') then raise exception 'invalid'; end if;
  update public.tenants set status = p_status, suspended_reason = case when p_status='suspended' then left(p_reason,300) end where id = p_tenant;
  perform public.platform_log('tenant.' || p_status, jsonb_build_object('tenant', p_tenant, 'reason', p_reason));
end $$;

create or replace function public.admin_delete_tenant(p_tenant uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare n text;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  select name into n from public.tenants where id = p_tenant;
  delete from public.tenants where id = p_tenant;
  perform public.platform_log('tenant.deleted', jsonb_build_object('tenant', p_tenant, 'name', n));
end $$;

create or replace function public.admin_grant_plan(p_tenant uuid, p_plan text, p_days int) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.plans where code = p_plan) or p_days not between 1 and 3660 then raise exception 'invalid'; end if;
  update public.subscriptions set plan_code = p_plan, status = 'active', provider = 'admin', current_period_end = now() + make_interval(days => p_days), cancel_at_period_end = true where tenant_id = p_tenant;
  update public.tenants set plan_code = p_plan where id = p_tenant;
  perform public.platform_log('plan.granted', jsonb_build_object('tenant', p_tenant, 'plan', p_plan, 'days', p_days));
end $$;

create or replace function public.admin_set_admin(p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  if p_user = auth.uid() and not p_on then raise exception 'invalid'; end if;
  if p_on then insert into public.user_roles(user_id, role) values (p_user,'admin') on conflict do nothing;
  else delete from public.user_roles where user_id = p_user and role = 'admin'; end if;
  perform public.platform_log(case when p_on then 'admin.granted' else 'admin.revoked' end, jsonb_build_object('user', p_user));
end $$;

create or replace function public.admin_users() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(u order by u.created_at desc) from (
    select au.id, au.email, au.created_at, au.last_sign_in_at, au.email_confirmed_at, au.banned_until,
      p.full_name, public.has_role(au.id,'admin') as is_admin,
      (select count(*) from public.tenant_members m where m.user_id = au.id) as tenants
    from auth.users au left join public.profiles p on p.id = au.id limit 1000) u), '[]'::jsonb);
end $$;

CREATE OR REPLACE FUNCTION public.admin_overview()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'tenants', (select count(*) from tenants),
    'suspended', (select count(*) from tenants where status = 'suspended'),
    'users', (select count(*) from auth.users),
    'members', (select count(*) from tenant_members),
    'orders', (select count(*) from orders),
    'records', (select count(*) from records),
    'domains', (select count(*) from domains),
    'paid', (select count(*) from subscriptions where plan_code <> 'essentiel' and status = 'active'),
    'trialing', (select count(*) from subscriptions where status = 'trialing'),
    'past_due', (select count(*) from subscriptions where status = 'past_due'),
    'open_messages', (select count(*) from contact_messages where not handled),
    'revenue', (select coalesce(jsonb_object_agg(currency, total),'{}') from (select currency, sum(amount) total from invoices group by 1) x),
    'signups', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d),'[]') from (
        select to_char(g::date,'YYYY-MM-DD') d, (select count(*) from tenants t where t.created_at::date = g::date) n
        from generate_series(current_date - 29, current_date, interval '1 day') g) s),
    'by_plan', (select coalesce(jsonb_object_agg(plan_code, c),'{}') from (select plan_code, count(*) c from tenants group by 1) x),
    'by_sector', (select coalesce(jsonb_object_agg(sector, c),'{}') from (select sector, count(*) c from tenants group by 1) x),
    'by_country', (select coalesce(jsonb_object_agg(coalesce(country,'—'), c),'{}') from (select country, count(*) c from tenants group by 1 order by 2 desc limit 10) x),
    'list', (select coalesce(jsonb_agg(t order by t.created_at desc),'[]') from (
       select tn.id, tn.name, tn.slug, tn.sector, tn.plan_code, tn.country, tn.created_at, tn.status, tn.suspended_reason, tn.email, tn.phone,
         s.status as sub_status, s.current_period_end, s.billing_cycle,
         (select count(*) from tenant_members m where m.tenant_id = tn.id) members,
         (select count(*) from orders o where o.tenant_id = tn.id) orders
       from tenants tn left join subscriptions s on s.tenant_id = tn.id limit 1000) t)
  );
end $function$;

grant execute on function public.admin_set_tenant_status(uuid,text,text), public.admin_delete_tenant(uuid), public.admin_grant_plan(uuid,text,int), public.admin_set_admin(uuid,boolean), public.admin_users() to authenticated;