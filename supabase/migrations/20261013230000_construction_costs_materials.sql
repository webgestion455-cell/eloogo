-- Construction: track material movements against the material inventory and add project-cost permissions.
insert into public.role_permissions (sector, role, permission)
values
  ('construction', 'manager', 'rec.expense'),
  ('construction', 'manager', 'rec.material_movement'),
  ('construction', 'site_manager', 'rec.expense'),
  ('construction', 'site_manager', 'rec.material_movement'),
  ('construction', 'accountant', 'rec.expense')
on conflict (sector, role, permission) do nothing;

CREATE OR REPLACE FUNCTION public.apply_construction_material_delta(
  p_tenant uuid,
  p_material_name text,
  p_delta integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_matches integer;
  v_material record;
  v_current integer;
  v_next integer;
BEGIN
  IF nullif(trim(coalesce(p_material_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'material_movement_material_required';
  END IF;

  SELECT count(*) INTO v_matches
    FROM public.records
   WHERE tenant_id = p_tenant
     AND kind = 'material'
     AND lower(trim(title)) = lower(trim(p_material_name));
  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'material_movement_material_not_found';
  END IF;

  SELECT id, data INTO v_material
    FROM public.records
   WHERE tenant_id = p_tenant
     AND kind = 'material'
     AND lower(trim(title)) = lower(trim(p_material_name))
   FOR UPDATE;
  IF v_material.id IS NULL THEN
    RAISE EXCEPTION 'material_movement_material_not_found';
  END IF;

  BEGIN
    v_current := coalesce(nullif(trim(v_material.data->>'quantity'), '')::integer, 0);
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'invalid_material_movement';
  END;
  v_next := v_current + p_delta;
  IF v_next < 0 THEN
    RAISE EXCEPTION 'insufficient_stock';
  END IF;

  UPDATE public.records
     SET data = jsonb_set(data, '{quantity}', to_jsonb(v_next::text), true),
         updated_at = now()
   WHERE id = v_material.id
     AND tenant_id = p_tenant;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_construction_material_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
  v_material text;
  v_direction text;
  v_quantity integer;
BEGIN
  IF NEW.kind <> 'material_movement' THEN
    RETURN NEW;
  END IF;
  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector IS DISTINCT FROM 'construction' THEN
    RETURN NEW;
  END IF;

  v_material := trim(coalesce(NEW.data->>'material', ''));
  v_direction := trim(coalesce(NEW.data->>'direction', ''));
  IF v_material = '' THEN
    RAISE EXCEPTION 'material_movement_material_required';
  END IF;
  IF v_direction NOT IN ('Entrée', 'Sortie') THEN
    RAISE EXCEPTION 'invalid_material_movement';
  END IF;
  BEGIN
    v_quantity := (NEW.data->>'quantity')::integer;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'invalid_material_movement';
  END;
  IF v_quantity NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'invalid_material_movement';
  END IF;

  NEW.data := jsonb_set(NEW.data, '{material_applied}', to_jsonb(true), true);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_construction_material_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_old_delta integer;
  v_new_delta integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.kind = 'material_movement' AND OLD.data->>'material_applied' = 'true' THEN
      v_old_delta := (OLD.data->>'quantity')::integer *
        CASE WHEN OLD.data->>'direction' = 'Entrée' THEN 1 ELSE -1 END;
      PERFORM public.apply_construction_material_delta(OLD.tenant_id, OLD.data->>'material', -v_old_delta);
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.kind = 'material_movement' AND OLD.data->>'material_applied' = 'true' THEN
    v_old_delta := (OLD.data->>'quantity')::integer *
      CASE WHEN OLD.data->>'direction' = 'Entrée' THEN 1 ELSE -1 END;
    PERFORM public.apply_construction_material_delta(OLD.tenant_id, OLD.data->>'material', -v_old_delta);
  END IF;

  IF NEW.kind = 'material_movement' AND NEW.data->>'material_applied' = 'true' THEN
    v_new_delta := (NEW.data->>'quantity')::integer *
      CASE WHEN NEW.data->>'direction' = 'Entrée' THEN 1 ELSE -1 END;
    PERFORM public.apply_construction_material_delta(NEW.tenant_id, NEW.data->>'material', v_new_delta);
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_construction_material_delta(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_construction_material_movement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_construction_material_movement() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_construction_material_movement ON public.records;
CREATE TRIGGER validate_construction_material_movement
BEFORE INSERT OR UPDATE OF kind, data, tenant_id ON public.records
FOR EACH ROW EXECUTE FUNCTION public.validate_construction_material_movement();

DROP TRIGGER IF EXISTS apply_construction_material_movement ON public.records;
CREATE TRIGGER apply_construction_material_movement
AFTER INSERT OR UPDATE OF kind, data, tenant_id ON public.records
FOR EACH ROW EXECUTE FUNCTION public.apply_construction_material_movement();

DROP TRIGGER IF EXISTS reverse_construction_material_movement_on_delete ON public.records;
CREATE TRIGGER reverse_construction_material_movement_on_delete
AFTER DELETE ON public.records
FOR EACH ROW EXECUTE FUNCTION public.apply_construction_material_movement();
