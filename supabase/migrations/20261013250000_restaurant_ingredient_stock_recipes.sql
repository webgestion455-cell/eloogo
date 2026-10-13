-- Restaurant stock ledger, recipe costing and transactional ingredient consumption.
CREATE TABLE public.restaurant_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  unit text NOT NULL CHECK (length(trim(unit)) BETWEEN 1 AND 24),
  stock_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  min_stock_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (min_stock_quantity >= 0),
  unit_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  supplier text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);
CREATE INDEX restaurant_ingredients_tenant_active_idx ON public.restaurant_ingredients(tenant_id, active);

CREATE TABLE public.restaurant_recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  instructions text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, menu_item_id)
);

CREATE TABLE public.restaurant_recipe_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.restaurant_recipes(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES public.restaurant_ingredients(id) ON DELETE RESTRICT,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipe_id, ingredient_id)
);
CREATE INDEX restaurant_recipe_lines_tenant_recipe_idx ON public.restaurant_recipe_lines(tenant_id, recipe_id);

CREATE TABLE public.restaurant_ingredient_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES public.restaurant_ingredients(id) ON DELETE RESTRICT,
  direction text NOT NULL CHECK (direction IN ('in', 'out', 'waste')),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 2 AND 240),
  reference text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX restaurant_ingredient_movements_tenant_date_idx ON public.restaurant_ingredient_movements(tenant_id, created_at DESC);

CREATE TABLE public.restaurant_order_consumptions (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  consumed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.restaurant_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_recipe_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_ingredient_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_order_consumptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.restaurant_ingredients, public.restaurant_recipes, public.restaurant_recipe_lines, public.restaurant_ingredient_movements, public.restaurant_order_consumptions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restaurant_ingredients TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restaurant_recipes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restaurant_recipe_lines TO authenticated;
GRANT SELECT, INSERT ON public.restaurant_ingredient_movements TO authenticated;
REVOKE ALL ON public.restaurant_order_consumptions FROM anon, authenticated;

CREATE POLICY restaurant_ingredients_read ON public.restaurant_ingredients FOR SELECT TO authenticated USING (is_tenant_member(tenant_id));
CREATE POLICY restaurant_ingredients_insert ON public.restaurant_ingredients FOR INSERT TO authenticated WITH CHECK (has_tenant_permission(tenant_id, 'inventory.manage'));
CREATE POLICY restaurant_ingredients_update ON public.restaurant_ingredients FOR UPDATE TO authenticated USING (has_tenant_permission(tenant_id, 'inventory.manage')) WITH CHECK (has_tenant_permission(tenant_id, 'inventory.manage'));
CREATE POLICY restaurant_ingredients_delete ON public.restaurant_ingredients FOR DELETE TO authenticated USING (has_tenant_permission(tenant_id, 'inventory.manage'));

CREATE POLICY restaurant_recipes_read ON public.restaurant_recipes FOR SELECT TO authenticated USING (is_tenant_member(tenant_id));
CREATE POLICY restaurant_recipes_insert ON public.restaurant_recipes FOR INSERT TO authenticated WITH CHECK (has_tenant_permission(tenant_id, 'inventory.manage'));
CREATE POLICY restaurant_recipes_update ON public.restaurant_recipes FOR UPDATE TO authenticated USING (has_tenant_permission(tenant_id, 'inventory.manage')) WITH CHECK (has_tenant_permission(tenant_id, 'inventory.manage'));
CREATE POLICY restaurant_recipes_delete ON public.restaurant_recipes FOR DELETE TO authenticated USING (has_tenant_permission(tenant_id, 'inventory.manage'));

CREATE POLICY restaurant_recipe_lines_read ON public.restaurant_recipe_lines FOR SELECT TO authenticated USING (is_tenant_member(tenant_id));
CREATE POLICY restaurant_recipe_lines_insert ON public.restaurant_recipe_lines FOR INSERT TO authenticated WITH CHECK (has_tenant_permission(tenant_id, 'inventory.manage'));
CREATE POLICY restaurant_recipe_lines_update ON public.restaurant_recipe_lines FOR UPDATE TO authenticated USING (has_tenant_permission(tenant_id, 'inventory.manage')) WITH CHECK (has_tenant_permission(tenant_id, 'inventory.manage'));
CREATE POLICY restaurant_recipe_lines_delete ON public.restaurant_recipe_lines FOR DELETE TO authenticated USING (has_tenant_permission(tenant_id, 'inventory.manage'));

CREATE POLICY restaurant_ingredient_movements_read ON public.restaurant_ingredient_movements FOR SELECT TO authenticated USING (is_tenant_member(tenant_id));
CREATE POLICY restaurant_ingredient_movements_insert ON public.restaurant_ingredient_movements FOR INSERT TO authenticated WITH CHECK (has_tenant_permission(tenant_id, 'inventory.manage'));

CREATE OR REPLACE FUNCTION public.validate_restaurant_recipe_tenant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_menu_tenant uuid;
BEGIN
  SELECT tenant_id INTO v_menu_tenant FROM public.menu_items WHERE id = NEW.menu_item_id;
  IF v_menu_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'restaurant_recipe_tenant_mismatch';
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER restaurant_recipe_tenant_check
BEFORE INSERT OR UPDATE OF tenant_id, menu_item_id ON public.restaurant_recipes
FOR EACH ROW EXECUTE FUNCTION public.validate_restaurant_recipe_tenant();

CREATE OR REPLACE FUNCTION public.validate_restaurant_recipe_line_tenant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_recipe_tenant uuid;
  v_ingredient_tenant uuid;
BEGIN
  SELECT tenant_id INTO v_recipe_tenant FROM public.restaurant_recipes WHERE id = NEW.recipe_id;
  SELECT tenant_id INTO v_ingredient_tenant FROM public.restaurant_ingredients WHERE id = NEW.ingredient_id;
  IF v_recipe_tenant IS DISTINCT FROM NEW.tenant_id OR v_ingredient_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'restaurant_recipe_line_tenant_mismatch';
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER restaurant_recipe_line_tenant_check
BEFORE INSERT OR UPDATE OF tenant_id, recipe_id, ingredient_id ON public.restaurant_recipe_lines
FOR EACH ROW EXECUTE FUNCTION public.validate_restaurant_recipe_line_tenant();

CREATE OR REPLACE FUNCTION public.apply_restaurant_ingredient_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_current numeric(14,3);
  v_unit_cost numeric(14,2);
  v_delta numeric(14,3);
BEGIN
  SELECT stock_quantity, unit_cost INTO v_current, v_unit_cost
    FROM public.restaurant_ingredients
   WHERE id = NEW.ingredient_id AND tenant_id = NEW.tenant_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'restaurant_ingredient_not_found';
  END IF;
  v_delta := CASE WHEN NEW.direction = 'in' THEN NEW.quantity ELSE -NEW.quantity END;
  IF v_current + v_delta < 0 THEN
    RAISE EXCEPTION 'restaurant_insufficient_ingredient_stock';
  END IF;
  UPDATE public.restaurant_ingredients
     SET stock_quantity = v_current + v_delta,
         unit_cost = CASE
           WHEN NEW.direction = 'in' THEN
             CASE WHEN v_current + NEW.quantity > 0
               THEN round(((v_current * v_unit_cost) + (NEW.quantity * NEW.unit_cost)) / (v_current + NEW.quantity), 2)
               ELSE NEW.unit_cost
             END
           ELSE v_unit_cost
         END,
         updated_at = now()
   WHERE id = NEW.ingredient_id AND tenant_id = NEW.tenant_id;
  RETURN NEW;
END
$function$;

CREATE TRIGGER restaurant_ingredient_movement_apply
BEFORE INSERT ON public.restaurant_ingredient_movements
FOR EACH ROW EXECUTE FUNCTION public.apply_restaurant_ingredient_movement();

CREATE OR REPLACE FUNCTION public.consume_restaurant_recipe_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
  v_item jsonb;
  v_recipe_id uuid;
  v_item_id uuid;
  v_qty numeric(14,3);
  v_line record;
  v_inserted uuid;
BEGIN
  IF NEW.status IS DISTINCT FROM 'preparing' OR OLD.status = 'preparing' THEN
    RETURN NEW;
  END IF;

  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector IS DISTINCT FROM 'restaurant' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.restaurant_order_consumptions(order_id, tenant_id)
  VALUES (NEW.id, NEW.tenant_id)
  ON CONFLICT (order_id) DO NOTHING
  RETURNING order_id INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN NEW;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(NEW.items, '[]'::jsonb)) AS x(value)
  LOOP
    BEGIN
      v_item_id := (v_item->>'item_id')::uuid;
      v_qty := greatest(1, least(50, coalesce((v_item->>'qty')::numeric, 1)));
    EXCEPTION WHEN others THEN
      CONTINUE;
    END;

    SELECT id INTO v_recipe_id
      FROM public.restaurant_recipes
     WHERE tenant_id = NEW.tenant_id AND menu_item_id = v_item_id;
    IF v_recipe_id IS NULL THEN
      CONTINUE;
    END IF;

    FOR v_line IN
      SELECT l.ingredient_id, l.quantity, i.name, i.unit, i.unit_cost
        FROM public.restaurant_recipe_lines l
        JOIN public.restaurant_ingredients i
          ON i.id = l.ingredient_id AND i.tenant_id = l.tenant_id
       WHERE l.tenant_id = NEW.tenant_id AND l.recipe_id = v_recipe_id
    LOOP
      INSERT INTO public.restaurant_ingredient_movements(
        tenant_id, ingredient_id, direction, quantity, unit_cost, reason, reference
      )
      VALUES (
        NEW.tenant_id, v_line.ingredient_id, 'out', v_line.quantity * v_qty,
        v_line.unit_cost, 'Consommation de recette pour commande #' || NEW.number,
        NEW.id::text
      );
    END LOOP;
  END LOOP;

  RETURN NEW;
END
$function$;

CREATE TRIGGER restaurant_order_consume_ingredients
BEFORE UPDATE OF status ON public.orders
FOR EACH ROW
WHEN (NEW.status = 'preparing' AND OLD.status IS DISTINCT FROM 'preparing')
EXECUTE FUNCTION public.consume_restaurant_recipe_stock();

INSERT INTO public.role_permissions (sector, role, permission)
VALUES ('restaurant', 'manager', 'inventory.manage')
ON CONFLICT (sector, role, permission) DO NOTHING;
