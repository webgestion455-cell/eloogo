-- Permit independent Instagram Professional Login OAuth in addition to Facebook Login and TikTok.
alter table public.tenant_social_oauth_states
  drop constraint if exists tenant_social_oauth_states_provider_check;
alter table public.tenant_social_oauth_states
  add constraint tenant_social_oauth_states_provider_check
  check (provider = any (array['facebook'::text, 'instagram'::text, 'tiktok'::text]));
