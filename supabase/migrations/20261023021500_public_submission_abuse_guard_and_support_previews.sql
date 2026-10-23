-- Rate limits for unauthenticated public submissions. Store only HMAC-derived bucket keys, never raw IP addresses.
create table if not exists public.public_submission_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  updated_at timestamptz not null default now()
);

alter table public.public_submission_rate_limits enable row level security;
revoke all on public.public_submission_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.public_submission_rate_limits to service_role;

create or replace function public.consume_public_submission_limit(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempts integer;
begin
  if p_bucket_key is null or length(p_bucket_key) <> 64
     or p_limit < 1 or p_limit > 1000
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_parameters' using errcode = '22023';
  end if;

  insert into public.public_submission_rate_limits(bucket_key, window_started_at, attempts, updated_at)
  values (p_bucket_key, now(), 1, now())
  on conflict (bucket_key) do update
  set window_started_at = case
        when public.public_submission_rate_limits.window_started_at
             + make_interval(secs => p_window_seconds) <= now()
        then now()
        else public.public_submission_rate_limits.window_started_at
      end,
      attempts = case
        when public.public_submission_rate_limits.window_started_at
             + make_interval(secs => p_window_seconds) <= now()
        then 1
        else public.public_submission_rate_limits.attempts + 1
      end,
      updated_at = now()
  returning attempts into v_attempts;

  return v_attempts <= p_limit;
end;
$$;

revoke all on function public.consume_public_submission_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_public_submission_limit(text, integer, integer) to service_role;

-- Turn formatted support replies into a safe, readable text preview for notifications and inbox lists.
create or replace function public.support_message_preview(p_body text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := coalesce(p_body, '');
begin
  v := replace(v, '[[ELOOGO_HTML_V1]]:', '');
  v := replace(v, '[[ELOOGO HTML V1]]:', '');
  v := regexp_replace(v, '<style[^>]*>.*?</style>', ' ', 'gis');
  v := regexp_replace(v, '<script[^>]*>.*?</script>', ' ', 'gis');
  v := regexp_replace(v, '<br[[:space:]]*/?>|</p[[:space:]]*>|</div[[:space:]]*>|</h[1-6][[:space:]]*>|</li[[:space:]]*>|</tr[[:space:]]*>|<hr[[:space:]]*/?>', ' ', 'gi');
  v := regexp_replace(v, '<[^>]*', ' ', 'g');
  v := replace(v, '>', ' ');
  v := replace(v, '&nbsp;', ' ');
  v := replace(v, '&#160;', ' ');
  v := replace(v, '&amp;', '&');
  v := replace(v, '&lt;', '<');
  v := replace(v, '&gt;', '>');
  v := replace(v, '&quot;', '"');
  v := replace(v, '&#39;', '''');
  v := replace(v, '&#x27;', '''');
  v := regexp_replace(v, '[[:space:]]+', ' ', 'g');
  return left(btrim(v), 400);
end;
$$;
revoke all on function public.support_message_preview(text) from public, anon, authenticated;

create or replace function public.touch_eloogo_support_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.eloogo_support_conversations
     set last_message_at = new.created_at,
         last_message_preview = coalesce(nullif(public.support_message_preview(new.body), ''), 'Message formaté du support'),
         updated_at = now()
   where id = new.conversation_id and tenant_id = new.tenant_id;
  return new;
end;
$$;

create or replace function public.notify_eloogo_support_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_tenant_name text;
  v_recipient record;
  v_preview text;
begin
  select t.slug, t.name into v_slug, v_tenant_name
  from public.tenants t where t.id = new.tenant_id;

  if v_slug is null then return new; end if;
  v_preview := public.support_message_preview(new.body);

  if new.sender_type = 'business' then
    for v_recipient in
      select ur.user_id
      from public.user_roles ur
      left join public.platform_notification_preferences pnp on pnp.user_id = ur.user_id
      where ur.role in ('admin','support')
        and ur.user_id <> new.sender_id
        and coalesce(pnp.in_app_enabled, true)
    loop
      insert into public.platform_notifications(user_id,event_key,title,body,action_url)
      values (
        v_recipient.user_id, 'support.business_message',
        'Nouveau message d’une entreprise',
        left(v_tenant_name || ' : ' || coalesce(nullif(v_preview, ''), 'Message reçu dans le chat ElooGo.'), 400),
        '/support'
      );
    end loop;
  elsif new.sender_type = 'eloogo' then
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and tm.role = 'owner'
        and tm.user_id <> new.sender_id
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'support.owner_reply',
        'Nouvelle réponse du support ElooGo',
        coalesce(nullif(v_preview, ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.'),
        '/app/' || v_slug, 'support', new.conversation_id
      );
    end loop;
  end if;
  return new;
end;
$$;

-- Repair existing notifications whose bodies contained raw HTML/CSS.
update public.platform_notifications
set body = left(regexp_replace(body, '.*?\[\[ELOOGO_HTML_V1\]\]:', '', 's'), 400)
where body like '%[[ELOOGO_HTML_V1]]:%';

update public.platform_notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'Une entreprise vous a envoyé une réponse formatée. Ouvrez le chat support pour la consulter.')
where event_key = 'support.business_message'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');

update public.notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.')
where event_key = 'support.owner_reply'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');
, ' ', 'g');
  v := regexp_replace(v, '<br[[:space:]]*/?>|</p[[:space:]]*>|</div[[:space:]]*>|</h[1-6][[:space:]]*>|</li[[:space:]]*>|</tr[[:space:]]*>|<hr[[:space:]]*/?>', ' ', 'gi');
  v := regexp_replace(v, '<[^>]*>', ' ', 'g');
  v := replace(v, '&nbsp;', ' ');
  v := replace(v, '&#160;', ' ');
  v := replace(v, '&amp;', '&');
  v := replace(v, '&lt;', '<');
  v := replace(v, '&gt;', '>');
  v := replace(v, '&quot;', '"');
  v := replace(v, '&#39;', '''');
  v := replace(v, '&#x27;', '''');
  v := regexp_replace(v, '[[:space:]]+', ' ', 'g');
  return left(btrim(v), 400);
end;
$$;
revoke all on function public.support_message_preview(text) from public, anon, authenticated;

create or replace function public.touch_eloogo_support_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.eloogo_support_conversations
     set last_message_at = new.created_at,
         last_message_preview = coalesce(nullif(public.support_message_preview(new.body), ''), 'Message formaté du support'),
         updated_at = now()
   where id = new.conversation_id and tenant_id = new.tenant_id;
  return new;
end;
$$;

create or replace function public.notify_eloogo_support_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_tenant_name text;
  v_recipient record;
  v_preview text;
begin
  select t.slug, t.name into v_slug, v_tenant_name
  from public.tenants t where t.id = new.tenant_id;

  if v_slug is null then return new; end if;
  v_preview := public.support_message_preview(new.body);

  if new.sender_type = 'business' then
    for v_recipient in
      select ur.user_id
      from public.user_roles ur
      left join public.platform_notification_preferences pnp on pnp.user_id = ur.user_id
      where ur.role in ('admin','support')
        and ur.user_id <> new.sender_id
        and coalesce(pnp.in_app_enabled, true)
    loop
      insert into public.platform_notifications(user_id,event_key,title,body,action_url)
      values (
        v_recipient.user_id, 'support.business_message',
        'Nouveau message d’une entreprise',
        left(v_tenant_name || ' : ' || coalesce(nullif(v_preview, ''), 'Message reçu dans le chat ElooGo.'), 400),
        '/support'
      );
    end loop;
  elsif new.sender_type = 'eloogo' then
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and tm.role = 'owner'
        and tm.user_id <> new.sender_id
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'support.owner_reply',
        'Nouvelle réponse du support ElooGo',
        coalesce(nullif(v_preview, ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.'),
        '/app/' || v_slug, 'support', new.conversation_id
      );
    end loop;
  end if;
  return new;
end;
$$;

-- Repair existing notifications whose bodies contained raw HTML/CSS.
update public.platform_notifications
set body = left(regexp_replace(body, '.*?\[\[ELOOGO_HTML_V1\]\]:', '', 's'), 400)
where body like '%[[ELOOGO_HTML_V1]]:%';

update public.platform_notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'Une entreprise vous a envoyé une réponse formatée. Ouvrez le chat support pour la consulter.')
where event_key = 'support.business_message'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');

update public.notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.')
where event_key = 'support.owner_reply'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');
, ' ', 'g');
  v := regexp_replace(v, '<br[[:space:]]*/?>|</p[[:space:]]*>|</div[[:space:]]*>|</h[1-6][[:space:]]*>|</li[[:space:]]*>|</tr[[:space:]]*>|<hr[[:space:]]*/?>', ' ', 'gi');
  v := regexp_replace(v, '<[^>]*>', ' ', 'g');
  v := replace(v, '&nbsp;', ' ');
  v := replace(v, '&#160;', ' ');
  v := replace(v, '&amp;', '&');
  v := replace(v, '&lt;', '<');
  v := replace(v, '&gt;', '>');
  v := replace(v, '&quot;', '"');
  v := replace(v, '&#39;', '''');
  v := replace(v, '&#x27;', '''');
  v := regexp_replace(v, '[[:space:]]+', ' ', 'g');
  return left(btrim(v), 400);
end;
$$;
revoke all on function public.support_message_preview(text) from public, anon, authenticated;

create or replace function public.touch_eloogo_support_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.eloogo_support_conversations
     set last_message_at = new.created_at,
         last_message_preview = coalesce(nullif(public.support_message_preview(new.body), ''), 'Message formaté du support'),
         updated_at = now()
   where id = new.conversation_id and tenant_id = new.tenant_id;
  return new;
end;
$$;

create or replace function public.notify_eloogo_support_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_tenant_name text;
  v_recipient record;
  v_preview text;
begin
  select t.slug, t.name into v_slug, v_tenant_name
  from public.tenants t where t.id = new.tenant_id;

  if v_slug is null then return new; end if;
  v_preview := public.support_message_preview(new.body);

  if new.sender_type = 'business' then
    for v_recipient in
      select ur.user_id
      from public.user_roles ur
      left join public.platform_notification_preferences pnp on pnp.user_id = ur.user_id
      where ur.role in ('admin','support')
        and ur.user_id <> new.sender_id
        and coalesce(pnp.in_app_enabled, true)
    loop
      insert into public.platform_notifications(user_id,event_key,title,body,action_url)
      values (
        v_recipient.user_id, 'support.business_message',
        'Nouveau message d’une entreprise',
        left(v_tenant_name || ' : ' || coalesce(nullif(v_preview, ''), 'Message reçu dans le chat ElooGo.'), 400),
        '/support'
      );
    end loop;
  elsif new.sender_type = 'eloogo' then
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and tm.role = 'owner'
        and tm.user_id <> new.sender_id
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'support.owner_reply',
        'Nouvelle réponse du support ElooGo',
        coalesce(nullif(v_preview, ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.'),
        '/app/' || v_slug, 'support', new.conversation_id
      );
    end loop;
  end if;
  return new;
end;
$$;

-- Repair existing notifications whose bodies contained raw HTML/CSS.
update public.platform_notifications
set body = left(regexp_replace(body, '.*?\[\[ELOOGO_HTML_V1\]\]:', '', 's'), 400)
where body like '%[[ELOOGO_HTML_V1]]:%';

update public.platform_notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'Une entreprise vous a envoyé une réponse formatée. Ouvrez le chat support pour la consulter.')
where event_key = 'support.business_message'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');

update public.notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.')
where event_key = 'support.owner_reply'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');
, ' ', 'g');
  v := regexp_replace(v, '<br[[:space:]]*/?>|</p[[:space:]]*>|</div[[:space:]]*>|</h[1-6][[:space:]]*>|</li[[:space:]]*>|</tr[[:space:]]*>|<hr[[:space:]]*/?>', ' ', 'gi');
  v := regexp_replace(v, '<[^>]*>', ' ', 'g');
  v := replace(v, '&nbsp;', ' ');
  v := replace(v, '&#160;', ' ');
  v := replace(v, '&amp;', '&');
  v := replace(v, '&lt;', '<');
  v := replace(v, '&gt;', '>');
  v := replace(v, '&quot;', '"');
  v := replace(v, '&#39;', '''');
  v := replace(v, '&#x27;', '''');
  v := regexp_replace(v, '[[:space:]]+', ' ', 'g');
  return left(btrim(v), 400);
end;
$$;
revoke all on function public.support_message_preview(text) from public, anon, authenticated;

create or replace function public.touch_eloogo_support_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.eloogo_support_conversations
     set last_message_at = new.created_at,
         last_message_preview = coalesce(nullif(public.support_message_preview(new.body), ''), 'Message formaté du support'),
         updated_at = now()
   where id = new.conversation_id and tenant_id = new.tenant_id;
  return new;
end;
$$;

create or replace function public.notify_eloogo_support_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_tenant_name text;
  v_recipient record;
  v_preview text;
begin
  select t.slug, t.name into v_slug, v_tenant_name
  from public.tenants t where t.id = new.tenant_id;

  if v_slug is null then return new; end if;
  v_preview := public.support_message_preview(new.body);

  if new.sender_type = 'business' then
    for v_recipient in
      select ur.user_id
      from public.user_roles ur
      left join public.platform_notification_preferences pnp on pnp.user_id = ur.user_id
      where ur.role in ('admin','support')
        and ur.user_id <> new.sender_id
        and coalesce(pnp.in_app_enabled, true)
    loop
      insert into public.platform_notifications(user_id,event_key,title,body,action_url)
      values (
        v_recipient.user_id, 'support.business_message',
        'Nouveau message d’une entreprise',
        left(v_tenant_name || ' : ' || coalesce(nullif(v_preview, ''), 'Message reçu dans le chat ElooGo.'), 400),
        '/support'
      );
    end loop;
  elsif new.sender_type = 'eloogo' then
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and tm.role = 'owner'
        and tm.user_id <> new.sender_id
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'support.owner_reply',
        'Nouvelle réponse du support ElooGo',
        coalesce(nullif(v_preview, ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.'),
        '/app/' || v_slug, 'support', new.conversation_id
      );
    end loop;
  end if;
  return new;
end;
$$;

-- Repair existing notifications whose bodies contained raw HTML/CSS.
update public.platform_notifications
set body = left(regexp_replace(body, '.*?\[\[ELOOGO_HTML_V1\]\]:', '', 's'), 400)
where body like '%[[ELOOGO_HTML_V1]]:%';

update public.platform_notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'Une entreprise vous a envoyé une réponse formatée. Ouvrez le chat support pour la consulter.')
where event_key = 'support.business_message'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');

update public.notifications
set body = coalesce(nullif(public.support_message_preview(body), ''), 'ElooGo vous a envoyé une réponse formatée. Ouvrez le chat pour la consulter.')
where event_key = 'support.owner_reply'
  and (body like '%[[ELOOGO_HTML_V1]]:%' or body like '%[[ELOOGO HTML V1]]:%' or body ~* '<(style|table|div|p|h[1-6]|html|body|span|ul|li)([[:space:]>])');
