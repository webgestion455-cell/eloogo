-- Private PDF CV uploads for ElooGo recruitment applications.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('platform-applications', 'platform-applications', false, 10485760, array['application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf'];

create or replace function platform_private.can_upload_platform_cv(p_opportunity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, platform_private
as $function$
  select exists (
    select 1 from platform_private.opportunities o
    where o.id = p_opportunity_id
      and o.kind = 'career'
      and o.cv_url is null
      and (o.submitted_by is null or o.submitted_by = auth.uid())
      and o.created_at > now() - interval '20 minutes'
  );
$function$;
revoke all on function platform_private.can_upload_platform_cv(uuid) from public;
grant usage on schema platform_private to anon, authenticated;
grant execute on function platform_private.can_upload_platform_cv(uuid) to anon, authenticated;

create or replace function platform_private.is_platform_admin_for_cv()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role::text = 'admin'
  );
$function$;
revoke all on function platform_private.is_platform_admin_for_cv() from public, anon;
grant execute on function platform_private.is_platform_admin_for_cv() to authenticated;

-- Keep helper functions opt-in even though this schema is usable by Storage RLS.
revoke all on all functions in schema platform_private from public, anon, authenticated;
grant execute on function platform_private.can_upload_platform_cv(uuid) to anon, authenticated;
grant execute on function platform_private.is_platform_admin_for_cv() to authenticated;
alter default privileges in schema platform_private revoke execute on functions from public;

drop policy if exists platform_applications_cv_upload on storage.objects;
create policy platform_applications_cv_upload on storage.objects
for insert to anon, authenticated
with check (
  bucket_id = 'platform-applications'
  and name ~* '^[0-9a-f-]{36}/cv\.pdf$'
  and platform_private.can_upload_platform_cv(split_part(name, '/', 1)::uuid)
  and metadata ->> 'mimetype' = 'application/pdf'
  and coalesce((metadata ->> 'size')::bigint, 0) between 1 and 10485760
);

drop policy if exists platform_applications_cv_admin_read on storage.objects;
create policy platform_applications_cv_admin_read on storage.objects
for select to authenticated
using (bucket_id = 'platform-applications' and platform_private.is_platform_admin_for_cv());

create or replace function public.attach_platform_cv(p_opportunity_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth, platform_private, storage
as $function$
declare
  v_path text := p_opportunity_id::text || '/cv.pdf';
begin
  if exists (
    select 1 from platform_private.opportunities
    where id = p_opportunity_id and kind = 'career' and cv_url = 'storage:' || v_path
  ) then
    return true;
  end if;
  if not platform_private.can_upload_platform_cv(p_opportunity_id) then
    raise exception 'cv_upload_not_allowed' using errcode = '42501';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'platform-applications' and name = v_path
  ) then
    raise exception 'cv_file_missing' using errcode = 'P0002';
  end if;
  update platform_private.opportunities
    set cv_url = 'storage:' || v_path, updated_at = now()
    where id = p_opportunity_id and kind = 'career' and cv_url is null;
  return found;
end;
$function$;
revoke all on function public.attach_platform_cv(uuid) from public;
grant execute on function public.attach_platform_cv(uuid) to anon, authenticated;
