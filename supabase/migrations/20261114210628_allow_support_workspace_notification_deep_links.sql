-- Allow validated deep links for support public visitor, contact and external email conversations.
alter table public.platform_notifications
  drop constraint if exists platform_notifications_action_url_check;

alter table public.platform_notifications
  add constraint platform_notifications_action_url_check
  check (
    action_url = any (array['/admin','/support','/admin-opportunites']::text[])
    or action_url ~ '^/support[?]conversation=[0-9a-f-]{36}$'
    or action_url ~ '^/support[?]section=inbox&tab=public&publicConversation=[0-9a-f-]{36}$'
    or action_url ~ '^/support[?]section=inbox&tab=contact&contact=[0-9a-f-]{36}$'
    or action_url ~ '^/support[?]section=emails&emailConversation=[0-9a-f-]{36}$'
    or action_url ~ '^/admin[?](conversation|contact)=[0-9a-f-]{36}$'
    or action_url ~ '^/admin[?]section=(business-discussions|site-visitors|contact-forms|outreach)&(conversation|contact)=[0-9a-f-]{36}$'
    or action_url ~ '^/admin[?]section=(overview|monitoring|tenants|users|staff|payouts|billing|plans|templates|appearance|flags|business-discussions|site-visitors|contact-forms|outreach|logs|payments|maintenance|email-brand)$'
  );
