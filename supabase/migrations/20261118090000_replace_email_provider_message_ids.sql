-- Rename provider-specific delivery IDs without changing or deleting existing message history.
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('contact_message_replies'),
      ('platform_customer_email_messages'),
      ('tenant_customer_email_messages')
    ) AS tables_to_update(table_name)
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = item.table_name
        AND column_name = 'resend_email_id'
    ) AND NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = item.table_name
        AND column_name = 'provider_message_id'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I RENAME COLUMN resend_email_id TO provider_message_id',
        item.table_name
      );
    END IF;
  END LOOP;
END $$;
