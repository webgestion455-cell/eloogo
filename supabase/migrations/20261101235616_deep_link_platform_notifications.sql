-- Deep-link platform push notifications to their exact Super Admin workspace.
alter table public.platform_notifications drop constraint if exists platform_notifications_action_url_check;
alter table public.platform_notifications add constraint platform_notifications_action_url_check
check (
 action_url = any (array['/admin'::text, '/support'::text])
 or action_url ~ '^/support[?]conversation=[0-9a-f-]{36}$'
 or action_url ~ '^/admin[?](conversation|contact)=[0-9a-f-]{36}$'
 or action_url ~ '^/admin[?]section=(business-discussions|site-visitors|contact-forms|outreach)&(conversation|contact)=[0-9a-f-]{36}$'
);

create or replace function public.notify_platform_public_support_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text; v_subject text; v_recipient record;
begin
 if new.sender_type <> 'visitor' then return new; end if;
 select visitor_name,subject into v_name,v_subject from public.eloogo_public_support_conversations where id=new.conversation_id;
 for v_recipient in select ur.user_id from public.user_roles ur
 left join public.platform_notification_preferences pref on pref.user_id=ur.user_id
 where ur.role::text='admin' and coalesce(pref.in_app_enabled,true)
 loop
  insert into public.platform_notifications(user_id,event_key,title,body,action_url)
  values(v_recipient.user_id,'platform.public.new','Nouveau message d’un visiteur',
   left(coalesce(v_name,'Visiteur') || ' · ' || coalesce(v_subject,'Message du site ElooGo'),400),
   '/admin?section=site-visitors&conversation=' || new.conversation_id::text);
 end loop;
 return new;
end;
$$;

create or replace function public.notify_platform_customer_email_reply()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_customer text; v_subject text; v_recipient record;
begin
 if new.sender_type<>'customer' or new.delivery_status<>'received' then return new; end if;
 select customer_name,subject into v_customer,v_subject from public.platform_customer_email_conversations where id=new.conversation_id;
 for v_recipient in select ur.user_id from public.user_roles ur
 left join public.platform_notification_preferences pref on pref.user_id=ur.user_id
 where ur.role::text='admin' and coalesce(pref.in_app_enabled,true)
 loop
  insert into public.platform_notifications(user_id,event_key,title,body,action_url)
  values(v_recipient.user_id,'platform.email.reply','Nouvelle réponse reçue par e-mail',
   left(coalesce(v_customer,'Contact externe') || ' · ' || coalesce(v_subject,'Correspondance ElooGo'),400),
   '/admin?section=outreach&conversation=' || new.conversation_id::text);
 end loop;
 return new;
end;
$$;

create or replace function public.notify_platform_contact_reply()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text; v_topic text; v_recipient record;
begin
 if new.delivery_status<>'received' then return new; end if;
 select name,topic into v_name,v_topic from public.contact_messages where id=new.contact_message_id;
 for v_recipient in select ur.user_id from public.user_roles ur
 left join public.platform_notification_preferences pref on pref.user_id=ur.user_id
 where ur.role::text='admin' and coalesce(pref.in_app_enabled,true)
 loop
  insert into public.platform_notifications(user_id,event_key,title,body,action_url)
  values(v_recipient.user_id,'platform.contact.reply','Nouvelle réponse au formulaire de contact',
   left(coalesce(v_name,'Contact') || ' · ' || coalesce(v_topic,'Demande de contact'),400),
   '/admin?section=contact-forms&contact=' || new.contact_message_id::text);
 end loop;
 return new;
end;
$$;

create or replace function public.notify_platform_contact_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_recipient record;
begin
 for v_recipient in select ur.user_id from public.user_roles ur
 left join public.platform_notification_preferences pref on pref.user_id=ur.user_id
 where ur.role::text='admin' and coalesce(pref.in_app_enabled,true)
 loop
  insert into public.platform_notifications(user_id,event_key,title,body,action_url)
  values(v_recipient.user_id,'platform.contact.new','Nouveau message de contact',
   left(coalesce(nullif(new.topic,''),'Message reçu depuis le site ElooGo'),400),
   '/admin?section=contact-forms&contact=' || new.id::text);
 end loop;
 return new;
end;
$$;

create or replace function public.notify_eloogo_support_message_recipients()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_slug text; v_tenant_name text; v_recipient record; v_preview text;
begin
 select t.slug,t.name into v_slug,v_tenant_name from public.tenants t where t.id=new.tenant_id;
 if v_slug is null then return new; end if;
 v_preview:=public.support_message_preview(new.body);
 if new.sender_type='business' then
  for v_recipient in
   select recipients.user_id from (
    select ur.user_id from public.user_roles ur where ur.role in ('admin','support')
    union
    select ps.user_id from public.platform_staff ps where ps.active=true
     and ('support.manage'=any(ps.permissions) or 'support'=any(ps.departments))
   ) recipients
   left join public.platform_notification_preferences pnp on pnp.user_id=recipients.user_id
   where recipients.user_id<>new.sender_id and coalesce(pnp.in_app_enabled,true)
  loop
   begin
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values(v_recipient.user_id,'support.business_message','Nouveau message d’une entreprise',
     left(v_tenant_name || ' : ' || coalesce(v_preview,''),400),
     case when exists(select 1 from public.user_roles ur where ur.user_id=v_recipient.user_id and ur.role='admin')
      then '/admin?section=business-discussions&conversation=' || new.conversation_id::text
      else '/support?conversation=' || new.conversation_id::text end);
   exception when others then
    raise warning 'ElooGo support notification failed for recipient %, conversation %: %',v_recipient.user_id,new.conversation_id,sqlerrm;
   end;
  end loop;
 elsif new.sender_type='eloogo' then
  for v_recipient in
   select tm.user_id from public.tenant_members tm
   left join public.notification_preferences np on np.user_id=tm.user_id and np.tenant_id=tm.tenant_id
   where tm.tenant_id=new.tenant_id and tm.role='owner' and tm.user_id<>new.sender_id and coalesce(np.in_app_enabled,true)
  loop
   begin
    insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
    values(new.tenant_id,v_recipient.user_id,'support.owner_reply','Nouvelle réponse du support ElooGo',
     left(coalesce(v_preview,''),400),'/app/' || v_slug || '?supportConversation=' || new.conversation_id::text,'support',new.conversation_id);
   exception when others then
    raise warning 'ElooGo owner notification failed for recipient %, conversation %: %',v_recipient.user_id,new.conversation_id,sqlerrm;
   end;
  end loop;
 end if;
 return new;
exception when others then
 raise warning 'ElooGo support notification dispatch failed for conversation %: %',new.conversation_id,sqlerrm;
 return new;
end;
$$;

drop policy if exists platform_notifications_read_self_support on public.platform_notifications;
create policy platform_notifications_read_self_support on public.platform_notifications for select to authenticated
using (user_id=(select auth.uid()) and (public.has_role((select auth.uid()),'support'::public.app_role) or public.claim_platform_staff_permission('support.manage')));

drop policy if exists platform_notifications_update_self_support on public.platform_notifications;
create policy platform_notifications_update_self_support on public.platform_notifications for update to authenticated
using (user_id=(select auth.uid()) and (public.has_role((select auth.uid()),'support'::public.app_role) or public.claim_platform_staff_permission('support.manage')))
with check (user_id=(select auth.uid()) and (public.has_role((select auth.uid()),'support'::public.app_role) or public.claim_platform_staff_permission('support.manage')));

revoke all on function public.notify_platform_public_support_message() from public,anon,authenticated;
revoke all on function public.notify_platform_customer_email_reply() from public,anon,authenticated;
revoke all on function public.notify_platform_contact_reply() from public,anon,authenticated;
revoke all on function public.notify_platform_contact_message() from public,anon,authenticated;
