-- Make support avatar uploads reliable for authenticated platform support staff.
-- Keep writes confined to the caller's own UID folder and enforce bucket size/MIME limits.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eloogo-agent-avatars', 'eloogo-agent-avatars', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "ElooGo support agents upload own avatar" on storage.objects;
create policy "ElooGo support agents upload own avatar"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.claim_platform_support()
);

drop policy if exists "ElooGo support agents update own avatar" on storage.objects;
create policy "ElooGo support agents update own avatar"
on storage.objects for update to authenticated
using (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.claim_platform_support()
)
with check (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.claim_platform_support()
);

drop policy if exists "ElooGo support agents delete own avatar" on storage.objects;
create policy "ElooGo support agents delete own avatar"
on storage.objects for delete to authenticated
using (
  bucket_id = 'eloogo-agent-avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.claim_platform_support()
);
