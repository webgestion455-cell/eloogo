create or replace function public.marketplace_seller_update_order(p_order uuid,p_status text,p_note text default null,p_carrier text default null,p_tracking text default null,p_tracking_url text default null)
returns boolean language plpgsql security definer set search_path=public as $$
declare parent_id uuid; old_status text; it record;
begin
 if p_status not in ('confirmed','processing','ready_to_ship','shipped','delivered','cancelled') then raise exception 'invalid_status'; end if;
 select so.status,so.marketplace_order_id into old_status,parent_id from public.marketplace_seller_orders so join public.marketplace_sellers s on s.id=so.seller_id
 where so.id=p_order and s.owner_user_id=auth.uid() and s.status='active' for update of so;
 if not found then raise exception 'seller_order_not_found'; end if;
 if old_status in ('delivered','cancelled') then raise exception 'order_already_final'; end if;
 if (old_status='pending' and p_status not in ('confirmed','cancelled'))
 or (old_status='confirmed' and p_status not in ('processing','cancelled'))
 or (old_status='processing' and p_status not in ('ready_to_ship','cancelled'))
 or (old_status='ready_to_ship' and p_status not in ('shipped','cancelled'))
 or (old_status='shipped' and p_status<>'delivered') then raise exception 'invalid_order_transition'; end if;
 if p_status='shipped' and (length(trim(coalesce(p_carrier,'')))<2 or length(trim(coalesce(p_tracking,'')))<2) then raise exception 'carrier_and_tracking_required'; end if;
 if p_status='cancelled' then
  for it in select * from public.marketplace_order_items where seller_order_id=p_order loop
   if it.tenant_id is not null then
    update public.records set data=jsonb_set(data,'{quantity}',to_jsonb((coalesce(nullif(trim(data->>'quantity'),'')::integer,0)+it.quantity)::text),true),
     status=case when lower(coalesce(status,''))='rupture' then 'en stock' else status end,updated_at=now()
    where id=it.product_id and tenant_id=it.tenant_id and nullif(trim(data->>'quantity'),'') is not null;
   else update public.marketplace_external_products set quantity=quantity+it.quantity,updated_at=now() where id=it.product_id and seller_id=it.seller_id; end if;
  end loop;
 end if;
 update public.marketplace_seller_orders set status=p_status,seller_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now() where id=p_order;
 if p_status in ('ready_to_ship','shipped','delivered') then
  insert into public.marketplace_shipments(seller_order_id,carrier,tracking_number,tracking_url,status,shipped_at,delivered_at,events,updated_at)
  values(p_order,p_carrier,p_tracking,p_tracking_url,case when p_status='ready_to_ship' then 'ready' when p_status='shipped' then 'in_transit' else 'delivered' end,
   case when p_status in ('shipped','delivered') then now() end,case when p_status='delivered' then now() end,
   jsonb_build_array(jsonb_build_object('status',p_status,'at',now(),'note',nullif(trim(coalesce(p_note,'')),''))),now())
  on conflict(seller_order_id) do update set carrier=coalesce(excluded.carrier,marketplace_shipments.carrier),tracking_number=coalesce(excluded.tracking_number,marketplace_shipments.tracking_number),
   tracking_url=coalesce(excluded.tracking_url,marketplace_shipments.tracking_url),status=excluded.status,shipped_at=coalesce(excluded.shipped_at,marketplace_shipments.shipped_at),
   delivered_at=coalesce(excluded.delivered_at,marketplace_shipments.delivered_at),events=marketplace_shipments.events||excluded.events,updated_at=now();
 else update public.marketplace_shipments set events=events||jsonb_build_array(jsonb_build_object('status',p_status,'at',now())),updated_at=now() where seller_order_id=p_order; end if;
 update public.marketplace_orders o set status=case
  when not exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status<>'delivered') then 'delivered'
  when not exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status not in ('cancelled','delivered')) then 'cancelled'
  when exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status in ('shipped','delivered')) then 'partially_shipped'
  when exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status in ('confirmed','processing','ready_to_ship')) then 'processing'
  else 'pending' end,updated_at=now() where o.id=parent_id;
 return true;
end; $$;
revoke all on function public.marketplace_seller_update_order(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.marketplace_seller_update_order(uuid,text,text,text,text,text) to authenticated;