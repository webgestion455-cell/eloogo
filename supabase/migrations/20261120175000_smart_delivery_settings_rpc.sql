create or replace function public.save_smart_delivery_settings(
  p_tenant_id uuid,
  p_pricing_config jsonb,
  p_management_mode text,
  p_default_vehicle text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_use_fuel boolean;
  v_base numeric;
  v_cost_per_minute numeric;
  v_cost_per_km numeric;
  v_margin numeric;
  v_minimum numeric;
  v_maximum numeric;
  v_consumption numeric;
  v_maintenance numeric;
begin
  if auth.uid() is null or not public.has_tenant_permission(p_tenant_id, 'delivery.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_management_mode not in ('automatic','semi_automatic','manual')
     or p_default_vehicle not in ('car','scooter','bike','small_truck')
     or jsonb_typeof(p_pricing_config) <> 'object' then
    raise exception 'invalid_delivery_settings' using errcode = '22023';
  end if;

  v_use_fuel := coalesce((p_pricing_config->>'use_fuel_observation')::boolean,false);
  v_base := nullif(p_pricing_config->>'base_fee','')::numeric;
  v_cost_per_minute := nullif(p_pricing_config->>'cost_per_minute','')::numeric;
  v_cost_per_km := nullif(p_pricing_config->>'cost_per_km','')::numeric;
  v_margin := coalesce(nullif(p_pricing_config->>'margin_percent','')::numeric,0);
  v_minimum := coalesce(nullif(p_pricing_config->>'minimum_fee','')::numeric,0);
  v_maximum := nullif(p_pricing_config->>'maximum_fee','')::numeric;
  v_consumption := nullif(p_pricing_config->>'fuel_consumption_l_per_100km','')::numeric;
  v_maintenance := nullif(p_pricing_config->>'maintenance_cost_per_km','')::numeric;

  if v_base is null or v_base < 0 or v_cost_per_minute is null or v_cost_per_minute < 0
     or v_margin < 0 or v_margin > 100 or v_minimum < 0
     or (v_maximum is not null and (v_maximum < 0 or v_maximum < v_minimum))
     or (v_use_fuel and (v_consumption is null or v_consumption <= 0 or v_maintenance is null or v_maintenance < 0))
     or (not v_use_fuel and (v_cost_per_km is null or v_cost_per_km < 0))
     or coalesce(nullif(p_pricing_config->>'free_delivery_min_order','')::numeric,0) < 0 then
    raise exception 'invalid_delivery_pricing' using errcode = '22023';
  end if;

  if p_management_mode='semi_automatic' then
    update public.delivery_profiles
       set pending_pricing_config=p_pricing_config,
           management_mode=p_management_mode,
           default_vehicle=p_default_vehicle,
           updated_at=now()
     where tenant_id=p_tenant_id;
  else
    update public.delivery_profiles
       set pricing_config=p_pricing_config,
           pending_pricing_config=null,
           management_mode=p_management_mode,
           default_vehicle=p_default_vehicle,
           updated_at=now()
     where tenant_id=p_tenant_id;
  end if;
  if not found then raise exception 'delivery_profile_not_found'; end if;

  insert into public.delivery_audit_events(tenant_id,actor_id,event_type,after_state,source)
  values (p_tenant_id,auth.uid(),'delivery.settings.updated',
    jsonb_build_object('management_mode',p_management_mode,'default_vehicle',p_default_vehicle,'pricing_config',p_pricing_config),
    'tenant');
  return true;
end;
$$;
revoke all on function public.save_smart_delivery_settings(uuid,jsonb,text,text) from public, anon;
grant execute on function public.save_smart_delivery_settings(uuid,jsonb,text,text) to authenticated;
