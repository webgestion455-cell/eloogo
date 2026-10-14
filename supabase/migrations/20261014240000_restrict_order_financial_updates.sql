-- Financial order fields must only be changed by permission-checked server functions/webhooks.
REVOKE UPDATE ON TABLE public.orders FROM anon, authenticated;
DO $$
DECLARE v_column record;
BEGIN
  FOR v_column IN
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'orders'
  LOOP
    EXECUTE format('REVOKE UPDATE (%I) ON TABLE public.orders FROM anon, authenticated', v_column.column_name);
  END LOOP;
END;
$$;
GRANT UPDATE (status, driver_id, updated_at) ON TABLE public.orders TO authenticated;
