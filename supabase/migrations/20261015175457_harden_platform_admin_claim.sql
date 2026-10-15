create or replace function public.claim_platform_admin()
returns boolean
language sql
security invoker
set search_path = public
as $function$
  select auth.uid() is not null and public.has_role(auth.uid(), 'admin');
$function$;

revoke all on function public.claim_platform_admin() from public;
revoke all on function public.claim_platform_admin() from anon;
grant execute on function public.claim_platform_admin() to authenticated;
