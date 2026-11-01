-- Central configuration for ElooGo platform email identity.
-- Tenant/company email identities remain separate and are not modified.
alter table public.platform_settings
  add column if not exists email_brand_logo_url text,
  add column if not exists email_default_signoff text not null default 'Cordialement,',
  add column if not exists email_default_title text not null default 'Équipe ElooGo';

alter table public.platform_staff
  add column if not exists display_name text,
  add column if not exists email_title text,
  add column if not exists email_signoff text;

alter table public.platform_staff_invitations
  add column if not exists email_title text,
  add column if not exists email_signoff text;

alter table public.platform_customer_email_messages
  add column if not exists sender_title text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_email_logo_url_https'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_email_logo_url_https
      check (email_brand_logo_url is null or email_brand_logo_url ~ '^https://')
      not valid;
  end if;
end $$;
