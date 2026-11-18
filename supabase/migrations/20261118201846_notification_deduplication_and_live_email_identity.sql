-- Idempotent notification insertion and ElooGo Live email display-name fallback.
create or replace function public.dedupe_tenant_notification_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_key text;
begin
  v_key := concat_ws('|', coalesce(NEW.tenant_id::text, ''), coalesce(NEW.user_id::text, ''),
    lower(coalesce(NEW.recipient_email, '')), coalesce(NEW.event_key, ''), coalesce(NEW.title, ''),
    coalesce(NEW.body, ''), coalesce(NEW.action_url, ''));
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  if exists (
    select 1 from public.notifications n
    where n.tenant_id is not distinct from NEW.tenant_id
      and n.user_id is not distinct from NEW.user_id
      and lower(coalesce(n.recipient_email, '')) = lower(coalesce(NEW.recipient_email, ''))
      and n.event_key is not distinct from NEW.event_key
      and n.title is not distinct from NEW.title
      and n.body is not distinct from NEW.body
      and n.action_url is not distinct from NEW.action_url
      and n.created_at >= coalesce(NEW.created_at, clock_timestamp()) - interval '2 seconds'
      and n.created_at <= coalesce(NEW.created_at, clock_timestamp())
  ) then return null; end if;
  return NEW;
end;
$$;

create or replace function public.dedupe_platform_notification_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_key text;
begin
  v_key := concat_ws('|', coalesce(NEW.user_id::text, ''), coalesce(NEW.event_key, ''),
    coalesce(NEW.title, ''), coalesce(NEW.body, ''), coalesce(NEW.action_url, ''));
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  if exists (
    select 1 from public.platform_notifications n
    where n.user_id is not distinct from NEW.user_id
      and n.event_key is not distinct from NEW.event_key
      and n.title is not distinct from NEW.title
      and n.body is not distinct from NEW.body
      and n.action_url is not distinct from NEW.action_url
      and n.created_at >= coalesce(NEW.created_at, clock_timestamp()) - interval '2 seconds'
      and n.created_at <= coalesce(NEW.created_at, clock_timestamp())
  ) then return null; end if;
  return NEW;
end;
$$;

drop trigger if exists notifications_dedupe_before_insert on public.notifications;
create trigger notifications_dedupe_before_insert before insert on public.notifications
for each row execute function public.dedupe_tenant_notification_before_insert();

drop trigger if exists platform_notifications_dedupe_before_insert on public.platform_notifications;
create trigger platform_notifications_dedupe_before_insert before insert on public.platform_notifications
for each row execute function public.dedupe_platform_notification_before_insert();

update public.tenant_customer_email_conversations
set customer_name = split_part(lower(trim(customer_email)), '@', 1), updated_at = now()
where nullif(trim(customer_name), '') is null
  and nullif(trim(customer_email), '') is not null
  and position('@' in customer_email) > 1;

-- Trigger-only functions must not be callable through the exposed Data API.
revoke all on function public.dedupe_tenant_notification_before_insert() from public, anon, authenticated;
revoke all on function public.dedupe_platform_notification_before_insert() from public, anon, authenticated;
