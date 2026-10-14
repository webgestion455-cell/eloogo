-- Financial state is server-controlled. Browser-authenticated users may manage order
-- workflow fields, but cannot forge payment confirmations, provider references or commissions.
CREATE OR REPLACE FUNCTION public.guard_order_payment_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_role text := coalesce(auth.jwt() ->> 'role', '');
  v_trusted_source text := coalesce(current_setting('app.payment_update_source', true), '');
BEGIN
  IF (
    NEW.payment_status IS DISTINCT FROM OLD.payment_status OR
    NEW.payment_method IS DISTINCT FROM OLD.payment_method OR
    NEW.payment_mode IS DISTINCT FROM OLD.payment_mode OR
    NEW.payment_reference IS DISTINCT FROM OLD.payment_reference OR
    NEW.commission_rate IS DISTINCT FROM OLD.commission_rate OR
    NEW.commission_amount IS DISTINCT FROM OLD.commission_amount OR
    NEW.net_amount IS DISTINCT FROM OLD.net_amount
  ) AND v_role NOT IN ('service_role', 'supabase_admin', 'postgres')
    AND current_user NOT IN ('service_role', 'supabase_admin', 'postgres')
    AND v_trusted_source <> 'trusted_rpc'
  THEN
    RAISE EXCEPTION 'order_payment_fields_server_managed'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_order_payment_fields ON public.orders;
CREATE TRIGGER guard_order_payment_fields
BEFORE UPDATE OF payment_status, payment_method, payment_mode, payment_reference,
  commission_rate, commission_amount, net_amount
ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.guard_order_payment_fields();

REVOKE ALL ON FUNCTION public.guard_order_payment_fields() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_order_payment_fields() TO service_role;
