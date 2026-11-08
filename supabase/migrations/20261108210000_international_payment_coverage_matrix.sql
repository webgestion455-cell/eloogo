-- ElooGo international payment coverage matrix.
-- Evidence is provider-specific. Unknown settlement corridors and merchant eligibility remain disabled.
create table if not exists public.payment_country_catalog (
  country_code char(2) primary key,
  country_name text not null,
  currency char(3) not null,
  region text not null,
  active boolean not null default true,
  source_url text,
  checked_at timestamptz not null default now()
);

alter table public.payment_countries
  add column if not exists merchant_eligibility_status text not null default 'needs_confirmation'
    check (merchant_eligibility_status in ('documented','merchant_confirmed','needs_confirmation','unsupported')),
  add column if not exists payer_eligibility_status text not null default 'needs_confirmation'
    check (payer_eligibility_status in ('documented','merchant_confirmed','needs_confirmation','unsupported')),
  add column if not exists settlement_status text not null default 'needs_confirmation'
    check (settlement_status in ('documented','merchant_confirmed','needs_confirmation','unsupported')),
  add column if not exists coverage_notes text;

create table if not exists public.payment_provider_country_capabilities (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null references public.payment_providers(id) on delete restrict,
  country_code char(2),
  capability_type text not null check (capability_type in ('merchant_registration','payer_collection','settlement','card_geography')),
  method_id text references public.payment_methods(id) on delete restrict,
  currency char(3),
  coverage_status text not null default 'needs_confirmation'
    check (coverage_status in ('documented','merchant_confirmed','needs_confirmation','unsupported')),
  enabled boolean not null default false,
  source_url text,
  notes text,
  checked_at timestamptz not null default now()
);
create unique index if not exists payment_provider_country_capability_unique
  on public.payment_provider_country_capabilities
  (provider_id, coalesce(country_code, '--'), capability_type, coalesce(method_id, '--'), coalesce(currency, '---'));
create index if not exists payment_provider_country_capability_lookup
  on public.payment_provider_country_capabilities(provider_id, country_code, capability_type, enabled);

insert into public.payment_country_catalog(country_code,country_name,currency,region,source_url) values
 ('BJ','Bénin','XOF','Afrique de l’Ouest','https://qosic.gitbook.io/qospay/api-documentation/paiement'),
 ('BF','Burkina Faso','XOF','Afrique de l’Ouest','https://docs.fedapay.com/payment-methods/en/payment-methods-en'),
 ('CI','Côte d’Ivoire','XOF','Afrique de l’Ouest','https://docs.fedapay.com/payment-methods/en/payment-methods-en'),
 ('GN','Guinée','GNF','Afrique de l’Ouest','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays'),
 ('ML','Mali','XOF','Afrique de l’Ouest','https://docs.fedapay.com/payment-methods/en/payment-methods-en'),
 ('NE','Niger','XOF','Afrique de l’Ouest','https://docs.fedapay.com/payment-methods/en/payment-methods-en'),
 ('SN','Sénégal','XOF','Afrique de l’Ouest','https://docs.fedapay.com/payment-methods/en/payment-methods-en'),
 ('TG','Togo','XOF','Afrique de l’Ouest','https://qosic.gitbook.io/qospay/api-documentation/paiement')
on conflict(country_code) do update set country_name=excluded.country_name,currency=excluded.currency,region=excluded.region,source_url=excluded.source_url,checked_at=now();

-- Expand the canonical method vocabulary to cover documented FedaPay/QosPay operator names.
insert into public.payment_methods(id,label,category,brand) values
 ('bmo','BMO','wallet','BMO'),
 ('coris_money','Coris Money','wallet','Coris Money'),
 ('airtel_money','Airtel Money','mobile_money','Airtel'),
 ('mixx_by_yas','Mixx by Yas','mobile_money','Yas'),
 ('togo_com','TogoCom / TMoney','mobile_money','TogoCom'),
 ('togocel','Togocel','mobile_money','Togocel')
on conflict(id) do update set label=excluded.label,category=excluded.category,brand=excluded.brand;

-- FedaPay's official merchant-country list and collection-method matrix.
with countries(code,currency) as (values
 ('BJ','XOF'),('BF','XOF'),('CI','XOF'),('GN','GNF'),('ML','XOF'),('NE','XOF'),('SN','XOF'),('TG','XOF')
)
insert into public.payment_countries(provider_id,merchant_country,payer_country,settlement_country,currency,coverage_status,source_url,enabled,
 merchant_eligibility_status,payer_eligibility_status,settlement_status,coverage_notes)
select 'fedapay',code,code,null,currency,'documented',
 'https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays',false,
 'documented','documented','needs_confirmation',
 case when code='BJ' then 'Pays pris en charge par FedaPay, mais exclu du routage ElooGo au Bénin par règle métier.'
 else 'Éligibilité générale documentée; règlement effectif et activation du compte ElooGo restent à confirmer.' end
from countries c
where not exists(select 1 from public.payment_countries x where x.provider_id='fedapay' and x.merchant_country=c.code and x.payer_country=c.code and x.currency=c.currency);

-- KKiaPay's current public site lists six markets. Its FAQ gives a narrower four-country merchant-registration list;
-- BF and NE are therefore explicitly marked for confirmation rather than enabled.
with countries(code,currency,merchant_status,notes) as (values
 ('BJ','XOF','documented','Pays présent sur le site officiel et dans la FAQ marchand.'),
 ('CI','XOF','documented','Pays présent sur le site officiel et dans la FAQ marchand.'),
 ('TG','XOF','documented','Pays présent sur le site officiel et dans la FAQ marchand.'),
 ('SN','XOF','documented','Pays présent sur le site officiel et dans la FAQ marchand.'),
 ('NE','XOF','needs_confirmation','Présent sur le site officiel actuel; FAQ marchand plus ancienne limitée à quatre pays. Confirmer l’éligibilité du compte marchand.'),
 ('BF','XOF','needs_confirmation','Présent sur le site officiel actuel; FAQ marchand plus ancienne limitée à quatre pays. Confirmer l’éligibilité du compte marchand.')
)
insert into public.payment_countries(provider_id,merchant_country,payer_country,settlement_country,currency,coverage_status,source_url,enabled,
 merchant_eligibility_status,payer_eligibility_status,settlement_status,coverage_notes)
select 'kkiapay',code,code,null,currency,'needs_confirmation',
 'https://kkiapay.me/',false,merchant_status,'documented','needs_confirmation',
 notes || ' Les moyens de paiement exacts par pays, le règlement et l’activation du compte ElooGo ne sont pas confirmés.'
from countries c
where not exists(select 1 from public.payment_countries x where x.provider_id='kkiapay' and x.merchant_country=c.code and x.payer_country=c.code and x.currency=c.currency);

-- QOSPAY publishes Mobile Money collection endpoints for Benin and Togo only.
-- The Benin merchant account itself has been confirmed Live by QOSIC; settlement destination remains unverified.
update public.payment_countries
set merchant_eligibility_status='merchant_confirmed',
    payer_eligibility_status='documented',
    settlement_status='needs_confirmation',
    coverage_notes='Compte marchand ElooGo confirmé Live par QOSIC. Pays de règlement/reversement à confirmer auprès du prestataire.'
where provider_id='qospay' and merchant_country='BJ' and payer_country='BJ' and currency='XOF';

insert into public.payment_countries(provider_id,merchant_country,payer_country,settlement_country,currency,coverage_status,source_url,enabled,
 merchant_eligibility_status,payer_eligibility_status,settlement_status,coverage_notes)
select 'qospay','BJ','TG',null,'XOF','needs_confirmation',
 'https://qosic.gitbook.io/qospay/api-documentation/paiement',false,
 'merchant_confirmed','documented','needs_confirmation',
 'Endpoints de collecte Togocel et Moov Togo documentés; corridor transfrontalier BJ→TG, compte marchand et règlement non confirmés.'
where not exists(select 1 from public.payment_countries where provider_id='qospay' and merchant_country='BJ' and payer_country='TG' and currency='XOF');

-- FedaPay's per-country payment method list from its official API documentation.
with methods(country_code,currency,method_id) as (values
 ('BJ','XOF','mtn_momo'),('BJ','XOF','moov_money'),('BJ','XOF','celtiis_cash'),('BJ','XOF','bmo'),('BJ','XOF','coris_money'),
 ('TG','XOF','mixx_by_yas'),('TG','XOF','moov_money'),('TG','XOF','togo_com'),
 ('GN','GNF','mtn_momo'),
 ('CI','XOF','mtn_momo'),('CI','XOF','moov_money'),('CI','XOF','wave'),('CI','XOF','orange_money'),
 ('NE','XOF','airtel_money'),
 ('SN','XOF','wave'),('SN','XOF','orange_money'),('SN','XOF','free_money'),
 ('ML','XOF','orange_money'),
 ('BF','XOF','moov_money'),('BF','XOF','orange_money')
)
insert into public.provider_payment_methods(provider_id,country_code,method_id,currency,coverage_status,enabled,source_url,checked_at)
select 'fedapay',country_code,method_id,currency,'documented',false,
 'https://docs.fedapay.com/payment-methods/en/payment-methods-en',now()
from methods m
where not exists(select 1 from public.provider_payment_methods x where x.provider_id='fedapay' and x.country_code=m.country_code and x.method_id=m.method_id and x.currency=m.currency);

-- QOSPAY methods: Benin is already confirmed by live operator discovery; Togo is documented but cross-border use is not enabled.
insert into public.provider_payment_methods(provider_id,country_code,method_id,currency,coverage_status,enabled,source_url,checked_at)
select 'qospay','TG',v.method_id,'XOF','documented',false,'https://qosic.gitbook.io/qospay/api-documentation/paiement',now()
from (values ('togocel'),('moov_money')) v(method_id)
where not exists(select 1 from public.provider_payment_methods x where x.provider_id='qospay' and x.country_code='TG' and x.method_id=v.method_id and x.currency='XOF');

-- KKiaPay publishes its six operating markets and a general supported-method list, but not a reliable
-- per-country method matrix in the accessible public documentation. Store candidates as unconfirmed.
with countries(code) as (values ('BJ'),('CI'),('TG'),('SN'),('NE'),('BF')),
     methods(method_id) as (values
       ('mtn_momo'),('moov_money'),('celtiis_cash'),('orange_money'),('free_money'),('tmoney'),('wave'),('visa'),('mastercard')
     )
insert into public.provider_payment_methods(provider_id,country_code,method_id,currency,coverage_status,enabled,source_url,checked_at)
select 'kkiapay',c.code,m.method_id,'XOF','needs_confirmation',false,'https://kkiapay.me/',now()
from countries c cross join methods m
where not exists(select 1 from public.provider_payment_methods x where x.provider_id='kkiapay' and x.country_code=c.code and x.method_id=m.method_id and x.currency='XOF');

-- Track card brands separately. FedaPay states worldwide card coverage is available only after account review;
-- KKiaPay lists cards generally; QOSPAY Checkout documents card flow but account-level activation is required.
insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select p.provider_id,null,'card_geography',m.method_id,null,'needs_confirmation',false,p.source_url,p.notes
from (values
 ('fedapay','visa','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Visa/Mastercard worldwide coverage is subject to application approval and account configuration.'),
 ('fedapay','mastercard','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Visa/Mastercard worldwide coverage is subject to application approval and account configuration.'),
 ('kkiapay','visa','https://kkiapay.me/','Card brands are listed generally; country, merchant account and currency activation must be confirmed.'),
 ('kkiapay','mastercard','https://kkiapay.me/','Card brands are listed generally; country, merchant account and currency activation must be confirmed.'),
 ('qospay','visa','https://qosic.gitbook.io/qospay/checkout/carte','Checkout supports a card/mobile selection flow; ElooGo account-level activation and key must be confirmed.'),
 ('qospay','mastercard','https://qosic.gitbook.io/qospay/checkout/carte','Checkout supports a card/mobile selection flow; ElooGo account-level activation and key must be confirmed.')
) p(provider_id,method_id,source_url,notes)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id=p.provider_id and x.country_code is null and x.capability_type='card_geography' and x.method_id=p.method_id and x.currency is null);

-- Record each dimension independently. Settlement is deliberately not inferred from collection availability.
insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select p.provider_id,p.country_code,p.capability_type,null,p.currency,p.status,false,p.source_url,p.notes
from (values
 ('fedapay','BJ','merchant_registration','XOF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity must be legally registered in a listed country; ElooGo policy excludes FedaPay for Benin transactions.'),
 ('fedapay','BF','merchant_registration','XOF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity eligibility documented; ElooGo merchant account activation remains separate.'),
 ('fedapay','CI','merchant_registration','XOF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity eligibility documented; ElooGo merchant account activation remains separate.'),
 ('fedapay','GN','merchant_registration','GNF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity eligibility documented; currency is GNF.'),
 ('fedapay','ML','merchant_registration','XOF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity eligibility documented; ElooGo merchant account activation remains separate.'),
 ('fedapay','NE','merchant_registration','XOF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity eligibility documented; ElooGo merchant account activation remains separate.'),
 ('fedapay','SN','merchant_registration','XOF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity eligibility documented; ElooGo merchant account activation remains separate.'),
 ('fedapay','TG','merchant_registration','XOF','documented','https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Merchant entity eligibility documented; ElooGo merchant account activation remains separate.')
) p(provider_id,country_code,capability_type,currency,status,source_url,notes)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id=p.provider_id and x.country_code=p.country_code and x.capability_type=p.capability_type and x.method_id is null and x.currency=p.currency);

insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'fedapay',c.code,'payer_collection',null,c.currency,'documented',false,
 'https://docs.fedapay.com/payment-methods/en/payment-methods-en','Collection methods are country-specific; see provider_payment_methods for the exact published operator matrix.'
from (values ('BJ','XOF'),('BF','XOF'),('CI','XOF'),('GN','GNF'),('ML','XOF'),('NE','XOF'),('SN','XOF'),('TG','XOF')) c(code,currency)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='fedapay' and x.country_code=c.code and x.capability_type='payer_collection' and x.method_id is null and x.currency=c.currency);

insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'fedapay',c.code,'settlement',null,c.currency,'needs_confirmation',false,
 'https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays','Settlement country, payout destination and account-specific eligibility must be confirmed with FedaPay.'
from (values ('BJ','XOF'),('BF','XOF'),('CI','XOF'),('GN','GNF'),('ML','XOF'),('NE','XOF'),('SN','XOF'),('TG','XOF')) c(code,currency)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='fedapay' and x.country_code=c.code and x.capability_type='settlement' and x.method_id is null and x.currency=c.currency);

-- KKiaPay public site lists six markets; its older FAQ lists only four merchant-registration countries.
insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'kkiapay',c.code,'payer_collection',null,'XOF','documented',false,'https://kkiapay.me/','Market is listed on the current official website; specific payment methods and merchant account are separately confirmed.'
from (values ('BJ'),('CI'),('TG'),('SN'),('NE'),('BF')) c(code)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='kkiapay' and x.country_code=c.code and x.capability_type='payer_collection' and x.method_id is null and x.currency='XOF');

insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'kkiapay',c.code,'merchant_registration',null,'XOF',c.status,false,c.source_url,c.notes
from (values
 ('BJ','documented','https://kkiapay.me/faq/?lang=en','Listed in current site and FAQ merchant registration list.'),
 ('CI','documented','https://kkiapay.me/faq/?lang=en','Listed in current site and FAQ merchant registration list.'),
 ('TG','documented','https://kkiapay.me/faq/?lang=en','Listed in current site and FAQ merchant registration list.'),
 ('SN','documented','https://kkiapay.me/faq/?lang=en','Listed in current site and FAQ merchant registration list.'),
 ('NE','needs_confirmation','https://kkiapay.me/','Current website lists Niger, but older merchant FAQ lists only four countries.'),
 ('BF','needs_confirmation','https://kkiapay.me/','Current website lists Burkina Faso, but older merchant FAQ lists only four countries.')
) c(code,status,source_url,notes)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='kkiapay' and x.country_code=c.code and x.capability_type='merchant_registration' and x.method_id is null and x.currency='XOF');

insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'kkiapay',c.code,'settlement',null,'XOF','needs_confirmation',false,'https://kkiapay.me/','Actual settlement country and payout destination depend on the merchant account; confirm with KKiaPay.'
from (values ('BJ'),('CI'),('TG'),('SN'),('NE'),('BF')) c(code)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='kkiapay' and x.country_code=c.code and x.capability_type='settlement' and x.method_id is null and x.currency='XOF');

-- QOSPAY documents collections in Benin and Togo; only the Benin merchant account is confirmed Live.
insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'qospay','BJ','merchant_registration',null,'XOF','merchant_confirmed',false,'https://qosic.gitbook.io/qospay/api-documentation/paiement','QOSIC confirmed this ElooGo account Live; settlement details still require confirmation.'
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='qospay' and x.country_code='BJ' and x.capability_type='merchant_registration' and x.method_id is null and x.currency='XOF');

insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'qospay',c.code,'payer_collection',null,'XOF','documented',false,'https://qosic.gitbook.io/qospay/api-documentation/paiement','Mobile Money collection endpoints are documented for this payer market.'
from (values ('BJ'),('TG')) c(code)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='qospay' and x.country_code=c.code and x.capability_type='payer_collection' and x.method_id is null and x.currency='XOF');

insert into public.payment_provider_country_capabilities(provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes)
select 'qospay',c.code,'settlement',null,'XOF','needs_confirmation',false,'https://qosic.gitbook.io/qospay/api-documentation/paiement','Settlement destination, payout account and cross-border settlement are not established by the collection API documentation.'
from (values ('BJ'),('TG')) c(code)
where not exists(select 1 from public.payment_provider_country_capabilities x where x.provider_id='qospay' and x.country_code=c.code and x.capability_type='settlement' and x.method_id is null and x.currency='XOF');

-- Keep all new catalogue and capability records non-public and admin-managed.
alter table public.payment_country_catalog enable row level security;
alter table public.payment_provider_country_capabilities enable row level security;
drop policy if exists payment_country_catalog_admin_all on public.payment_country_catalog;
create policy payment_country_catalog_admin_all on public.payment_country_catalog
  for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
drop policy if exists payment_provider_country_capabilities_admin_all on public.payment_provider_country_capabilities;
create policy payment_provider_country_capabilities_admin_all on public.payment_provider_country_capabilities
  for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
grant select,insert,update,delete on public.payment_country_catalog,public.payment_provider_country_capabilities to authenticated;
