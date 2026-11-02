-- Also notify on an active subscription plan change, not only a status transition.
drop trigger if exists platform_subscription_activity_notification on public.subscriptions;
create trigger platform_subscription_activity_notification
after insert or update of status, plan_code on public.subscriptions
for each row execute function public.notify_platform_subscription_activity();
