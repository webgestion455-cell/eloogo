begin;
drop function if exists public.set_tenant_payment_secrets(uuid, text, text);
commit;