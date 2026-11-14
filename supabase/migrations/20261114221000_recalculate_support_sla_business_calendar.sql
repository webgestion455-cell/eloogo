-- Recalculate support SLA on priority changes from the time of the change,
-- and move all pre-existing deadlines onto the configured business calendar.
create or replace function public.set_eloogo_support_sla()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public
as $$
declare first_minutes integer;resolution_minutes integer;anchor_at timestamptz;
begin
 case lower(coalesce(new.priority,'normal'))
  when 'urgent' then first_minutes:=60;resolution_minutes:=240;
  when 'high' then first_minutes:=120;resolution_minutes:=480;
  when 'low' then first_minutes:=480;resolution_minutes:=4320;
  else first_minutes:=240;resolution_minutes:=1440;
 end case;
 anchor_at:=case when tg_op='INSERT' then coalesce(new.created_at,now()) else now() end;
 if tg_op='INSERT' or old.priority is distinct from new.priority then
  if new.first_response_at is null then new.first_response_due_at:=public.support_add_business_minutes(anchor_at,first_minutes);end if;
  if new.status<>'resolved' then new.resolution_due_at:=public.support_add_business_minutes(anchor_at,resolution_minutes);end if;
 end if;
 return new;
end;$$;
revoke all on function public.set_eloogo_support_sla() from public,anon,authenticated;
update public.eloogo_support_conversations c
set first_response_at=coalesce(c.first_response_at,(select min(m.created_at) from public.eloogo_support_messages m where m.conversation_id=c.id and m.sender_type='eloogo')),
 first_response_due_at=public.support_add_business_minutes(coalesce(c.created_at,now()),case lower(coalesce(c.priority,'normal')) when 'urgent' then 60 when 'high' then 120 when 'low' then 480 else 240 end),
 resolution_due_at=public.support_add_business_minutes(coalesce(c.created_at,now()),case lower(coalesce(c.priority,'normal')) when 'urgent' then 240 when 'high' then 480 when 'low' then 4320 else 1440 end);
drop policy if exists "platform_notifications_read_self_support" on public.platform_notifications;
drop policy if exists "platform_notifications_update_self_support" on public.platform_notifications;
