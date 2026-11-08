-- Do not infer QOSPAY settlement geography from the merchant account's country.
update public.payment_countries
set settlement_country = null,
    settlement_status = 'needs_confirmation',
    coverage_notes = 'Compte marchand ElooGo confirmé Live par QOSIC. Pays de règlement et compte de reversement non confirmés dans le tableau de bord / contrat.'
where provider_id='qospay'
  and merchant_country='BJ'
  and payer_country='BJ'
  and currency='XOF';
