-- Super Admin financial integrity: count only paid invoices and process payout decisions atomically.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden'; end if;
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
    -- Revenue means cash actually collected, never outstanding or failed invoices.
    'revenue', (
      select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb)
      from (select currency, sum(amount) as total from invoices where status = 'payée' group by currency) paid_invoices
    ),
    'signups', (
      select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d), '[]'::jsonb)
      from (
        select to_char(g::date, 'YYYY-MM-DD') as d,
          (select count(*) from tenants t where t.created_at::date = g::date) as n
        from generate_series(current_date - 29, current_date, interval '1 day') g
      ) signup_days
    ),
    'by_plan', (select coalesce(jsonb_object_agg(plan_code, c), '{}'::jsonb) from (select plan_code, count(*) as c from tenants group by plan_code) x),
    'by_sector', (select coalesce(jsonb_object_agg(sector, c), '{}'::jsonb) from (select sector, count(*) as c from tenants group by sector) x),
    'by_country', (
      select coalesce(jsonb_object_agg(coalesce(country, '—'), c), '{}'::jsonb)
      from (select country, count(*) as c from tenants group by country order by count(*) desc limit 10) x
    ),
    'list', (
      select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb)
      from (
        select tn.id, tn.name, tn.slug, tn.sector, tn.plan_code, tn.country, tn.created_at,
          tn.status, tn.suspended_reason, tn.email, tn.phone,
          s.status as sub_status, s.current_period_end, s.billing_cycle,
          (select count(*) from tenant_members m where m.tenant_id = tn.id) as members,
          (select count(*) from orders o where o.tenant_id = tn.id) as orders
        from tenants tn left join subscriptions s on s.tenant_id = tn.id limit 1000
      ) t
    )
  );
end
$function$;

-- Lock the payout row so concurrent requests cannot complete/reject it twice.
-- Status change, ledger entry and audit log are one database transaction.
create or replace function public.admin_complete_payout(p_payout uuid, p_reference text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v public.payout_requests%rowtype;
  v_reference text := btrim(coalesce(p_reference, ''));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden'; end if;
  if length(v_reference) < 2 or length(v_reference) > 160 then raise exception 'invalid_reference'; end if;

  select * into v from public.payout_requests where id = p_payout for update;
  if not found then raise exception 'payout_not_found'; end if;
  if v.status not in ('pending', 'approved', 'processing') then raise exception 'payout_not_pending'; end if;

  update public.payout_requests
  set status = 'completed', reference = v_reference, processed_at = now(), updated_at = now()
  where id = v.id;

  insert into public.ledger_entries (tenant_id, kind, amount, currency, method, reference, label, reconciled, occurred_at, created_by)
  values (
    v.tenant_id, 'payout', v.amount, v.currency, v.method, v_reference,
    'Retrait validé · ' || case when v.method = 'mobile_money' then coalesce(v.recipient_operator, 'Mobile Money') else 'Virement bancaire' end,
    true, now(), auth.uid()
  );

  perform public.platform_log('payout.completed',
    jsonb_build_object('payout', v.id, 'tenant', v.tenant_id, 'amount', v.amount, 'currency', v.currency, 'reference', v_reference));
end
$function$;

create or replace function public.admin_reject_payout(p_payout uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v public.payout_requests%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden'; end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then raise exception 'invalid_rejection_reason'; end if;

  select * into v from public.payout_requests where id = p_payout for update;
  if not found then raise exception 'payout_not_found'; end if;
  if v.status not in ('pending', 'approved', 'processing') then raise exception 'payout_not_pending'; end if;

  update public.payout_requests
  set status = 'rejected', rejection_reason = v_reason, processed_at = now(), updated_at = now()
  where id = v.id;

  perform public.platform_log('payout.rejected',
    jsonb_build_object('payout', v.id, 'tenant', v.tenant_id, 'amount', v.amount, 'currency', v.currency, 'reason', v_reason));
end
$function$;

revoke all on function public.admin_complete_payout(uuid, text) from public, anon;
revoke all on function public.admin_reject_payout(uuid, text) from public, anon;
grant execute on function public.admin_complete_payout(uuid, text) to authenticated;
grant execute on function public.admin_reject_payout(uuid, text) to authenticated;
