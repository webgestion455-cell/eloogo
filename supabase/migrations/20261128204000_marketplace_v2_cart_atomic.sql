-- Atomic cart writes. Client-supplied prices are never accepted or persisted.
begin;

create unique index if not exists mp_one_active_cart_per_buyer
  on public.mp_carts(buyer_user_id) where buyer_user_id is not null and status = 'active';

create or replace function public.mp_set_cart_item(
  p_cart_id uuid,
  p_variant_id uuid,
  p_quantity integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_cart public.mp_carts;
  v_item public.mp_cart_items;
  v_currency char(3);
  v_stock integer;
begin
  if p_quantity is null or p_quantity not between 1 and 1000 then
    raise exception 'marketplace_quantity_invalid';
  end if;

  select * into v_cart from public.mp_carts
    where id = p_cart_id and status = 'active'
      and (expires_at is null or expires_at > now())
    for update;
  if not found then raise exception 'marketplace_cart_unavailable'; end if;

  select p.currency, (i.quantity_available - i.quantity_reserved)
    into v_currency, v_stock
  from public.mp_product_variants v
  join public.mp_products p on p.id = v.product_id
  join public.mp_stores st on st.id = p.store_id
  join public.mp_seller_accounts sa on sa.id = st.seller_account_id
  join public.mp_inventory i on i.variant_id = v.id
  where v.id = p_variant_id and v.active = true
    and p.product_status = 'published'
    and st.status = 'published'
    and sa.status = 'active'
    and sa.verification_status = 'verified'
  for share of v, p, st, sa, i;

  if not found then raise exception 'marketplace_product_unavailable'; end if;
  if v_currency <> v_cart.currency then raise exception 'marketplace_cart_currency_mismatch'; end if;
  if v_stock < p_quantity then raise exception 'marketplace_insufficient_stock'; end if;

  insert into public.mp_cart_items(cart_id, variant_id, quantity)
  values (p_cart_id, p_variant_id, p_quantity)
  on conflict (cart_id, variant_id) do update
    set quantity = excluded.quantity, updated_at = now()
  returning * into v_item;

  update public.mp_carts set updated_at = now() where id = p_cart_id;
  return jsonb_build_object('id', v_item.id, 'variant_id', v_item.variant_id,
    'quantity', v_item.quantity, 'updated_at', v_item.updated_at);
end;
$$;

revoke all on function public.mp_set_cart_item(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.mp_set_cart_item(uuid,uuid,integer) to service_role;

commit;
