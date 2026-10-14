-- Platform-wide notifications for ElooGo administrators.
create table if not exists public.platform_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  title text not null check (char_length(title) between 1 and 140),
  body text not null check (char_length(body) between 1 and 400),
  action_url text not null default '/admin' check (action_url = '/admin'),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  email_sent_at timestamptz,
  push_sent_at timestamptz,
  dispatch_error text,
  email_attempts integer not null default 0,
  push_attempts integer not null default 0,
  last_dispatch_at timestamptz
);
create index if not exists platform_notifications_user_created_idx
  on public.platform_notifications(user_id, created_at desc);
create index if not exists platform_notifications_unread_idx
  on public.platform_notifications(user_id, created_at desc) where read_at is null;
alter table public.platform_notifications enable row level security;
drop policy if exists platform_notifications_read_self on public.platform_notifications;
create policy platform_notifications_read_self on public.platform_notifications for select to authenticated
using (
  user_id = (select auth.uid())
  and exists(select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role::text = 'admin')
);
drop policy if exists platform_notifications_update_self on public.platform_notifications;
create policy platform_notifications_update_self on public.platform_notifications for update to authenticated
using (
  user_id = (select auth.uid())
  and exists(select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role::text = 'admin')
)
with check (
  user_id = (select auth.uid())
  and exists(select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role::text = 'admin')
);
revoke update on public.platform_notifications from authenticated;
grant select on public.platform_notifications to authenticated;
grant update (read_at) on public.platform_notifications to authenticated;
grant all on public.platform_notifications to service_role;

create table if not exists public.platform_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_enabled boolean not null default true,
  push_enabled boolean not null default true,
  in_app_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.platform_notification_preferences enable row level security;
drop policy if exists platform_notification_preferences_self on public.platform_notification_preferences;
create policy platform_notification_preferences_self on public.platform_notification_preferences for all to authenticated
using (user_id = (select auth.uid()) and exists(select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role::text = 'admin'))
with check (user_id = (select auth.uid()) and exists(select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role::text = 'admin'));
grant select, insert, update, delete on public.platform_notification_preferences to authenticated;
grant all on public.platform_notification_preferences to service_role;

create table if not exists public.platform_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (endpoint like 'https://%'),
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint platform_push_subscription_unique unique(user_id, endpoint)
);
create index if not exists platform_push_subscriptions_user_idx on public.platform_push_subscriptions(user_id);
alter table public.platform_push_subscriptions enable row level security;
drop policy if exists platform_push_subscriptions_self on public.platform_push_subscriptions;
create policy platform_push_subscriptions_self on public.platform_push_subscriptions for all to authenticated
using (user_id = (select auth.uid()) and exists(select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role::text = 'admin'))
with check (user_id = (select auth.uid()) and exists(select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role::text = 'admin'));
grant select, insert, update, delete on public.platform_push_subscriptions to authenticated;
grant all on public.platform_push_subscriptions to service_role;

create or replace function public.notify_platform_admins(p_event_key text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public
as $$
declare a record;
begin
  for a in
    select ur.user_id
      from public.user_roles ur
      left join public.platform_notification_preferences pref on pref.user_id = ur.user_id
     where ur.role::text = 'admin'
       and coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id, event_key, title, body, action_url)
    values(a.user_id, left(p_event_key,120), left(p_title,140), left(p_body,400), '/admin');
  end loop;
end;
$$;
revoke all on function public.notify_platform_admins(text,text,text) from public, anon, authenticated;
grant execute on function public.notify_platform_admins(text,text,text) to service_role;

create or replace function public.notify_platform_tenant_activity()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    perform public.notify_platform_admins(
      'platform.tenant.created',
      'Nouvelle entreprise inscrite',
      left(coalesce(NEW.name,'Entreprise') || ' · ' || coalesce(NEW.sector,'secteur non précisé') || ' · ' || NEW.slug, 400)
    );
  elsif NEW.status is distinct from OLD.status then
    perform public.notify_platform_admins(
      'platform.tenant.status',
      case when NEW.status = 'suspended' then 'Entreprise suspendue' else 'Statut d’entreprise modifié' end,
      left(coalesce(NEW.name,'Entreprise') || ' · nouveau statut : ' || coalesce(NEW.status,'inconnu'), 400)
    );
  end if;
  return NEW;
end;
$$;
drop trigger if exists platform_tenant_activity_notification on public.tenants;
create trigger platform_tenant_activity_notification
  after insert or update of status on public.tenants
  for each row execute function public.notify_platform_tenant_activity();

create or replace function public.notify_platform_subscription_activity()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_name text;
begin
  if NEW.status in ('past_due','unpaid','cancelled','incomplete_expired')
     and (TG_OP = 'INSERT' or NEW.status is distinct from OLD.status) then
    select name into v_name from public.tenants where id = NEW.tenant_id;
    perform public.notify_platform_admins(
      'platform.subscription.' || NEW.status,
      case when NEW.status in ('past_due','unpaid') then 'Abonnement à vérifier' else 'Abonnement terminé' end,
      left(coalesce(v_name,'Entreprise') || ' · statut abonnement : ' || NEW.status || ' · plan ' || coalesce(NEW.plan_code,'inconnu'), 400)
    );
  end if;
  return NEW;
end;
$$;
drop trigger if exists platform_subscription_activity_notification on public.subscriptions;
create trigger platform_subscription_activity_notification
  after insert or update of status on public.subscriptions
  for each row execute function public.notify_platform_subscription_activity();

create or replace function public.dispatch_platform_notification_after_insert()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type','application/json','x-eloogo-dispatch-token',v_token),
    body := jsonb_build_object('notification_id',NEW.id,'platform',true)
  );
  return NEW;
exception when others then
  raise warning 'ElooGo platform notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_platform_notification_after_insert on public.platform_notifications;
create trigger dispatch_platform_notification_after_insert
  after insert on public.platform_notifications
  for each row execute function public.dispatch_platform_notification_after_insert();

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='platform_notifications') then
    alter publication supabase_realtime add table public.platform_notifications;
  end if;
end $$;


create or replace function public.notify_platform_contact_message()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  perform public.notify_platform_admins(
    'platform.contact.new',
    'Nouveau message de contact',
    left(coalesce(nullif(NEW.topic,''),'Message reçu depuis le site ElooGo'), 400)
  );
  return NEW;
end;
$$;
drop trigger if exists platform_contact_message_notification on public.contact_messages;
create trigger platform_contact_message_notification
  after insert on public.contact_messages
  for each row execute function public.notify_platform_contact_message();
