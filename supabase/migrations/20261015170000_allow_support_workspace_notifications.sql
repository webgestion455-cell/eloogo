-- Support staff push notifications open the dedicated support workspace.
alter table public.platform_notifications
  drop constraint if exists platform_notifications_action_url_check;

alter table public.platform_notifications
  add constraint platform_notifications_action_url_check
  check (action_url in ('/admin','/support'));
