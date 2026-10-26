alter table public.tenant_chat_settings
  add column if not exists brand_logo_path text;

comment on column public.tenant_chat_settings.brand_logo_path is
  'Private Supabase Storage path for the tenant chat brand logo; public access is provided only through short-lived signed URLs.';
