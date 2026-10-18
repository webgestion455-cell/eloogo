-- Security audit remediation: isolate tenant membership, protect platform-owned tenant fields,
-- and rate-limit public review submissions.
begin;

create or replace function public.prevent_tenant_member_identity_change()
returns trigger
language plpgsql
set search_path = pg_catalog, public, auth
as $$
begin
  if auth.uid() is not null
     and (new.tenant_id is distinct from old.tenant_id
       or new.user_id is distinct from old.user_id
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at) then
    raise exception 'tenant_member_identity_immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists tenant_member_identity_immutable on public.tenant_members;
create trigger tenant_member_identity_immutable
before update on public.tenant_members
for each row execute function public.prevent_tenant_member_identity_change();

drop policy if exists "team manage update" on public.tenant_members;
create policy "team manage update"
on public.tenant_members
for update
to authenticated
using (
  public.has_tenant_permission(tenant_id, 'team.manage')
  and role <> 'owner'
)
with check (
  public.has_tenant_permission(tenant_id, 'team.manage')
  and role <> 'owner'
);

revoke update on public.tenant_members from public, anon, authenticated;
revoke update on public.tenants from public, anon, authenticated;
grant update (role, display_name) on public.tenant_members to authenticated;
grant update (name, email, phone, address, city, country, currency, locale, timezone, date_format, settings)
  on public.tenants to authenticated;

create index if not exists tenant_members_user_id_tenant_id_idx
  on public.tenant_members (user_id, tenant_id);
create index if not exists reviews_tenant_created_at_idx
  on public.reviews (tenant_id, created_at desc)
  where approved = true;

create table if not exists public.review_submission_rate_limits (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  fingerprint text not null,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (tenant_id, fingerprint)
);
alter table public.review_submission_rate_limits enable row level security;
revoke all on public.review_submission_rate_limits from public, anon, authenticated;

create or replace function public.submit_review(
  p_slug text,
  p_author text,
  p_rating integer,
  p_comment text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  tid uuid;
  v_requests integer;
  v_author_key text;
begin
  select t.id into tid
    from public.tenants t
   where t.slug = lower(trim(coalesce(p_slug, '')))
     and t.status = 'active';

  if tid is null
     or length(trim(coalesce(p_author, ''))) not between 2 and 80
     or p_rating is null or p_rating not between 1 and 5
     or length(coalesce(p_comment, '')) > 1000 then
    raise exception 'invalid' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(tid::text || ':review-submission', 0)
  );

  delete from public.review_submission_rate_limits
   where tenant_id = tid
     and window_started_at < now() - interval '48 hours';

  insert into public.review_submission_rate_limits as rl
    (tenant_id, fingerprint, window_started_at, request_count)
  values (tid, '__tenant_hour__', now(), 1)
  on conflict (tenant_id, fingerprint) do update
    set window_started_at = case
          when rl.window_started_at < now() - interval '1 hour' then now()
          else rl.window_started_at
        end,
        request_count = case
          when rl.window_started_at < now() - interval '1 hour' then 1
          else rl.request_count + 1
        end
  returning request_count into v_requests;

  if v_requests > 200 then
    return;
  end if;

  v_author_key := 'author:' || md5(lower(trim(p_author)));
  insert into public.review_submission_rate_limits as rl
    (tenant_id, fingerprint, window_started_at, request_count)
  values (tid, v_author_key, now(), 1)
  on conflict (tenant_id, fingerprint) do update
    set window_started_at = case
          when rl.window_started_at < now() - interval '24 hours' then now()
          else rl.window_started_at
        end,
        request_count = case
          when rl.window_started_at < now() - interval '24 hours' then 1
          else rl.request_count + 1
        end
  returning request_count into v_requests;

  if v_requests > 3 then
    return;
  end if;

  insert into public.reviews (tenant_id, author, rating, comment)
  values (tid, trim(p_author), p_rating, nullif(trim(coalesce(p_comment, '')), ''));
end;
$$;

revoke all on function public.submit_review(text, text, integer, text) from public;
grant execute on function public.submit_review(text, text, integer, text) to anon, authenticated;

commit;
