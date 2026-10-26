-- Publicly display agent avatars while restricting writes to each authenticated ElooGo support agent.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eloogo-agent-avatars', 'eloogo-agent-avatars', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "ElooGo support avatars are publicly readable" on storage.objects;
create policy "ElooGo support avatars are publicly readable"
on storage.objects for select to public
using (bucket_id = 'eloogo-agent-avatars');

drop policy if exists "ElooGo support agents upload own avatar" on storage.objects;
create policy "ElooGo support agents upload own avatar"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role::text in ('admin','support'))
);

drop policy if exists "ElooGo support agents update own avatar" on storage.objects;
create policy "ElooGo support agents update own avatar"
on storage.objects for update to authenticated
using (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role::text in ('admin','support'))
)
with check (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role::text in ('admin','support'))
);

drop policy if exists "ElooGo support agents delete own avatar" on storage.objects;
create policy "ElooGo support agents delete own avatar"
on storage.objects for delete to authenticated
using (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role::text in ('admin','support'))
);

-- Rich-text messages are stored as a bounded, sanitized HTML payload with a renderer marker.
alter table public.eloogo_support_messages
  drop constraint if exists eloogo_support_messages_body_check;
alter table public.eloogo_support_messages
  add constraint eloogo_support_messages_body_check
  check (char_length(trim(body)) between 1 and 20000);
