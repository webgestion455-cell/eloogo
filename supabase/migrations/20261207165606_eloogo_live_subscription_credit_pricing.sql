-- ElooGo Live: apply subscription-aware prices to new credit purchases.
-- Existing wallets and paid credits are intentionally left untouched.

alter table public.platform_live_message_settings
  add column if not exists inactive_unit_price_fcfa integer not null default 75
  check (inactive_unit_price_fcfa between 1 and 1000000);

-- Apply the approved production price grid.
update public.platform_live_message_settings
set unit_price_fcfa = 25,
    inactive_unit_price_fcfa = 75,
    updated_at = now()
where id = true;

-- Remove the previous one-argument quote so no caller can receive a stale,
-- subscription-independent price.
drop function if exists public.tenant_live_message_quote(integer);

create or replace function public.tenant_live_message_quote(
  p_tenant_id uuid,
  p_quantity integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sector text;
  v_plan_code text;
  v_status text;
  v_period_end timestamptz;
  v_cancel_at_period_end boolean := false;
  v_subscriber_price integer;
  v_standard_price integer;
  v_unit_price integer;
  v_is_preferential boolean := false;
  v_grace_ends_at timestamptz;
begin
  if p_tenant_id is null then
    raise exception 'tenant_required';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then
    raise exception 'invalid_message_quantity';
  end if;

  select sector into v_sector
  from public.tenants
  where id = p_tenant_id;

  if v_sector is distinct from 'live_chat' then
    raise exception 'wrong_sector';
  end if;

  select unit_price_fcfa, inactive_unit_price_fcfa
    into v_subscriber_price, v_standard_price
  from public.platform_live_message_settings
  where id = true;

  v_subscriber_price := coalesce(v_subscriber_price, 25);
  v_standard_price := coalesce(v_standard_price, 75);

  select plan_code, status, current_period_end, cancel_at_period_end
    into v_plan_code, v_status, v_period_end, v_cancel_at_period_end
  from public.subscriptions
  where tenant_id = p_tenant_id
  order by created_at desc
  limit 1;

  -- Paid plans retain the preferential price while active and throughout
  -- the existing three-day grace period. Trial plans qualify only while valid.
  v_is_preferential :=
    coalesce(v_plan_code <> 'essentiel', false)
    and (
      (
        v_status = 'active'
        and (
          v_period_end is null
          or v_period_end > now()
          or (
            not coalesce(v_cancel_at_period_end, false)
            and v_period_end + interval '3 days' > now()
          )
        )
      )
      or (
        v_status = 'trialing'
        and (v_period_end is null or v_period_end > now())
      )
      or (
        v_status = 'past_due'
        and v_period_end is not null
        and v_period_end + interval '3 days' > now()
      )
    );

  if v_period_end is not null
     and v_plan_code is distinct from 'essentiel'
     and (
       (v_status = 'active' and v_period_end <= now()
        and not coalesce(v_cancel_at_period_end, false)
        and v_period_end + interval '3 days' > now())
       or
       (v_status = 'past_due' and v_period_end + interval '3 days' > now())
     ) then
    v_grace_ends_at := v_period_end + interval '3 days';
  end if;

  v_unit_price := case when v_is_preferential
    then v_subscriber_price else v_standard_price end;

  return jsonb_build_object(
    'tenant_id', p_tenant_id,
    'quantity', p_quantity,
    'unit_price_fcfa', v_unit_price,
    'subscriber_unit_price_fcfa', v_subscriber_price,
    'inactive_unit_price_fcfa', v_standard_price,
    'total_fcfa', p_quantity::bigint * v_unit_price,
    'currency', 'XOF',
    'pricing_tier', case when v_is_preferential then 'subscriber' else 'standard' end,
    'is_preferential', v_is_preferential,
    'subscription_status', v_status,
    'grace_ends_at', v_grace_ends_at
  );
end;
$$;

revoke all on function public.tenant_live_message_quote(uuid, integer) from public, anon, authenticated;
grant execute on function public.tenant_live_message_quote(uuid, integer) to service_role;
