-- Ensure a newly created product has a sellable default variant and stock row atomically.
begin;

create or replace function public.mp_create_product_with_default_variant(
  p_store_id uuid,
  p_category_id uuid,
  p_slug text,
  p_title text,
  p_description text,
  p_brand text,
  p_currency char(3),
  p_price_minor bigint,
  p_compare_at_price_minor bigint,
  p_condition text,
  p_initial_quantity integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product public.mp_products;
  v_variant public.mp_product_variants;
begin
  if p_initial_quantity is null or p_initial_quantity < 0 or p_initial_quantity > 10000000 then
    raise exception 'marketplace_initial_stock_invalid';
  end if;
  if not exists (
    select 1 from public.mp_stores st
    join public.mp_seller_accounts sa on sa.id = st.seller_account_id
    where st.id = p_store_id and st.status not in ('suspended','closed')
      and sa.status = 'active' and sa.verification_status = 'verified'
  ) then raise exception 'marketplace_seller_not_eligible'; end if;
  if not exists (select 1 from public.mp_categories c where c.id = p_category_id and c.enabled = true) then
    raise exception 'marketplace_category_unavailable';
  end if;

  insert into public.mp_products(
    store_id, category_id, slug, title, description, brand, currency,
    price_minor, compare_at_price_minor, condition, product_status
  ) values (
    p_store_id, p_category_id, lower(p_slug), trim(p_title), coalesce(p_description,''),
    nullif(trim(p_brand),''), p_currency, p_price_minor, p_compare_at_price_minor,
    p_condition, 'draft'
  ) returning * into v_product;

  insert into public.mp_product_variants(product_id, sku, title, price_minor, active)
  values (v_product.id, upper(left(regexp_replace(v_product.slug, '[^a-zA-Z0-9-]', '', 'g'), 48)) || '-DEFAULT',
    'Default', null, true)
  returning * into v_variant;

  insert into public.mp_inventory(variant_id, quantity_available, quantity_reserved)
  values (v_variant.id, p_initial_quantity, 0);

  return jsonb_build_object(
    'id', v_product.id, 'slug', v_product.slug, 'title', v_product.title,
    'product_status', v_product.product_status, 'price_minor', v_product.price_minor,
    'currency', v_product.currency, 'variant_id', v_variant.id,
    'sku', v_variant.sku, 'quantity_available', p_initial_quantity
  );
end;
$$;

revoke all on function public.mp_create_product_with_default_variant(uuid,uuid,text,text,text,text,char,bigint,bigint,text,integer) from public, anon, authenticated;
grant execute on function public.mp_create_product_with_default_variant(uuid,uuid,text,text,text,text,char,bigint,bigint,text,integer) to service_role;

commit;
