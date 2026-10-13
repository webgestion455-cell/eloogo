-- Maintain commerce inventory from explicit stock movements. All quantity changes are transactional.
CREATE OR REPLACE FUNCTION public.apply_commerce_stock_delta(
  p_tenant uuid,
  p_product_name text,
  p_delta integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_matches integer;
  v_product record;
  v_current integer;
  v_next integer;
BEGIN
  IF nullif(trim(coalesce(p_product_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'stock_product_required';
  END IF;

  SELECT count(*) INTO v_matches
    FROM public.records
   WHERE tenant_id = p_tenant
     AND kind = 'product'
     AND lower(trim(title)) = lower(trim(p_product_name));
  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'stock_product_not_found_or_ambiguous';
  END IF;

  SELECT id, data, status INTO v_product
    FROM public.records
   WHERE tenant_id = p_tenant
     AND kind = 'product'
     AND lower(trim(title)) = lower(trim(p_product_name))
   FOR UPDATE;
  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'stock_product_not_found_or_ambiguous';
  END IF;
  IF lower(coalesce(v_product.status, '')) = 'archivé' THEN
    RAISE EXCEPTION 'stock_product_archived';
  END IF;

  BEGIN
    v_current := coalesce(nullif(trim(v_product.data->>'quantity'), '')::integer, 0);
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'invalid_stock_movement';
  END;
  v_next := v_current + p_delta;
  IF v_next < 0 THEN
    RAISE EXCEPTION 'insufficient_stock';
  END IF;

  UPDATE public.records
     SET data = jsonb_set(data, '{quantity}', to_jsonb(v_next::text), true),
         status = CASE WHEN v_next = 0 THEN 'rupture' ELSE 'en stock' END,
         updated_at = now()
   WHERE id = v_product.id
     AND tenant_id = p_tenant;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_commerce_stock_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
  v_product text;
  v_direction text;
  v_quantity integer;
BEGIN
  IF NEW.kind <> 'stock' THEN
    RETURN NEW;
  END IF;
  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector IS DISTINCT FROM 'commerce' THEN
    RETURN NEW;
  END IF;

  v_product := trim(coalesce(NEW.data->>'product', ''));
  v_direction := trim(coalesce(NEW.data->>'direction', ''));
  IF v_product = '' THEN
    RAISE EXCEPTION 'stock_product_required';
  END IF;
  IF v_direction NOT IN ('Entrée', 'Sortie') THEN
    RAISE EXCEPTION 'invalid_stock_movement';
  END IF;
  BEGIN
    v_quantity := (NEW.data->>'quantity')::integer;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'invalid_stock_movement';
  END;
  IF v_quantity NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'invalid_stock_movement';
  END IF;

  NEW.data := jsonb_set(NEW.data, '{stock_applied}', to_jsonb(true), true);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_commerce_stock_movement()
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
    IF OLD.kind = 'stock' AND OLD.data->>'stock_applied' = 'true' THEN
      v_old_delta := (OLD.data->>'quantity')::integer *
        CASE WHEN OLD.data->>'direction' = 'Entrée' THEN 1 ELSE -1 END;
      PERFORM public.apply_commerce_stock_delta(OLD.tenant_id, OLD.data->>'product', -v_old_delta);
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.kind = 'stock' AND OLD.data->>'stock_applied' = 'true' THEN
    v_old_delta := (OLD.data->>'quantity')::integer *
      CASE WHEN OLD.data->>'direction' = 'Entrée' THEN 1 ELSE -1 END;
    PERFORM public.apply_commerce_stock_delta(OLD.tenant_id, OLD.data->>'product', -v_old_delta);
  END IF;

  IF NEW.kind = 'stock' AND NEW.data->>'stock_applied' = 'true' THEN
    v_new_delta := (NEW.data->>'quantity')::integer *
      CASE WHEN NEW.data->>'direction' = 'Entrée' THEN 1 ELSE -1 END;
    PERFORM public.apply_commerce_stock_delta(NEW.tenant_id, NEW.data->>'product', v_new_delta);
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_commerce_stock_delta(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_commerce_stock_movement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_commerce_stock_movement() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_commerce_stock_movement ON public.records;
CREATE TRIGGER validate_commerce_stock_movement
BEFORE INSERT OR UPDATE OF kind, data, tenant_id ON public.records
FOR EACH ROW EXECUTE FUNCTION public.validate_commerce_stock_movement();

DROP TRIGGER IF EXISTS apply_commerce_stock_movement ON public.records;
CREATE TRIGGER apply_commerce_stock_movement
AFTER INSERT OR UPDATE OF kind, data, tenant_id ON public.records
FOR EACH ROW EXECUTE FUNCTION public.apply_commerce_stock_movement();

DROP TRIGGER IF EXISTS reverse_commerce_stock_movement_on_delete ON public.records;
CREATE TRIGGER reverse_commerce_stock_movement_on_delete
AFTER DELETE ON public.records
FOR EACH ROW EXECUTE FUNCTION public.apply_commerce_stock_movement();
