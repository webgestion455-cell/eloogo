-- Allow connecting the authenticated Facebook personal profile as an identity-only destination.
-- Personal profiles are not eligible for API publishing; server-side guards keep them read-only.
alter table public.tenant_social_oauth_candidates
  drop constraint if exists tenant_social_oauth_candidates_account_type_check;
alter table public.tenant_social_oauth_candidates
  add constraint tenant_social_oauth_candidates_account_type_check
  check (account_type = any (array['facebook_page'::text, 'facebook_profile'::text, 'instagram_business'::text]));

alter table public.tenant_social_accounts
  drop constraint if exists tenant_social_accounts_account_type_check;
alter table public.tenant_social_accounts
  add constraint tenant_social_accounts_account_type_check
  check (account_type = any (array['facebook_page'::text, 'facebook_profile'::text, 'instagram_business'::text, 'tiktok_profile'::text]));
