-- Dedicated ElooGo Support resources, business-hours SLA, escalation and CSAT.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.eloogo_support_canned_replies (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(btrim(title)) between 2 and 120),
 body_html text not null check(char_length(body_html) between 1 and 18000),
 active boolean not null default true, sort_order integer not null default 100,
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists eloogo_support_canned_replies_active_idx on public.eloogo_support_canned_replies(active,sort_order,title);
alter table public.eloogo_support_canned_replies enable row level security;
revoke all on public.eloogo_support_canned_replies from public,anon,authenticated;
grant select,insert,update,delete on public.eloogo_support_canned_replies to authenticated;
drop policy if exists "support agents read active canned replies" on public.eloogo_support_canned_replies;
create policy "support agents read active canned replies" on public.eloogo_support_canned_replies for select to authenticated using(active and public.claim_platform_support());
drop policy if exists "support admins manage canned replies" on public.eloogo_support_canned_replies;
create policy "support admins manage canned replies" on public.eloogo_support_canned_replies for all to authenticated using(public.claim_platform_admin()) with check(public.claim_platform_admin());

create table if not exists public.eloogo_support_knowledge_articles (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(btrim(title)) between 3 and 180),
 slug text not null unique check(slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
 category text not null default 'Général' check(char_length(category) between 2 and 80),
 summary text not null default '' check(char_length(summary)<=500),
 content text not null check(char_length(content) between 1 and 30000),
 status text not null default 'draft' check(status in ('draft','published','archived')),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists eloogo_support_knowledge_status_idx on public.eloogo_support_knowledge_articles(status,category,updated_at desc);
alter table public.eloogo_support_knowledge_articles enable row level security;
revoke all on public.eloogo_support_knowledge_articles from public,anon,authenticated;
grant select,insert,update,delete on public.eloogo_support_knowledge_articles to authenticated;
drop policy if exists "support team reads published knowledge" on public.eloogo_support_knowledge_articles;
create policy "support team reads published knowledge" on public.eloogo_support_knowledge_articles for select to authenticated using(status='published' and public.claim_platform_support());
drop policy if exists "support admins manage knowledge" on public.eloogo_support_knowledge_articles;
create policy "support admins manage knowledge" on public.eloogo_support_knowledge_articles for all to authenticated using(public.claim_platform_admin()) with check(public.claim_platform_admin());

create table if not exists public.eloogo_support_sla_policy (
 id boolean primary key default true check(id),
 timezone text not null default 'Africa/Porto-Novo',
 workdays smallint[] not null default array[1,2,3,4,5]::smallint[],
 workday_start time not null default '08:00', workday_end time not null default '17:00',
 holidays date[] not null default '{}'::date[],
 updated_by uuid references auth.users(id) on delete set null, updated_at timestamptz not null default now(),
 constraint eloogo_support_sla_policy_workdays_check check(cardinality(workdays) between 1 and 7 and workdays <@ array[1,2,3,4,5,6,7]::smallint[]),
 constraint eloogo_support_sla_policy_hours_check check(workday_end>workday_start)
);
insert into public.eloogo_support_sla_policy(id) values(true) on conflict(id) do nothing;
alter table public.eloogo_support_sla_policy enable row level security;
revoke all on public.eloogo_support_sla_policy from public,anon,authenticated;
grant select,update on public.eloogo_support_sla_policy to authenticated;
drop policy if exists "support team reads SLA policy" on public.eloogo_support_sla_policy;
create policy "support team reads SLA policy" on public.eloogo_support_sla_policy for select to authenticated using(public.claim_platform_support());
drop policy if exists "support admins update SLA policy" on public.eloogo_support_sla_policy;
create policy "support admins update SLA policy" on public.eloogo_support_sla_policy for update to authenticated using(public.claim_platform_admin()) with check(public.claim_platform_admin());

create or replace function public.support_add_business_minutes(p_start timestamptz,p_minutes integer)
returns timestamptz language plpgsql stable security definer set search_path=pg_catalog,public
as $$
declare p public.eloogo_support_sla_policy%rowtype; local_start timestamp; d date; day_start timestamp; day_end timestamp; cursor_at timestamp; available integer; remaining integer:=greatest(coalesce(p_minutes,0),0); guard integer:=0;
begin
 select * into p from public.eloogo_support_sla_policy where id=true;
 if not found then p.timezone:='Africa/Porto-Novo';p.workdays:=array[1,2,3,4,5]::smallint[];p.workday_start:='08:00';p.workday_end:='17:00';p.holidays:='{}'::date[];end if;
 local_start:=coalesce(p_start,now()) at time zone p.timezone;
 if remaining=0 then return local_start at time zone p.timezone;end if;
 d:=local_start::date;
 while guard<370 loop
  guard:=guard+1;
  if extract(isodow from d)::smallint=any(p.workdays) and not(d=any(coalesce(p.holidays,'{}'::date[]))) then
   day_start:=d+p.workday_start;day_end:=d+p.workday_end;cursor_at:=greatest(local_start,day_start);
   if cursor_at<day_end then
    available:=floor(extract(epoch from(day_end-cursor_at))/60)::integer;
    if remaining<=available then return(cursor_at+make_interval(mins=>remaining)) at time zone p.timezone;end if;
    remaining:=remaining-available;
   end if;
  end if;
  d:=d+1;local_start:=d::timestamp;
 end loop;
 raise exception 'support_sla_calendar_horizon_exceeded';
end;$$;
revoke all on function public.support_add_business_minutes(timestamptz,integer) from public,anon,authenticated;

create or replace function public.set_eloogo_support_sla()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$
declare first_minutes integer;resolution_minutes integer;anchor_at timestamptz;
begin
 case lower(coalesce(new.priority,'normal')) when 'urgent' then first_minutes:=60;resolution_minutes:=240 when 'high' then first_minutes:=120;resolution_minutes:=480 when 'low' then first_minutes:=480;resolution_minutes:=4320 else first_minutes:=240;resolution_minutes:=1440 end case;
 anchor_at:=case when tg_op='INSERT' then coalesce(new.created_at,now()) else now() end;
 if tg_op='INSERT' or old.priority is distinct from new.priority then
  if new.first_response_at is null then new.first_response_due_at:=public.support_add_business_minutes(anchor_at,first_minutes);end if;
  if new.status<>'resolved' then new.resolution_due_at:=public.support_add_business_minutes(anchor_at,resolution_minutes);end if;
 end if;
 return new;
end;$$;
revoke all on function public.set_eloogo_support_sla() from public,anon,authenticated;
drop trigger if exists eloogo_support_sla_deadlines on public.eloogo_support_conversations;
create trigger eloogo_support_sla_deadlines before insert or update of priority on public.eloogo_support_conversations for each row execute function public.set_eloogo_support_sla();

create or replace function public.capture_eloogo_support_first_response()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$ begin
 if new.sender_type='eloogo' then update public.eloogo_support_conversations set first_response_at=coalesce(first_response_at,new.created_at,now()) where id=new.conversation_id and first_response_at is null;end if;
 return new;
end;$$;
revoke all on function public.capture_eloogo_support_first_response() from public,anon,authenticated;
drop trigger if exists eloogo_support_first_response_capture on public.eloogo_support_messages;
create trigger eloogo_support_first_response_capture after insert on public.eloogo_support_messages for each row execute function public.capture_eloogo_support_first_response();

create table if not exists public.eloogo_support_sla_escalations (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.eloogo_support_conversations(id) on delete cascade,
 metric text not null check(metric in ('first_response','resolution')), level smallint not null check(level in (1,2)),
 due_at timestamptz not null, escalated_at timestamptz not null default now(),
 unique(conversation_id,metric,level)
);
alter table public.eloogo_support_sla_escalations enable row level security;
revoke all on public.eloogo_support_sla_escalations from public,anon,authenticated;
grant select on public.eloogo_support_sla_escalations to authenticated;
drop policy if exists "support team reads SLA escalations" on public.eloogo_support_sla_escalations;
create policy "support team reads SLA escalations" on public.eloogo_support_sla_escalations for select to authenticated using(public.claim_platform_support());

create or replace function public.dispatch_eloogo_support_sla_escalations()
returns integer language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
declare c record; metric_name text; due timestamptz; lvl smallint; inserted_id uuid; count_sent integer:=0; title_text text; body_text text; recipient record;
begin
 for c in select id,subject,assigned_to,status,first_response_at,first_response_due_at,resolution_due_at from public.eloogo_support_conversations where status<>'resolved' and ((first_response_at is null and first_response_due_at<now()) or resolution_due_at<now()) order by coalesce(first_response_due_at,resolution_due_at) limit 500 loop
  for metric_name,due in
   select 'first_response',c.first_response_due_at where c.first_response_at is null and c.first_response_due_at<now()
   union all select 'resolution',c.resolution_due_at where c.resolution_due_at<now()
  loop
   for lvl in 1..2 loop
    if (lvl=1 and now()<due) or (lvl=2 and now()<due+case when metric_name='first_response' then interval '120 minutes' else interval '240 minutes' end) then continue;end if;
    inserted_id:=null;
    insert into public.eloogo_support_sla_escalations(conversation_id,metric,level,due_at) values(c.id,metric_name,lvl,due) on conflict(conversation_id,metric,level) do nothing returning id into inserted_id;
    if inserted_id is null then continue;end if;
    count_sent:=count_sent+1;
    title_text:=case when metric_name='first_response' then 'SLA : première réponse en retard' else 'SLA : résolution en retard' end;
    body_text:=left(coalesce(c.subject,'Demande de support')||case when lvl=1 then ' · Alerte équipe' else ' · Escalade administrateur' end,400);
    for recipient in
     select distinct users.user_id from (
      select c.assigned_to as user_id where lvl=1 and c.assigned_to is not null
      union select ps.user_id from public.platform_staff ps where ps.active and ('support.manage'=any(ps.permissions) or 'support'=any(ps.departments) or 'product'=any(ps.departments)) and (lvl=1 or 'support.manage'=any(ps.permissions))
      union select ur.user_id from public.user_roles ur where ur.role='admin'::public.app_role
     ) users where users.user_id is not null
    loop insert into public.platform_notifications(user_id,event_key,title,body,action_url) values(recipient.user_id,'support.sla.'||metric_name||'.level'||lvl,title_text,body_text,'/support');end loop;
   end loop;
  end loop;
 end loop;
 return count_sent;
end;$$;
revoke all on function public.dispatch_eloogo_support_sla_escalations() from public,anon,authenticated;
do $$ begin if exists(select 1 from pg_extension where extname='pg_cron') then perform cron.unschedule(jobid) from cron.job where jobname='eloogo-support-sla-escalations';perform cron.schedule('eloogo-support-sla-escalations','*/5 * * * *','select public.dispatch_eloogo_support_sla_escalations();');end if;end $$;

create table if not exists public.eloogo_support_satisfaction_surveys (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid references public.eloogo_support_conversations(id) on delete cascade,
 public_conversation_id uuid references public.eloogo_public_support_conversations(id) on delete cascade,
 token_hash text not null unique, recipient_email text not null, recipient_name text not null default 'Client',
 subject text not null default 'Votre expérience avec ElooGo', rating smallint check(rating between 1 and 5),
 comment text check(comment is null or char_length(comment)<=2000),
 requested_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '30 days',submitted_at timestamptz,
 constraint eloogo_support_survey_one_source check((conversation_id is not null and public_conversation_id is null) or (conversation_id is null and public_conversation_id is not null))
);
create unique index if not exists eloogo_support_survey_business_unique on public.eloogo_support_satisfaction_surveys(conversation_id) where conversation_id is not null;
create unique index if not exists eloogo_support_survey_public_unique on public.eloogo_support_satisfaction_surveys(public_conversation_id) where public_conversation_id is not null;
alter table public.eloogo_support_satisfaction_surveys enable row level security;
revoke all on public.eloogo_support_satisfaction_surveys from public,anon,authenticated;
grant select on public.eloogo_support_satisfaction_surveys to authenticated;
drop policy if exists "support team reads satisfaction results" on public.eloogo_support_satisfaction_surveys;
create policy "support team reads satisfaction results" on public.eloogo_support_satisfaction_surveys for select to authenticated using(public.claim_platform_support());

create or replace function public.create_eloogo_support_satisfaction_invite(p_conversation_id uuid default null,p_public_conversation_id uuid default null)
returns text language plpgsql security definer set search_path=pg_catalog,public,auth,extensions
as $$
declare token_value text:=encode(extensions.gen_random_bytes(32),'hex');email_value text;name_value text;subject_value text;
begin
 if not public.claim_platform_support() then raise exception 'forbidden' using errcode='42501';end if;
 if (p_conversation_id is null)=(p_public_conversation_id is null) then raise exception 'exactly_one_conversation_required' using errcode='22023';end if;
 if p_conversation_id is not null then
  select t.email,t.name,c.subject into email_value,name_value,subject_value from public.eloogo_support_conversations c join public.tenants t on t.id=c.tenant_id where c.id=p_conversation_id and c.status='resolved';
  if not found then raise exception 'resolved_conversation_not_found' using errcode='P0002';end if;
  if coalesce(email_value,'')='' then select u.email into email_value from public.tenants t join auth.users u on u.id=t.created_by where t.id=(select tenant_id from public.eloogo_support_conversations where id=p_conversation_id);end if;
 else
  select visitor_email,visitor_name,subject into email_value,name_value,subject_value from public.eloogo_public_support_conversations where id=p_public_conversation_id and status='resolved';
  if not found then raise exception 'resolved_conversation_not_found' using errcode='P0002';end if;
 end if;
 if coalesce(email_value,'') !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'valid_recipient_email_required' using errcode='22023';end if;
 insert into public.eloogo_support_satisfaction_surveys(conversation_id,public_conversation_id,token_hash,recipient_email,recipient_name,subject)
 values(p_conversation_id,p_public_conversation_id,encode(extensions.digest(convert_to(token_value,'UTF8'),'sha256'),'hex'),lower(email_value),coalesce(name_value,'Client'),coalesce(subject_value,'Votre expérience avec ElooGo')) on conflict do nothing;
 if exists(select 1 from public.eloogo_support_satisfaction_surveys s where (p_conversation_id is not null and s.conversation_id=p_conversation_id) or (p_public_conversation_id is not null and s.public_conversation_id=p_public_conversation_id) and s.token_hash<>encode(extensions.digest(convert_to(token_value,'UTF8'),'sha256'),'hex')) then token_value:=null;end if;
 return token_value;
end;$$;
revoke all on function public.create_eloogo_support_satisfaction_invite(uuid,uuid) from public,anon;
grant execute on function public.create_eloogo_support_satisfaction_invite(uuid,uuid) to authenticated;

create or replace function public.submit_eloogo_support_satisfaction(p_token text,p_rating integer,p_comment text default null)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,extensions
as $$
begin
 if p_token is null or length(p_token)<32 or length(p_token)>128 or p_rating not between 1 and 5 or length(coalesce(p_comment,''))>2000 then return false;end if;
 update public.eloogo_support_satisfaction_surveys set rating=p_rating,comment=nullif(btrim(p_comment),''),submitted_at=now()
 where token_hash=encode(extensions.digest(convert_to(p_token,'UTF8'),'sha256'),'hex') and submitted_at is null and expires_at>now();
 return found;
end;$$;
revoke all on function public.submit_eloogo_support_satisfaction(text,integer,text) from public;
grant execute on function public.submit_eloogo_support_satisfaction(text,integer,text) to anon,authenticated;

-- Platform notification access remains strictly self-only and requires active support/admin authorization.
drop policy if exists "platform_notifications_read_self" on public.platform_notifications;
create policy "platform_notifications_read_self" on public.platform_notifications for select to authenticated using(user_id=(select auth.uid()) and public.claim_platform_support());
drop policy if exists "platform_notifications_update_self" on public.platform_notifications;
create policy "platform_notifications_update_self" on public.platform_notifications for update to authenticated using(user_id=(select auth.uid()) and public.claim_platform_support()) with check(user_id=(select auth.uid()) and public.claim_platform_support());
drop policy if exists "platform_notifications_read_self_support" on public.platform_notifications;
drop policy if exists "platform_notifications_update_self_support" on public.platform_notifications;

-- Backfill and normalize all existing deadlines against working days/hours.
update public.eloogo_support_conversations c
set first_response_at=coalesce(c.first_response_at,(select min(m.created_at) from public.eloogo_support_messages m where m.conversation_id=c.id and m.sender_type='eloogo')),
    first_response_due_at=public.support_add_business_minutes(coalesce(c.created_at,now()),case lower(coalesce(c.priority,'normal')) when 'urgent' then 60 when 'high' then 120 when 'low' then 480 else 240 end),
    resolution_due_at=public.support_add_business_minutes(coalesce(c.created_at,now()),case lower(coalesce(c.priority,'normal')) when 'urgent' then 240 when 'high' then 480 when 'low' then 4320 else 1440 end);
