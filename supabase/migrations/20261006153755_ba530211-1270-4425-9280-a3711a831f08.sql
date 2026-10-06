-- Super admin bootstrap: only the verified owner email can claim the platform admin role.
create or replace function public.claim_platform_admin()
returns boolean language plpgsql security definer set search_path = public as $$
declare v_email text; v_confirmed timestamptz;
begin
  select email, email_confirmed_at into v_email, v_confirmed from auth.users where id = auth.uid();
  if lower(v_email) = 'webgestion455@gmail.com' and v_confirmed is not null then
    insert into public.user_roles(user_id, role) values (auth.uid(), 'admin') on conflict do nothing;
    return true;
  end if;
  return public.has_role(auth.uid(), 'admin');
end $$;
revoke all on function public.claim_platform_admin() from public, anon;
grant execute on function public.claim_platform_admin() to authenticated;

insert into public.user_roles(user_id, role)
select id, 'admin' from auth.users where lower(email) = 'webgestion455@gmail.com' and email_confirmed_at is not null
on conflict do nothing;

-- Feature flags (global / plan / sector / tenant scope)
create table public.feature_flags (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  scope text not null default 'global' check (scope in ('global','plan','sector','tenant')),
  scope_value text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (key, scope, scope_value)
);
grant select on public.feature_flags to authenticated;
grant select, insert, update, delete on public.feature_flags to authenticated;
grant all on public.feature_flags to service_role;
alter table public.feature_flags enable row level security;
create policy "flags readable" on public.feature_flags for select to authenticated using (true);
create policy "flags admin write" on public.feature_flags for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- Admins can read all tenants & subscriptions
create policy "admin reads tenants" on public.tenants for select to authenticated using (public.has_role(auth.uid(),'admin'));
create policy "admin updates tenants" on public.tenants for update to authenticated using (public.has_role(auth.uid(),'admin'));
create policy "admin reads subs" on public.subscriptions for select to authenticated using (public.has_role(auth.uid(),'admin'));

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'tenants', (select count(*) from tenants),
    'users', (select count(*) from auth.users),
    'members', (select count(*) from tenant_members),
    'orders', (select count(*) from orders),
    'paid', (select count(*) from tenants where plan_code <> 'essentiel'),
    'by_plan', (select coalesce(jsonb_object_agg(plan_code, c),'{}') from (select plan_code, count(*) c from tenants group by 1) x),
    'by_sector', (select coalesce(jsonb_object_agg(sector, c),'{}') from (select sector, count(*) c from tenants group by 1) x),
    'list', (select coalesce(jsonb_agg(t order by t.created_at desc),'[]') from (
       select tn.id, tn.name, tn.slug, tn.sector, tn.plan_code, tn.country, tn.created_at,
         (select count(*) from tenant_members m where m.tenant_id = tn.id) members,
         (select count(*) from orders o where o.tenant_id = tn.id) orders
       from tenants tn limit 500) t)
  );
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;