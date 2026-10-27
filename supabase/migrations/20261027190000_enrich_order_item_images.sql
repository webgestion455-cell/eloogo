-- Preserve the exact product image selected at checkout on each order line.
-- This covers restaurant menu items and commerce/fashion product records.
create or replace function public.enrich_order_item_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  enriched jsonb;
  image_value text;
  item_id_value uuid;
  result_items jsonb := '[]'::jsonb;
begin
  if new.items is null or jsonb_typeof(new.items) <> 'array' then
    return new;
  end if;

  for item in select value from jsonb_array_elements(new.items)
  loop
    image_value := coalesce(
      nullif(trim(item->>'image_url'), ''),
      nullif(trim(item->>'image'), ''),
      nullif(trim(item->>'product_image_url'), '')
    );

    if image_value is null then
      begin
        item_id_value := nullif(item->>'item_id', '')::uuid;
      exception when others then
        item_id_value := null;
      end;

      if item_id_value is not null then
        select nullif(trim(mi.image_url), '')
          into image_value
          from public.menu_items mi
         where mi.id = item_id_value and mi.tenant_id = new.tenant_id
         limit 1;

        if image_value is null then
          select coalesce(nullif(trim(r.data->>'image'), ''), nullif(trim(r.data->>'image_url'), ''))
            into image_value
            from public.records r
           where r.id = item_id_value
             and r.tenant_id = new.tenant_id
             and r.kind = 'product'
           limit 1;
        end if;
      end if;
    end if;

    enriched := item;
    if image_value is not null then
      enriched := item || jsonb_build_object('image_url', image_value);
    end if;
    result_items := result_items || jsonb_build_array(enriched);
  end loop;

  new.items := result_items;
  return new;
end;
$$;

drop trigger if exists trg_enrich_order_item_images on public.orders;
create trigger trg_enrich_order_item_images
before insert or update of items on public.orders
for each row execute function public.enrich_order_item_images();

-- Backfill existing orders so product thumbnails are available on historical orders too.
update public.orders
   set items = items
 where items is not null
   and jsonb_typeof(items) = 'array'
   and exists (
     select 1
       from jsonb_array_elements(items) as item
      where coalesce(nullif(trim(item->>'image_url'), ''), nullif(trim(item->>'image'), ''), nullif(trim(item->>'product_image_url'), '')) is null
   );

revoke all on function public.enrich_order_item_images() from public, anon, authenticated;
