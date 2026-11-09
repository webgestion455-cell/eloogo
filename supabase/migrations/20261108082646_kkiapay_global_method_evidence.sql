-- KKiaPay's public documentation lists its methods generally, not a reliable per-country matrix.
-- Move these methods out of country-specific rows so the UI cannot imply unsupported country/operator pairs.
alter table public.payment_provider_country_capabilities
  drop constraint if exists payment_provider_country_capabilities_capability_type_check;
alter table public.payment_provider_country_capabilities
  add constraint payment_provider_country_capabilities_capability_type_check
  check (capability_type in ('merchant_registration','payer_collection','settlement','card_geography','method_support'));

delete from public.provider_payment_methods
where provider_id='kkiapay'
  and coverage_status='needs_confirmation'
  and source_url='https://kkiapay.me/'
  and country_code in ('BJ','CI','TG','SN','NE','BF');

insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'kkiapay',null,'method_support',m.method_id,null,'documented',false,
 'https://kkiapay.me/faq/?lang=en',
 'Moyen cité par KKiaPay dans sa documentation générale; la disponibilité exacte par pays, devise et compte marchand doit être confirmée avant activation.'
from (values
 ('mtn_momo'),('moov_money'),('celtiis_cash'),('orange_money'),('free_money'),('tmoney'),('wave'),('visa'),('mastercard')
) m(method_id)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='kkiapay' and x.country_code is null and x.capability_type='method_support' and x.method_id=m.method_id and x.currency is null);
