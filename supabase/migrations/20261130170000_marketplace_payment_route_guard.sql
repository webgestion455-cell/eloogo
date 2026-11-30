begin;
create or replace function public.mp_guard_collection_mode()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_total integer;v_platform_ready integer;
begin
 if new.provider<>'fedapay' then raise exception 'marketplace_payment_provider_unavailable'; end if;
 select count(distinct so.seller_account_id),
        count(distinct so.seller_account_id) filter(where sa.tenant_id is not null and mps.enabled=true
          and mps.collection_mode='platform_authorized' and coalesce((mps.settings->>'marketplace_enabled')::boolean,false))
 into v_total,v_platform_ready
 from public.mp_seller_orders so
 join public.mp_seller_accounts sa on sa.id=so.seller_account_id
 left join public.merchant_payment_settings mps on mps.tenant_id=sa.tenant_id
 where so.order_id=new.order_id;
 if v_total=0 or v_platform_ready<>v_total then raise exception 'marketplace_collection_mode_not_ready'; end if;
 return new;
end;$$;
revoke all on function public.mp_guard_collection_mode() from public,anon,authenticated;
drop trigger if exists mp_guard_collection_mode_before_payment on public.mp_payment_attempts;
create trigger mp_guard_collection_mode_before_payment before insert on public.mp_payment_attempts
for each row execute function public.mp_guard_collection_mode();
commit;