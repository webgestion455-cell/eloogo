-- Distinguish direct/manual payments from provider-managed online payments.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_flow text;

UPDATE public.orders
SET payment_flow = CASE
  WHEN payment_method = 'cash' THEN 'cash'
  WHEN payment_method = 'transfer' THEN 'manual'
  WHEN payment_method = 'mobile_money'
       AND payment_reference IS NULL
       AND payment_mode = 'direct' THEN 'manual'
  WHEN payment_method IN ('card', 'mobile_money') THEN 'online'
  ELSE 'cash'
END
WHERE payment_flow IS NULL;

ALTER TABLE public.orders ALTER COLUMN payment_flow SET DEFAULT 'cash';
ALTER TABLE public.orders ALTER COLUMN payment_flow SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass AND conname = 'orders_payment_flow_check'
  ) THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_payment_flow_check
      CHECK (payment_flow IN ('cash', 'manual', 'online'));
  END IF;
END $$;

-- Payment flow is financial state: only trusted server-side checkout code may alter it.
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
      OR NEW.payment_flow IS DISTINCT FROM OLD.payment_flow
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
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "perm update" ON public.reviews;
CREATE POLICY "perm update" ON public.reviews
FOR UPDATE TO authenticated
USING (
  public.has_tenant_permission(tenant_id, 'marketing.manage')
  OR public.has_tenant_permission(tenant_id, 'site.edit')
)
WITH CHECK (
  public.has_tenant_permission(tenant_id, 'marketing.manage')
  OR public.has_tenant_permission(tenant_id, 'site.edit')
);

DROP POLICY IF EXISTS "perm delete" ON public.reviews;
CREATE POLICY "perm delete" ON public.reviews
FOR DELETE TO authenticated
USING (
  public.has_tenant_permission(tenant_id, 'marketing.manage')
  OR public.has_tenant_permission(tenant_id, 'site.edit')
);

-- Remove obsolete duplicate fields from every tenant; direct payment details remain
-- in direct_mobile_money_* and direct_bank_* settings, used by checkout and tracking.
UPDATE public.tenants
SET settings = settings - 'mobile_money_number' - 'bank_details'
WHERE settings ? 'mobile_money_number' OR settings ? 'bank_details';
