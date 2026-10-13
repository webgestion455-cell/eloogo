-- Restaurant cashier shifts and end-of-shift cash reconciliation.
CREATE TABLE public.restaurant_cash_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  opened_by uuid,
  closed_by uuid,
  opening_cash numeric(14,2) NOT NULL CHECK (opening_cash >= 0),
  closing_cash numeric(14,2) CHECK (closing_cash >= 0),
  expected_cash numeric(14,2),
  difference numeric(14,2),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  notes text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE UNIQUE INDEX restaurant_one_open_cash_shift_per_tenant
  ON public.restaurant_cash_shifts(tenant_id) WHERE status = 'open';
CREATE INDEX restaurant_cash_shifts_tenant_opened_idx
  ON public.restaurant_cash_shifts(tenant_id, opened_at DESC);

CREATE TABLE public.restaurant_cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  shift_id uuid NOT NULL REFERENCES public.restaurant_cash_shifts(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('sale', 'cash_in', 'cash_out', 'refund')),
  method text NOT NULL CHECK (method IN ('cash', 'mobile_money', 'card', 'transfer')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  description text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id)
);
CREATE INDEX restaurant_cash_movements_shift_idx
  ON public.restaurant_cash_movements(tenant_id, shift_id, created_at DESC);

ALTER TABLE public.restaurant_cash_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_cash_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.restaurant_cash_shifts, public.restaurant_cash_movements FROM anon, authenticated;
GRANT SELECT, INSERT ON public.restaurant_cash_shifts TO authenticated;
GRANT SELECT, INSERT ON public.restaurant_cash_movements TO authenticated;

CREATE POLICY restaurant_cash_shifts_read ON public.restaurant_cash_shifts
  FOR SELECT TO authenticated USING (is_tenant_member(tenant_id));
CREATE POLICY restaurant_cash_shifts_open ON public.restaurant_cash_shifts
  FOR INSERT TO authenticated WITH CHECK (
    has_tenant_permission(tenant_id, 'cash.manage')
    AND status = 'open'
    AND opened_by = auth.uid()
  );
CREATE POLICY restaurant_cash_movements_read ON public.restaurant_cash_movements
  FOR SELECT TO authenticated USING (is_tenant_member(tenant_id));
CREATE POLICY restaurant_cash_movements_manual_insert ON public.restaurant_cash_movements
  FOR INSERT TO authenticated WITH CHECK (
    has_tenant_permission(tenant_id, 'cash.manage')
    AND kind IN ('cash_in', 'cash_out')
    AND method = 'cash'
    AND EXISTS (
      SELECT 1 FROM public.restaurant_cash_shifts s
       WHERE s.id = shift_id AND s.tenant_id = restaurant_cash_movements.tenant_id AND s.status = 'open'
    )
  );

CREATE OR REPLACE FUNCTION public.close_restaurant_cash_shift(
  p_shift_id uuid,
  p_closing_cash numeric,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid;
  v_opening numeric(14,2);
  v_expected numeric(14,2);
  v_difference numeric(14,2);
BEGIN
  IF p_closing_cash IS NULL OR p_closing_cash < 0 THEN
    RAISE EXCEPTION 'invalid_closing_cash';
  END IF;

  SELECT tenant_id, opening_cash INTO v_tenant, v_opening
    FROM public.restaurant_cash_shifts
   WHERE id = p_shift_id AND status = 'open'
   FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'cash_shift_not_open'; END IF;
  IF NOT public.has_tenant_permission(v_tenant, 'cash.manage') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT round(v_opening + coalesce(sum(
    CASE
      WHEN kind = 'cash_in' THEN amount
      WHEN kind IN ('cash_out', 'refund') AND method = 'cash' THEN -amount
      WHEN kind = 'sale' AND method = 'cash' THEN amount
      ELSE 0
    END
  ), 0), 2)
    INTO v_expected
    FROM public.restaurant_cash_movements
   WHERE tenant_id = v_tenant AND shift_id = p_shift_id;

  v_difference := round(p_closing_cash - v_expected, 2);

  UPDATE public.restaurant_cash_shifts
     SET closing_cash = p_closing_cash,
         expected_cash = v_expected,
         difference = v_difference,
         status = 'closed',
         closed_by = auth.uid(),
         closed_at = now(),
         notes = nullif(trim(coalesce(p_notes, '')), '')
   WHERE id = p_shift_id;

  RETURN jsonb_build_object('expected_cash', v_expected, 'difference', v_difference);
END
$function$;
REVOKE ALL ON FUNCTION public.close_restaurant_cash_shift(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_restaurant_cash_shift(uuid, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_restaurant_pos_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
  v_shift uuid;
BEGIN
  IF NEW.payment_status IS DISTINCT FROM 'paid'
     OR OLD.payment_status IS NOT DISTINCT FROM 'paid'
     OR NEW.payment_mode IS DISTINCT FROM 'direct'
     OR NEW.source IS DISTINCT FROM 'pos' THEN
    RETURN NEW;
  END IF;

  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector IS DISTINCT FROM 'restaurant' THEN RETURN NEW; END IF;

  SELECT id INTO v_shift
    FROM public.restaurant_cash_shifts
   WHERE tenant_id = NEW.tenant_id AND status = 'open'
   ORDER BY opened_at DESC
   LIMIT 1
   FOR UPDATE;

  IF v_shift IS NULL THEN RAISE EXCEPTION 'restaurant_cash_shift_required'; END IF;

  INSERT INTO public.restaurant_cash_movements(
    tenant_id, shift_id, order_id, kind, method, amount, description, created_by
  )
  VALUES (
    NEW.tenant_id, v_shift, NEW.id, 'sale',
    coalesce(nullif(NEW.payment_method, ''), 'cash'),
    NEW.total,
    'Commande #' || NEW.number,
    auth.uid()
  )
  ON CONFLICT (order_id) DO NOTHING;

  RETURN NEW;
END
$function$;

CREATE TRIGGER restaurant_pos_payment_cash_movement
AFTER UPDATE OF payment_status, payment_mode, payment_method ON public.orders
FOR EACH ROW
WHEN (NEW.payment_status = 'paid' AND NEW.payment_mode = 'direct' AND OLD.payment_status IS DISTINCT FROM 'paid')
EXECUTE FUNCTION public.record_restaurant_pos_payment();

INSERT INTO public.role_permissions (sector, role, permission)
VALUES
  ('restaurant', 'manager', 'cash.manage'),
  ('restaurant', 'cashier', 'cash.manage')
ON CONFLICT (sector, role, permission) DO NOTHING;
