alter table public.eloogo_public_support_conversations
  add column if not exists visitor_token_ciphertext text;
comment on column public.eloogo_public_support_conversations.visitor_token_ciphertext is
  'AES-GCM encrypted public chat access token for trusted ElooGo email follow-ups; never expose in queries.';
