-- Reserve recipe ingredients as soon as a restaurant order is created.
-- Releasing an order before preparation restores stock; starting preparation finalizes the consumption.
ALTER TABLE public.restaurant_order_consumptions
  ADD COLUMN IF NOT EXISTS prepared_at timestamptz,
  ADD COLUMN IF NOT EXISTS released_at timestamptz;

-- Rows created by the previous trigger represent orders that had already entered preparation.
UPDATE public.restaurant_order_consumptions
   SET prepared_at = consumed_at
 WHERE prepared_at IS NULL;

CREATE OR REPLACE FUNCTION public.reserve_restaurant_order_ingredients(
  p_order_id uuid,
  p_tenant_id uuid,
  p_order_number integer,
  p_items jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_need record;
  v_inserted uuid;
BEGIN
  INSERT INTO public.restaurant_order_consumptions(order_id, tenant_id)
  VALUES (p_order_id, p_tenant_id)
  ON CONFLICT (order_id) DO NOTHING
  RETURNING order_id INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN;
  END IF;

  FOR v_need IN
    SELECT rl.ingredient_id,
           sum(rl.quantity * greatest(1, least(50, coalesce((oi.value->>'qty')::numeric, 1))))::numeric(14,3) AS needed,
           i.unit_cost
      FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) AS oi(value)
      JOIN public.restaurant_recipes r
        ON r.tenant_id = p_tenant_id
       AND r.menu_item_id = (oi.value->>'item_id')::uuid
      JOIN public.restaurant_recipe_lines rl
        ON rl.tenant_id = p_tenant_id AND rl.recipe_id = r.id
      JOIN public.restaurant_ingredients i
        ON i.tenant_id = p_tenant_id AND i.id = rl.ingredient_id
     GROUP BY rl.ingredient_id, i.unit_cost
  LOOP
    INSERT INTO public.restaurant_ingredient_movements(
      tenant_id, ingredient_id, direction, quantity, unit_cost, reason, reference
    )
    VALUES (
      p_tenant_id, v_need.ingredient_id, 'out', v_need.needed, v_need.unit_cost,
      'Réservation de stock pour commande #' || p_order_number, p_order_id::text
    );
  END LOOP;
END
$function$;

REVOKE ALL ON FUNCTION public.reserve_restaurant_order_ingredients(uuid, uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_restaurant_stock_after_order_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
BEGIN
  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector = 'restaurant' AND NEW.status IS DISTINCT FROM 'cancelled' THEN
    PERFORM public.reserve_restaurant_order_ingredients(NEW.id, NEW.tenant_id, NEW.number, NEW.items);
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER restaurant_order_reserve_ingredients
AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.reserve_restaurant_stock_after_order_insert();

CREATE OR REPLACE FUNCTION public.consume_restaurant_recipe_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
  v_consumption record;
  v_need record;
BEGIN
  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector IS DISTINCT FROM 'restaurant' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'preparing' AND OLD.status IS DISTINCT FROM 'preparing' THEN
    SELECT * INTO v_consumption
      FROM public.restaurant_order_consumptions
     WHERE order_id = NEW.id
     FOR UPDATE;

    IF NOT FOUND THEN
      -- Legacy order created before ingredient reservation was enabled.
      PERFORM public.reserve_restaurant_order_ingredients(NEW.id, NEW.tenant_id, NEW.number, NEW.items);
      SELECT * INTO v_consumption
        FROM public.restaurant_order_consumptions
       WHERE order_id = NEW.id
       FOR UPDATE;
    END IF;

    IF v_consumption.released_at IS NOT NULL THEN
      RAISE EXCEPTION 'restaurant_order_stock_already_released';
    END IF;

    UPDATE public.restaurant_order_consumptions
       SET prepared_at = coalesce(prepared_at, now())
     WHERE order_id = NEW.id;
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    SELECT * INTO v_consumption
      FROM public.restaurant_order_consumptions
     WHERE order_id = NEW.id
     FOR UPDATE;

    IF FOUND AND v_consumption.prepared_at IS NULL AND v_consumption.released_at IS NULL THEN
      FOR v_need IN
        SELECT ingredient_id, quantity AS needed, unit_cost
          FROM public.restaurant_ingredient_movements
         WHERE tenant_id = NEW.tenant_id
           AND reference = NEW.id::text
           AND direction = 'out'
           AND reason = 'Réservation de stock pour commande #' || NEW.number
            LOOP
        INSERT INTO public.restaurant_ingredient_movements(
          tenant_id, ingredient_id, direction, quantity, unit_cost, reason, reference
        )
        VALUES (
          NEW.tenant_id, v_need.ingredient_id, 'in', v_need.needed, v_need.unit_cost,
          'Restitution de stock après annulation commande #' || NEW.number, NEW.id::text
        );
      END LOOP;

      UPDATE public.restaurant_order_consumptions
         SET released_at = now()
       WHERE order_id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS restaurant_order_consume_ingredients ON public.orders;
CREATE TRIGGER restaurant_order_consume_ingredients
BEFORE UPDATE OF status ON public.orders
FOR EACH ROW
WHEN (
  (NEW.status = 'preparing' AND OLD.status IS DISTINCT FROM 'preparing')
  OR (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
)
EXECUTE FUNCTION public.consume_restaurant_recipe_stock();
