-- Separate seller onboarding readiness from buyer checkout activation.
-- Country records are pre-provisioned but remain closed until reviewed.
begin;

alter table public.mp_countries
  add column if not exists seller_onboarding_enabled boolean not null default false;

insert into public.mp_countries
  (country_code, name_en, name_fr, default_currency, enabled,
   seller_onboarding_enabled, payments_ready, seller_payouts_ready,
   shipping_ready, compliance_reviewed)
values
  ('BJ', 'Benin', 'Bénin', 'XOF', false, false, false, false, false, false),
  ('TG', 'Togo', 'Togo', 'XOF', false, false, false, false, false, false),
  ('CI', 'Côte d’Ivoire', 'Côte d’Ivoire', 'XOF', false, false, false, false, false, false),
  ('SN', 'Senegal', 'Sénégal', 'XOF', false, false, false, false, false, false),
  ('FR', 'France', 'France', 'EUR', false, false, false, false, false, false),
  ('GB', 'United Kingdom', 'Royaume-Uni', 'GBP', false, false, false, false, false, false),
  ('US', 'United States', 'États-Unis', 'USD', false, false, false, false, false, false)
on conflict (country_code) do nothing;

commit;
