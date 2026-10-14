-- Super Admin-only, read-only feed for payment-event surveillance.
create or replace function public.admin_monitoring_payment_events()
returns table(id text, type text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select pe.id, pe.type, pe.created_at
  from public.payment_events pe
  order by pe.created_at desc
  limit 500;
end
$function$;

revoke all on function public.admin_monitoring_payment_events() from public, anon;
grant execute on function public.admin_monitoring_payment_events() to authenticated;
