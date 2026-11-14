create or replace function public.validate_eloogo_support_sla_timezone()
returns trigger language plpgsql
set search_path=pg_catalog,public
as $$
begin
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then
  raise exception 'invalid_support_sla_timezone' using errcode='22023';
 end if;
 return new;
end;$$;
revoke all on function public.validate_eloogo_support_sla_timezone() from public,anon,authenticated;
drop trigger if exists eloogo_support_sla_timezone_validate on public.eloogo_support_sla_policy;
create trigger eloogo_support_sla_timezone_validate before insert or update of timezone on public.eloogo_support_sla_policy for each row execute function public.validate_eloogo_support_sla_timezone();
