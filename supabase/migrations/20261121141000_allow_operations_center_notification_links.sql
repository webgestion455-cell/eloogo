ALTER TABLE public.platform_notifications
  DROP CONSTRAINT IF EXISTS platform_notifications_action_url_check;
ALTER TABLE public.platform_notifications
  ADD CONSTRAINT platform_notifications_action_url_check CHECK (
    action_url = ANY (ARRAY['/admin','/support','/admin-opportunites'])
    OR action_url ~ '^/support[?]conversation=[0-9a-f-]{36}$'
    OR action_url ~ '^/support[?]section=inbox&tab=public&publicConversation=[0-9a-f-]{36}$'
    OR action_url ~ '^/support[?]section=inbox&tab=contact&contact=[0-9a-f-]{36}$'
    OR action_url ~ '^/support[?]section=emails&emailConversation=[0-9a-f-]{36}$'
    OR action_url ~ '^/support[?]section=mailboxes&emailConversation=[0-9a-f-]{36}$'
    OR action_url ~ '^/admin[?](conversation|contact)=[0-9a-f-]{36}$'
    OR action_url ~ '^/admin[?]section=(business-discussions|site-visitors|contact-forms|outreach)&(conversation|contact)=[0-9a-f-]{36}$'
    OR action_url ~ '^/admin[?]section=mailboxes&conversation=[0-9a-f-]{36}$'
    OR action_url ~ '^/admin[?]section=(overview|monitoring|operations-center|tenants|users|staff|payouts|billing|plans|templates|appearance|flags|business-discussions|site-visitors|contact-forms|outreach|mailboxes|logs|payments|maintenance|email-brand)$'
    OR action_url ~ '^/staff[?]section=department&department=[a-z_]+&workItem=[0-9a-f-]{36}$'
  );