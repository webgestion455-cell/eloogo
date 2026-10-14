-- Financial state and order totals are server-controlled. Client-side RLS alone is not
-- enough because a tenant manager could otherwise forge a paid status or alter a paid total.
CREATE OR REPLACE FUNCTION public.guard_order_payment_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_role text := coalesce(auth.jwt() ->> 'role', '');
BEGIN
  IF v_role NOT IN ('service_role', 'supabase_admin', 'postgres')
     AND current_user NOT IN ('service_role', 'supabase_admin', 'postgres') THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'orders_must_be_created_by_trusted_checkout'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
      OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
      OR NEW.payment_mode IS DISTINCT FROM OLD.payment_mode
      OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
      OR NEW.commission_rate IS DISTINCT FROM OLD.commission_rate
      OR NEW.commission_amount IS DISTINCT FROM OLD.commission_amount
      OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
      OR NEW.total IS DISTINCT FROM OLD.total
      OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
      OR NEW.delivery_fee IS DISTINCT FROM OLD.delivery_fee
      OR NEW.discount IS DISTINCT FROM OLD.discount
      OR NEW.items IS DISTINCT FROM OLD.items
      OR NEW.source IS DISTINCT FROM OLD.source
      OR NEW.customer_phone IS DISTINCT FROM OLD.customer_phone
      OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
      OR NEW.number IS DISTINCT FROM OLD.number
    THEN
      RAISE EXCEPTION 'order_payment_fields_server_managed'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS guard_order_payment_fields ON public.orders;
CREATE TRIGGER guard_order_payment_fields
BEFORE INSERT OR UPDATE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.guard_order_payment_fields();

CREATE OR REPLACE FUNCTION public.prevent_paid_order_deletion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_role text := coalesce(auth.jwt() ->> 'role', '');
BEGIN
  IF OLD.payment_status = 'paid'
    AND v_role NOT IN ('service_role', 'supabase_admin', 'postgres')
    AND current_user NOT IN ('service_role', 'supabase_admin', 'postgres')
  THEN
    RAISE EXCEPTION 'paid_orders_cannot_be_deleted'
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS prevent_paid_order_deletion ON public.orders;
CREATE TRIGGER prevent_paid_order_deletion
BEFORE DELETE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.prevent_paid_order_deletion();

REVOKE ALL ON FUNCTION public.guard_order_payment_fields() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_order_payment_fields() TO service_role;
REVOKE ALL ON FUNCTION public.prevent_paid_order_deletion() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_paid_order_deletion() TO service_role;
