-- Fix support image uploads: Storage's metadata JSON is not guaranteed to include
-- a populated "size" key at INSERT-policy evaluation time. The private bucket
-- already enforces MIME types and the 5 MiB limit, so enforce identity and
-- conversation membership here rather than rejecting valid uploads on metadata.
drop policy if exists "ElooGo support attachments participant upload" on storage.objects;

create policy "ElooGo support attachments participant upload"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'eloogo-support-attachments'
  and (storage.foldername(name))[3] = auth.uid()::text
  and exists (
    select 1
    from public.eloogo_support_conversations c
    where c.id = (storage.foldername(name))[2]::uuid
      and c.tenant_id = (storage.foldername(name))[1]::uuid
      and c.status in ('open', 'in_progress', 'waiting')
      and (
        public.claim_platform_support()
        or exists (
          select 1
          from public.tenant_members m
          where m.tenant_id = c.tenant_id
            and m.user_id = auth.uid()
            and m.role = 'owner'
        )
      )
  )
);
