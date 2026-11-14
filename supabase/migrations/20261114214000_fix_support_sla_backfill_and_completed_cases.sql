-- Keep SLA deadlines for already-answered and resolved conversations too.
create or replace function public.set_eloogo_support_sla()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $function$
declare v_first_response_minutes integer; v_resolution_minutes integer;
begin
  if tg_op = 'INSERT' or old.priority is distinct from new.priority
     or new.first_response_due_at is null or new.resolution_due_at is null then
    case lower(coalesce(new.priority, 'normal'))
      when 'urgent' then v_first_response_minutes := 60; v_resolution_minutes := 240;
      when 'high' then v_first_response_minutes := 120; v_resolution_minutes := 480;
      when 'low' then v_first_response_minutes := 480; v_resolution_minutes := 4320;
      else v_first_response_minutes := 240; v_resolution_minutes := 1440;
    end case;
    new.first_response_due_at := coalesce(new.first_response_due_at,
      coalesce(new.created_at,now()) + make_interval(mins => v_first_response_minutes));
    new.resolution_due_at := coalesce(new.resolution_due_at,
      coalesce(new.created_at,now()) + make_interval(mins => v_resolution_minutes));
    if tg_op = 'UPDATE' and old.priority is distinct from new.priority then
      new.first_response_due_at := coalesce(new.created_at,now()) + make_interval(mins => v_first_response_minutes);
      new.resolution_due_at := coalesce(new.created_at,now()) + make_interval(mins => v_resolution_minutes);
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.set_eloogo_support_sla() from public, anon, authenticated;
drop trigger if exists eloogo_support_sla_deadlines on public.eloogo_support_conversations;
create trigger eloogo_support_sla_deadlines
before insert or update of priority, first_response_due_at, resolution_due_at on public.eloogo_support_conversations
for each row execute function public.set_eloogo_support_sla();

update public.eloogo_support_conversations c
set first_response_at = coalesce(c.first_response_at, (
      select min(m.created_at) from public.eloogo_support_messages m
      where m.conversation_id = c.id and m.sender_type = 'eloogo'
    )),
    first_response_due_at = coalesce(c.first_response_due_at,
      coalesce(c.created_at,now()) + make_interval(mins => case lower(coalesce(c.priority,'normal'))
        when 'urgent' then 60 when 'high' then 120 when 'low' then 480 else 240 end)),
    resolution_due_at = coalesce(c.resolution_due_at,
      coalesce(c.created_at,now()) + make_interval(mins => case lower(coalesce(c.priority,'normal'))
        when 'urgent' then 240 when 'high' then 480 when 'low' then 4320 else 1440 end))
where c.first_response_due_at is null or c.resolution_due_at is null;
