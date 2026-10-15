create or replace function public.claim_platform_support()
returns boolean
language sql
stable
security invoker
set search_path = public
as $function$
  select auth.uid() is not null
    and (public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'support'));
$function$;

revoke all on function public.claim_platform_support() from public;
revoke all on function public.claim_platform_support() from anon;
grant execute on function public.claim_platform_support() to authenticated;

-- Keep operational secrets, provider events and abuse-control state out of the Data API.
revoke all on table public.notification_system_config from anon, authenticated;
revoke all on table public.payment_events from anon, authenticated;
revoke all on table public.email_otps from anon, authenticated;
revoke all on table public.order_push_subscriptions from anon, authenticated;
revoke all on table public.restaurant_order_consumptions from anon, authenticated;
revoke all on table public.restaurant_reservation_rate_limits from anon, authenticated;
revoke all on table public.student_portal_attempts from anon, authenticated;
revoke all on table public.tenant_chat_rate_limits from anon, authenticated;
