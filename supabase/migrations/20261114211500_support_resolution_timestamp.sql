alter table public.eloogo_support_conversations add column if not exists resolved_at timestamptz;
create or replace function public.capture_eloogo_support_resolution_time()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $function$
begin
  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    new.resolved_at := coalesce(new.resolved_at, now());
  elsif new.status <> 'resolved' and old.status = 'resolved' then
    new.resolved_at := null;
  end if;
  return new;
end;
$function$;
revoke all on function public.capture_eloogo_support_resolution_time() from public, anon, authenticated;
drop trigger if exists eloogo_support_resolution_time on public.eloogo_support_conversations;
create trigger eloogo_support_resolution_time
before update of status on public.eloogo_support_conversations
for each row execute function public.capture_eloogo_support_resolution_time();
update public.eloogo_support_conversations
set resolved_at = coalesce(resolved_at, updated_at)
where status = 'resolved' and resolved_at is null;
