-- Permit the exact customer-email thread link carried by tenant email-reply notifications.
alter table public.notifications
  drop constraint if exists notifications_action_url_check;

alter table public.notifications
  add constraint notifications_action_url_check
  check (
    action_url ~ '^/app/[a-z0-9-]+(/[a-z0-9_-]+)*$'
    or action_url ~ '^/app/[a-z0-9-]+/(messages|chat-clients)\?conversation=[0-9a-f-]{36}$'
    or action_url ~ '^/app/[a-z0-9-]+/customer-email\?conversation=[0-9a-f-]{36}$'
    or action_url ~ '^/app/[a-z0-9-]+\?supportConversation=[0-9a-f-]{36}$'
    or action_url ~ '^/s/[a-z0-9-]+$'
    or action_url ~ '^/track/[a-f0-9]{32}$'
  );
