-- Secure image attachments for the ElooGo human-support conversation.
-- Private storage; only the business owner for the conversation and platform support can read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eloogo-support-attachments', 'eloogo-support-attachments', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

alter table public.eloogo_support_messages
  add column if not exists attachment_path text,
  add column if not exists attachment_name text,
  add column if not exists attachment_mime_type text,
  add column if not exists attachment_size bigint;

alter table public.eloogo_support_messages drop constraint if exists eloogo_support_messages_attachment_metadata_check;
alter table public.eloogo_support_messages add constraint eloogo_support_messages_attachment_metadata_check
check (
  (attachment_path is null and attachment_name is null and attachment_mime_type is null and attachment_size is null)
  or (
    attachment_path ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and attachment_name is not null and char_length(attachment_name) between 1 and 180
    and attachment_mime_type in ('image/jpeg','image/png','image/webp')
    and attachment_size between 1 and 5242880
  )
);

create or replace function public.validate_eloogo_support_attachment_path()
returns trigger language plpgsql set search_path = pg_catalog, public
as $function$
begin
  if new.attachment_path is not null and (
    split_part(new.attachment_path, '/', 1) <> new.tenant_id::text
    or split_part(new.attachment_path, '/', 2) <> new.conversation_id::text
  ) then
    raise exception 'Support attachment must belong to this conversation' using errcode = '23514';
  end if;
  return new;
end;
$function$;

drop trigger if exists validate_eloogo_support_attachment_path on public.eloogo_support_messages;
create trigger validate_eloogo_support_attachment_path before insert or update of attachment_path, tenant_id, conversation_id
on public.eloogo_support_messages for each row execute function public.validate_eloogo_support_attachment_path();

drop policy if exists "ElooGo support attachments participant read" on storage.objects;
create policy "ElooGo support attachments participant read" on storage.objects for select to authenticated
using (
  bucket_id = 'eloogo-support-attachments'
  and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = (storage.foldername(name))[2]::uuid
      and c.tenant_id = (storage.foldername(name))[1]::uuid
      and (public.claim_platform_support() or exists (
        select 1 from public.tenant_members m where m.tenant_id = c.tenant_id and m.user_id = auth.uid() and m.role = 'owner'
      ))
  )
);

drop policy if exists "ElooGo support attachments participant upload" on storage.objects;
create policy "ElooGo support attachments participant upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'eloogo-support-attachments'
  and (storage.foldername(name))[3] = auth.uid()::text
  and (metadata ->> 'mimetype') in ('image/jpeg','image/png','image/webp')
  and coalesce((metadata ->> 'size')::bigint, 0) between 1 and 5242880
  and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = (storage.foldername(name))[2]::uuid
      and c.tenant_id = (storage.foldername(name))[1]::uuid
      and c.status in ('open','in_progress','waiting')
      and (public.claim_platform_support() or exists (
        select 1 from public.tenant_members m where m.tenant_id = c.tenant_id and m.user_id = auth.uid() and m.role = 'owner'
      ))
  )
);

drop policy if exists "ElooGo support attachment cleanup before message insert" on storage.objects;
create policy "ElooGo support attachment cleanup before message insert" on storage.objects for delete to authenticated
using (
  bucket_id = 'eloogo-support-attachments'
  and (storage.foldername(name))[3] = auth.uid()::text
  and not exists (select 1 from public.eloogo_support_messages msg where msg.attachment_path = name)
  and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = (storage.foldername(name))[2]::uuid
      and c.tenant_id = (storage.foldername(name))[1]::uuid
      and (public.claim_platform_support() or exists (
        select 1 from public.tenant_members m where m.tenant_id = c.tenant_id and m.user_id = auth.uid() and m.role = 'owner'
      ))
  )
);
