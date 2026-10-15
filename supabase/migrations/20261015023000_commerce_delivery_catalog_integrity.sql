-- Complete commerce delivery permissions and restore reserved stock when an unpaid order is cancelled or removed.
insert into public.role_permissions(sector, role, permission)
values ('commerce', 'manager', 'delivery.manage'), ('commerce', 'driver', 'delivery.drive')
on conflict (sector, role, permission) do nothing;

create or replace function public.restore_commerce_order_stock()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_sector text;
  v_line jsonb;
  v_product_id uuid;
  v_qty integer;
  v_raw_qty text;
begin
  if TG_OP = 'UPDATE' then
    if OLD.status = 'cancelled' or NEW.status is distinct from 'cancelled' then return NEW; end if;
    if coalesce(OLD.payment_status, '') = 'paid' or coalesce(NEW.payment_status, '') = 'paid' then return NEW; end if;
  else
    if OLD.status = 'cancelled' or coalesce(OLD.payment_status, '') = 'paid' then return OLD; end if;
  end if;

  select sector into v_sector from public.tenants where id = OLD.tenant_id;
  if v_sector is distinct from 'commerce' then
    if TG_OP = 'DELETE' then return OLD; else return NEW; end if;
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(OLD.items, '[]'::jsonb))
  loop
    begin
      v_product_id := (v_line->>'item_id')::uuid;
      v_qty := greatest(1, least(50, coalesce((v_line->>'qty')::integer, 1)));
    exception when others then
      continue;
    end;
    select nullif(trim(data->>'quantity'), '') into v_raw_qty
      from public.records where id = v_product_id and tenant_id = OLD.tenant_id and kind = 'product' for update;
    if v_raw_qty is null then continue; end if;
    update public.records
       set data = jsonb_set(data, '{quantity}', to_jsonb((v_raw_qty::integer + v_qty)::text), true),
           status = case when lower(coalesce(status, '')) in ('rupture', 'out of stock', 'out_of_stock') then 'en stock' else status end,
           updated_at = now()
     where id = v_product_id and tenant_id = OLD.tenant_id and kind = 'product';
  end loop;
  if TG_OP = 'DELETE' then return OLD; else return NEW; end if;
end;
$$;
revoke all on function public.restore_commerce_order_stock() from public, anon, authenticated;
grant execute on function public.restore_commerce_order_stock() to service_role;
drop trigger if exists restore_commerce_stock_on_cancel on public.orders;
create trigger restore_commerce_stock_on_cancel after update of status on public.orders
for each row when (OLD.status is distinct from NEW.status and NEW.status = 'cancelled')
execute function public.restore_commerce_order_stock();
drop trigger if exists restore_commerce_stock_on_delete on public.orders;
create trigger restore_commerce_stock_on_delete after delete on public.orders
for each row execute function public.restore_commerce_order_stock();
