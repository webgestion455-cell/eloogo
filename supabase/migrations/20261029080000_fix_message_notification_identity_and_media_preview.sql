-- Repair notification previews for media messages and use real sender identities.
-- Media payloads are internal storage metadata, never notification text.

create or replace function public.tenant_message_notification_preview(p_body text)
returns text
language plpgsql
immutable
set search_path = public
as $function$
declare
  v text := coalesce(p_body, '');
  v_tail text;
begin
  if v ~ '^ELGOMEDIA1:' then
    v_tail := split_part(v, E'\n\n', 2);
    if nullif(btrim(v_tail), '') is null then
      return '📎 Pièce jointe';
    end if;
    return left('📎 Pièce jointe — ' || public.support_message_preview(v_tail), 400);
  end if;
  -- Never leak serialized upload metadata or URL-encoded JSON into notifications.
  if v ~* '(^|[[:space:]])ELGOMEDIA1:|%7b%22(path|mimeType|fileName)%22' then
    return '📎 Pièce jointe';
  end if;
  return public.support_message_preview(v);
end;
$function$;

create or replace function public.notify_tenant_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_type text;
  v_title text;
  v_slug text;
  v_tenant_name text;
  v_sector text;
  v_sender_name text;
  v_sender_role text;
  v_preview text;
  v_recipient record;
  v_action_url text;
begin
  select c.type, c.title, t.slug, t.name, t.sector
    into v_type, v_title, v_slug, v_tenant_name, v_sector
  from public.tenant_conversations c
  join public.tenants t on t.id = c.tenant_id
  where c.id = new.conversation_id and c.tenant_id = new.tenant_id;

  if not found or v_slug is null then return new; end if;
  v_preview := public.tenant_message_notification_preview(new.body);

  if v_type in ('internal_direct','internal_group') and new.sender_type = 'member' then
    select
      coalesce(
        nullif(btrim(p.full_name), ''),
        nullif(btrim(tm.display_name), ''),
        nullif(btrim(d.name), ''),
        case tm.role
          when 'owner' then 'Propriétaire'
          when 'admin' then 'Administrateur'
          when 'manager' then 'Responsable'
          when 'director' then 'Directeur'
          when 'driver' then 'Livreur'
          when 'cashier' then 'Caissier'
          when 'teacher' then 'Enseignant'
          when 'student' then 'Élève'
          when 'doctor' then 'Médecin'
          when 'nurse' then 'Infirmier'
          when 'agent' then 'Agent'
          when 'support' then 'Support'
          else 'Membre de l’équipe'
        end
      ),
      coalesce(tm.role, case when d.user_id is not null then 'driver' else 'member' end)
    into v_sender_name, v_sender_role
    from (select 1) seed
    left join public.tenant_members tm
      on tm.tenant_id = new.tenant_id and tm.user_id = new.sender_id
    left join public.profiles p on p.id = new.sender_id
    left join public.drivers d
      on d.tenant_id = new.tenant_id and d.user_id = new.sender_id
    limit 1;

    -- Reject technical/serialized values accidentally stored as display names.
    if v_sender_name ~* 'ELGOMEDIA1:|%7b|%22(path|mimeType|fileName)%22|^[a-z0-9_-]+:%7b' then
      v_sender_name := null;
    end if;
    if nullif(btrim(v_sender_name), '') is null then
      v_sender_name := case v_sender_role
        when 'owner' then 'Propriétaire'
        when 'admin' then 'Administrateur'
        when 'manager' then 'Responsable'
        when 'director' then 'Directeur'
        when 'driver' then 'Livreur'
        when 'cashier' then 'Caissier'
        when 'teacher' then 'Enseignant'
        when 'student' then 'Élève'
        when 'doctor' then 'Médecin'
        when 'nurse' then 'Infirmier'
        when 'agent' then 'Agent'
        when 'support' then 'Support'
        else 'Membre de l’équipe'
      end;
    end if;

    v_action_url := '/app/' || v_slug || '/messages?conversation=' || new.conversation_id::text;
    for v_recipient in
      select p.user_id
      from public.tenant_conversation_participants p
      left join public.notification_preferences np
        on np.user_id = p.user_id and np.tenant_id = p.tenant_id
      where p.conversation_id = new.conversation_id
        and p.tenant_id = new.tenant_id
        and p.user_id <> new.sender_id
        and p.left_at is null
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'message.internal',
        case when v_type = 'internal_group' then 'Nouveau message de groupe' else 'Nouveau message privé' end,
        left(v_sender_name || ' (' ||
          case v_sender_role
            when 'owner' then 'Propriétaire'
            when 'admin' then 'Administrateur'
            when 'manager' then 'Responsable'
            when 'director' then 'Directeur'
            when 'driver' then 'Livreur'
            when 'cashier' then 'Caissier'
            when 'teacher' then 'Enseignant'
            when 'student' then 'Élève'
            when 'doctor' then 'Médecin'
            when 'nurse' then 'Infirmier'
            when 'agent' then 'Agent'
            when 'support' then 'Support'
            else 'Membre de l’équipe'
          end || ') : ' || v_preview, 400),
        v_action_url, 'message', new.id
      );
    end loop;
  elsif v_type = 'customer_chat' and new.sender_type = 'visitor' then
    v_action_url := '/app/' || v_slug || '/chat-clients?conversation=' || new.conversation_id::text;
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and coalesce(np.in_app_enabled, true)
        and (
          tm.role in ('owner','admin','manager','director')
          or exists (
            select 1 from public.role_permissions rp
            where rp.sector = v_sector and rp.role = tm.role
              and rp.permission = 'messages.manage'
          )
        )
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'chat.customer',
        'Nouveau message depuis votre site',
        left(coalesce(nullif(public.support_message_preview(v_title), ''), 'Visiteur') || ' : ' || v_preview, 400),
        v_action_url, 'message', new.id
      );
    end loop;
  end if;
  return new;
end;
$function$;

revoke all on function public.tenant_message_notification_preview(text) from public, anon, authenticated;
revoke all on function public.notify_tenant_message_recipients() from public, anon, authenticated;

-- Clean up already-issued notifications that contained attachment JSON or a technical role slug.
update public.notifications n
set body = case
  when m.sender_type = 'member' then
    coalesce(
      nullif(btrim(pr.full_name), ''),
      nullif(btrim(tm.display_name), ''),
      nullif(btrim(d.name), ''),
      case coalesce(tm.role, case when d.user_id is not null then 'driver' else 'member' end)
        when 'owner' then 'Propriétaire'
        when 'admin' then 'Administrateur'
        when 'manager' then 'Responsable'
        when 'director' then 'Directeur'
        when 'driver' then 'Livreur'
        when 'cashier' then 'Caissier'
        when 'teacher' then 'Enseignant'
        when 'student' then 'Élève'
        when 'doctor' then 'Médecin'
        when 'nurse' then 'Infirmier'
        when 'agent' then 'Agent'
        when 'support' then 'Support'
        else 'Membre de l’équipe'
      end
    ) || ' (' ||
      case coalesce(tm.role, case when d.user_id is not null then 'driver' else 'member' end)
        when 'owner' then 'Propriétaire'
        when 'admin' then 'Administrateur'
        when 'manager' then 'Responsable'
        when 'director' then 'Directeur'
        when 'driver' then 'Livreur'
        when 'cashier' then 'Caissier'
        when 'teacher' then 'Enseignant'
        when 'student' then 'Élève'
        when 'doctor' then 'Médecin'
        when 'nurse' then 'Infirmier'
        when 'agent' then 'Agent'
        when 'support' then 'Support'
        else 'Membre de l’équipe'
      end || ') : ' || public.tenant_message_notification_preview(m.body)
  else
    coalesce(nullif(public.support_message_preview(c.title), ''), 'Visiteur') || ' : ' ||
      public.tenant_message_notification_preview(m.body)
  end
from public.tenant_messages m
left join public.tenant_members tm on tm.tenant_id = m.tenant_id and tm.user_id = m.sender_id
left join public.profiles pr on pr.id = m.sender_id
left join public.drivers d on d.tenant_id = m.tenant_id and d.user_id = m.sender_id
left join public.tenant_conversations c on c.id = m.conversation_id and c.tenant_id = m.tenant_id
where n.entity_id = m.id
  and n.event_key in ('message.internal','chat.customer')
  and (
    n.body ~* 'ELGOMEDIA1:|%7b%22(path|mimeType|fileName)%22|owner[[:space:]]*:|driver[[:space:]]*:'
  );

-- Platform-facing notifications can also carry the serialized attachment marker.
update public.platform_notifications
set body = public.tenant_message_notification_preview(body)
where body ~* 'ELGOMEDIA1:|%7b%22(path|mimeType|fileName)%22';
