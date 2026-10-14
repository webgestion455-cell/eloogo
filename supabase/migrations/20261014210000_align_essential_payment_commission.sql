-- Essentiel does not include online payments, so it cannot collect an ElooGo processing commission.
-- Keep plan marketing, feature matrix and server-side checkout calculations consistent.
update public.plans
set features = jsonb_set(coalesce(features, '{}'::jsonb), '{commission}', '0'::jsonb, true)
where code = 'essentiel'
  and coalesce((features->>'commission')::numeric, 0) <> 0;
