create table if not exists public.platform_live_message_settings (
  id boolean primary key default true check (id = true),
  unit_price_fcfa integer not null default 25 check (unit_price_fcfa between 1 and 1000000),
  free_sent_quota integer not null default 5 check (free_sent_quota between 0 and 1000000),
  free_received_quota integer not null default 5 check (free_received_quota between 0 and 1000000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.platform_live_message_settings (id, unit_price_fcfa, free_sent_quota, free_received_quota)
values (true, 25, 5, 5) on conflict (id) do nothing;

alter table public.platform_live_message_settings enable row level security;
drop policy if exists platform_live_message_settings_admin_read on public.platform_live_message_settings;
create policy platform_live_message_settings_admin_read on public.platform_live_message_settings
for select to authenticated using (public.has_role(auth.uid(), 'admin'));
drop policy if exists platform_live_message_settings_admin_update on public.platform_live_message_settings;
create policy platform_live_message_settings_admin_update on public.platform_live_message_settings
for update to authenticated using (public.has_role(auth.uid(), 'admin'))
with check (public.has_role(auth.uid(), 'admin'));
grant select, update on public.platform_live_message_settings to authenticated;

create or replace function public.tenant_live_message_quote(p_quantity integer)
returns jsonb language plpgsql stable set search_path = public as $$
declare v_price integer;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then
    raise exception 'invalid_message_quantity';
  end if;
  select unit_price_fcfa into v_price from public.platform_live_message_settings where id = true;
  v_price := coalesce(v_price, 25);
  return jsonb_build_object('quantity', p_quantity, 'unit_price_fcfa', v_price,
    'total_fcfa', p_quantity::bigint * v_price, 'currency', 'XOF');
end;
$$;
revoke all on function public.tenant_live_message_quote(integer) from public;
grant execute on function public.tenant_live_message_quote(integer) to authenticated, service_role;

create or replace function public.enforce_live_chat_message_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sector text;
  v_wallet public.tenant_live_message_wallets%rowtype;
  v_sent_quota integer := 5;
  v_received_quota integer := 5;
begin
  select sector into v_sector from public.tenants where id = new.tenant_id;
  if v_sector is distinct from 'live_chat' then return new; end if;

  select free_sent_quota, free_received_quota into v_sent_quota, v_received_quota
  from public.platform_live_message_settings where id = true;
  v_sent_quota := coalesce(v_sent_quota, 5);
  v_received_quota := coalesce(v_received_quota, 5);

  insert into public.tenant_live_message_wallets(tenant_id)
  values(new.tenant_id) on conflict(tenant_id) do nothing;
  select * into v_wallet from public.tenant_live_message_wallets
  where tenant_id = new.tenant_id for update;

  if new.sender_type in ('customer', 'visitor') then
    if v_wallet.free_received_used < v_received_quota then
      update public.tenant_live_message_wallets set free_received_used = free_received_used + 1, updated_at = now()
      where tenant_id = new.tenant_id;
    elsif v_wallet.paid_message_balance > 0 then
      update public.tenant_live_message_wallets set paid_message_balance = paid_message_balance - 1, updated_at = now()
      where tenant_id = new.tenant_id;
    else raise exception 'live_chat_quota_exceeded:buy_messages'; end if;
  else
    if v_wallet.free_sent_used < v_sent_quota then
      update public.tenant_live_message_wallets set free_sent_used = free_sent_used + 1, updated_at = now()
      where tenant_id = new.tenant_id;
    elsif v_wallet.paid_message_balance > 0 then
      update public.tenant_live_message_wallets set paid_message_balance = paid_message_balance - 1, updated_at = now()
      where tenant_id = new.tenant_id;
    else raise exception 'live_chat_quota_exceeded:buy_messages'; end if;
  end if;
  return new;
end;
$$;
