begin;
revoke all on table public.secure_core_audit_events from public, anon, authenticated, service_role;
grant select, insert on table public.secure_core_audit_events to service_role;

create or replace function public.prevent_secure_core_audit_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  raise exception 'secure_core_audit_events_append_only' using errcode = '42501';
end;
$function$;

drop trigger if exists secure_core_audit_events_no_mutation on public.secure_core_audit_events;
create trigger secure_core_audit_events_no_mutation
before update or delete on public.secure_core_audit_events
for each row execute function public.prevent_secure_core_audit_mutation();

revoke all on function public.prevent_secure_core_audit_mutation() from public, anon, authenticated, service_role;
commit;