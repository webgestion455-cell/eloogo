-- Read-only operational summaries for platform staff, scoped to active permissions.
create or replace function public.my_platform_staff_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth, platform_private
as $$
declare
  v_staff public.platform_staff%rowtype;
  v_result jsonb;
begin
  select * into v_staff from public.platform_staff s where s.user_id=auth.uid() and s.active=true;
  if not found then raise exception 'forbidden' using errcode='42501'; end if;

  v_result := jsonb_build_object(
    'department', v_staff.department,
    'permissions', v_staff.permissions
  );

  if 'finance.view'=any(v_staff.permissions) then
    v_result := v_result || jsonb_build_object(
      'open_invoices', (select count(*) from public.invoices i where lower(coalesce(i.status,'')) not in ('paid','completed','cancelled','canceled','refunded')),
      'unpaid_amount', (select coalesce(sum(i.amount),0) from public.invoices i where lower(coalesce(i.status,'')) not in ('paid','completed','cancelled','canceled','refunded')),
      'pending_payouts', (select count(*) from public.payout_requests p where p.status::text in ('pending','approved','processing')),
      'pending_payout_amount', (select coalesce(sum(p.amount),0) from public.payout_requests p where p.status::text in ('pending','approved','processing'))
    );
  end if;

  if 'operations.view'=any(v_staff.permissions) then
    v_result := v_result || jsonb_build_object(
      'total_tenants', (select count(*) from public.tenants),
      'active_tenants', (select count(*) from public.tenants t where t.status::text='active'),
      'published_sites', (select count(*) from public.sites s where s.published_at is not null),
      'open_support', (select count(*) from public.eloogo_support_conversations c where c.status::text='open'),
      'new_applications', (select count(*) from platform_private.opportunities o where o.status='new')
    );
  end if;
  return v_result;
end;
$$;
revoke all on function public.my_platform_staff_summary() from public, anon;
grant execute on function public.my_platform_staff_summary() to authenticated;
