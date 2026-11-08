begin;

alter table public.payment_providers
  drop constraint if exists payment_providers_api_status_check;

alter table public.payment_providers
  add constraint payment_providers_api_status_check
  check (api_status = any (array[
    'not_checked'::text,
    'connected'::text,
    'error'::text,
    'not_configured'::text,
    'needs_live_credentials'::text
  ]));

commit;
