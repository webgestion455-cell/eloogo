CREATE OR REPLACE FUNCTION public.claim_platform_support()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
SELECT auth.uid() IS NOT NULL AND (
 public.has_role(auth.uid(),'admin'::public.app_role)
 OR EXISTS (SELECT 1 FROM public.platform_staff ps WHERE ps.user_id=auth.uid() AND ps.active=true
 AND ('support.manage'=ANY(ps.permissions) OR ps.department IN ('support','product') OR 'support'=ANY(ps.departments) OR 'product'=ANY(ps.departments)))
);
$function$;

CREATE OR REPLACE FUNCTION public.audit_eloogo_support_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','auth'
AS $function$
BEGIN
 IF NEW.assigned_to IS NOT NULL AND (TG_OP='INSERT' OR OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
 AND NOT (public.has_role(NEW.assigned_to,'admin'::public.app_role) OR EXISTS (
  SELECT 1 FROM public.platform_staff ps WHERE ps.user_id=NEW.assigned_to AND ps.active=true
  AND ('support.manage'=ANY(ps.permissions) OR ps.department IN ('support','product')
    OR 'support'=ANY(ps.departments) OR 'product'=ANY(ps.departments))
 )) THEN RAISE EXCEPTION 'assignee_must_be_active_support_staff' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.assigned_to IS NOT NULL THEN
   INSERT INTO public.eloogo_support_assignment_events(conversation_id,tenant_id,actor_id,new_assignee,new_status,event_type)
   VALUES(NEW.id,NEW.tenant_id,auth.uid(),NEW.assigned_to,NEW.status,'assigned');
  END IF;
 ELSIF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to THEN
  INSERT INTO public.eloogo_support_assignment_events(conversation_id,tenant_id,actor_id,previous_assignee,new_assignee,previous_status,new_status,event_type)
  VALUES(NEW.id,NEW.tenant_id,auth.uid(),OLD.assigned_to,NEW.assigned_to,OLD.status,NEW.status,
   CASE WHEN NEW.assigned_to IS NULL THEN 'unassigned' ELSE 'assigned' END);
 ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
  INSERT INTO public.eloogo_support_assignment_events(conversation_id,tenant_id,actor_id,previous_assignee,new_assignee,previous_status,new_status,event_type)
  VALUES(NEW.id,NEW.tenant_id,auth.uid(),OLD.assigned_to,NEW.assigned_to,OLD.status,NEW.status,'status_changed');
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_support_contact_tenants()
RETURNS TABLE(id uuid,name text,slug text,sector text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
BEGIN
 IF NOT public.claim_platform_support() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT t.id,t.name,t.slug,t.sector FROM public.tenants t ORDER BY lower(t.name),t.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.list_support_contact_tenants() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_support_contact_tenants() TO authenticated;

CREATE OR REPLACE FUNCTION public.list_platform_support_agents()
RETURNS TABLE(user_id uuid,display_name text,email text,role text,professional_title text,avatar_url text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','public','auth'
AS $function$
BEGIN
 IF NOT public.claim_platform_support() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 SELECT u.id,
  coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),nullif(split_part(coalesce(u.email,''),'@',1),''),'Agent ElooGo')::text,
  coalesce(u.email,'')::text,
  coalesce(nullif(btrim(s.department),''),CASE WHEN public.has_role(u.id,'admin'::public.app_role) THEN 'admin' ELSE 'support' END)::text,
  coalesce(nullif(btrim(s.email_title),''),(SELECT nullif(btrim(email_default_title),'') FROM public.platform_settings WHERE id=1),'Équipe ElooGo')::text,
  coalesce(nullif(btrim(u.raw_user_meta_data->>'avatar_url'),''),nullif(btrim(u.raw_user_meta_data->>'picture'),''))::text
 FROM auth.users u LEFT JOIN public.platform_staff s ON s.user_id=u.id AND s.active=true
 WHERE public.has_role(u.id,'admin'::public.app_role) OR (s.user_id IS NOT NULL AND
  ('support.manage'=ANY(s.permissions) OR s.department IN ('support','product') OR 'support'=ANY(s.departments) OR 'product'=ANY(s.departments)))
 ORDER BY CASE WHEN s.department='product' THEN 0 WHEN public.has_role(u.id,'admin'::public.app_role) THEN 2 ELSE 1 END,
  coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),u.email,u.id::text);
END;
$function$;

DROP POLICY IF EXISTS platform_notification_preferences_self ON public.platform_notification_preferences;
CREATE POLICY platform_notification_preferences_self ON public.platform_notification_preferences
FOR ALL TO authenticated
USING (user_id=(SELECT auth.uid()) AND public.claim_platform_support())
WITH CHECK (user_id=(SELECT auth.uid()) AND public.claim_platform_support());

DROP POLICY IF EXISTS platform_push_subscriptions_self ON public.platform_push_subscriptions;
CREATE POLICY platform_push_subscriptions_self ON public.platform_push_subscriptions
FOR ALL TO authenticated
USING (user_id=(SELECT auth.uid()) AND public.claim_platform_support())
WITH CHECK (user_id=(SELECT auth.uid()) AND public.claim_platform_support());

CREATE OR REPLACE FUNCTION public.notify_platform_staff_inbox_reply(p_event_key text,p_title text,p_body text,p_action_url text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE v_conversation_id text; v_department text:='support'; v_recipient record; v_recipient_action_url text;
BEGIN
 v_conversation_id:=substring(coalesce(p_action_url,'') from '[?&]emailConversation=([0-9a-f-]{36})');
 IF v_conversation_id IS NULL THEN v_conversation_id:=substring(coalesce(p_action_url,'') from '[?&]conversation=([0-9a-f-]{36})'); END IF;
 IF v_conversation_id IS NOT NULL AND p_event_key='platform.email.reply' THEN
  SELECT department INTO v_department FROM public.platform_customer_email_conversations WHERE id=v_conversation_id::uuid;
 END IF;
 FOR v_recipient IN
  SELECT candidates.user_id,bool_or(candidates.is_admin) AS is_admin FROM (
   SELECT ur.user_id,true AS is_admin FROM public.user_roles ur
    WHERE ur.role::text='admin' AND (coalesce(v_department,'support')<>'security' OR ur.role::text='admin')
   UNION ALL
   SELECT ps.user_id,false AS is_admin FROM public.platform_staff ps
    WHERE ps.active=true AND coalesce(v_department,'support')<>'security'
     AND ('support.manage'=ANY(coalesce(ps.permissions,'{}'::text[])) OR ps.department IN ('support','product')
       OR 'support'=ANY(coalesce(ps.departments,'{}'::text[])) OR 'product'=ANY(coalesce(ps.departments,'{}'::text[])))
  ) candidates LEFT JOIN public.platform_notification_preferences pref ON pref.user_id=candidates.user_id
  WHERE coalesce(pref.in_app_enabled,true) GROUP BY candidates.user_id
 LOOP
  v_recipient_action_url:=p_action_url;
  IF p_event_key='platform.email.reply' AND v_conversation_id IS NOT NULL THEN
   IF v_recipient.is_admin THEN v_recipient_action_url:='/admin?section=outreach&conversation='||v_conversation_id;
   ELSE v_recipient_action_url:='/support?section=emails&emailConversation='||v_conversation_id; END IF;
  END IF;
  INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
  VALUES(v_recipient.user_id,left(p_event_key,120),left(p_title,140),left(p_body,400),v_recipient_action_url);
 END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_platform_contact_reply()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE v_name text; v_topic text; v_recipient record;
BEGIN
 IF NEW.delivery_status<>'received' THEN RETURN NEW; END IF;
 IF NEW.author_id IS NULL AND NEW.resend_email_id IS NOT NULL THEN RETURN NEW; END IF;
 SELECT name,topic INTO v_name,v_topic FROM public.contact_messages WHERE id=NEW.contact_message_id;
 FOR v_recipient IN
  SELECT ur.user_id FROM public.user_roles ur
  LEFT JOIN public.platform_notification_preferences pref ON pref.user_id=ur.user_id
  WHERE ur.role::text='admin' AND coalesce(pref.in_app_enabled,true)
 LOOP
  INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
  VALUES(v_recipient.user_id,'platform.contact.reply','Nouvelle réponse au formulaire de contact',
   left(coalesce(v_name,'Contact')||' · '||coalesce(v_topic,'Demande de contact'),400),
   '/admin?section=contact-forms&contact='||NEW.contact_message_id::text);
 END LOOP;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_eloogo_support_message_recipients()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE v_slug text; v_tenant_name text; v_assigned_to uuid; v_preview text; v_subject text; v_recipient record; v_action_url text;
BEGIN
 SELECT t.slug,t.name INTO v_slug,v_tenant_name FROM public.tenants t WHERE t.id=NEW.tenant_id;
 IF v_slug IS NULL THEN RETURN NEW; END IF;
 v_preview:=public.support_message_preview(NEW.body);
 IF NEW.sender_type='business' THEN
  SELECT c.assigned_to,c.subject INTO v_assigned_to,v_subject FROM public.eloogo_support_conversations c WHERE c.id=NEW.conversation_id AND c.tenant_id=NEW.tenant_id;
  FOR v_recipient IN
   SELECT DISTINCT recipients.user_id FROM (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role='admin'::public.app_role
    UNION
    SELECT ps.user_id FROM public.platform_staff ps WHERE ps.active=true AND
     ('support.manage'=ANY(ps.permissions) OR ps.department IN ('support','product') OR 'support'=ANY(ps.departments) OR 'product'=ANY(ps.departments))
    UNION SELECT v_assigned_to WHERE v_assigned_to IS NOT NULL
   ) recipients
   LEFT JOIN public.platform_notification_preferences pnp ON pnp.user_id=recipients.user_id
   WHERE recipients.user_id IS NOT NULL AND recipients.user_id<>NEW.sender_id AND coalesce(pnp.in_app_enabled,true)=true
  LOOP
   v_action_url:=CASE WHEN EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=v_recipient.user_id AND ur.role='admin'::public.app_role)
    THEN '/admin?section=business-discussions&conversation='||NEW.conversation_id::text
    ELSE '/support?conversation='||NEW.conversation_id::text END;
   BEGIN
    INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
    VALUES(v_recipient.user_id,'support.business_message',
     CASE WHEN v_recipient.user_id=v_assigned_to THEN 'Nouveau message sur votre conversation' ELSE 'Nouveau message d’une entreprise' END,
     left(coalesce(v_tenant_name,'Entreprise')||' : '||coalesce(v_preview,''),400),v_action_url);
   EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ElooGo support notification failed for recipient %, conversation %: %',v_recipient.user_id,NEW.conversation_id,SQLERRM;
   END;
  END LOOP;
 ELSIF NEW.sender_type='eloogo' THEN
  FOR v_recipient IN
   SELECT tm.user_id FROM public.tenant_members tm
   LEFT JOIN public.notification_preferences np ON np.user_id=tm.user_id AND np.tenant_id=tm.tenant_id
   WHERE tm.tenant_id=NEW.tenant_id AND tm.role='owner' AND tm.user_id<>NEW.sender_id AND coalesce(np.in_app_enabled,true)=true
  LOOP
   BEGIN
    INSERT INTO public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
    VALUES(NEW.tenant_id,v_recipient.user_id,'support.owner_reply','Nouvelle réponse du support ElooGo',left(coalesce(v_preview,''),400),
     '/app/'||v_slug||'?supportConversation='||NEW.conversation_id::text,'support',NEW.conversation_id);
   EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ElooGo owner notification failed for recipient %, conversation %: %',v_recipient.user_id,NEW.conversation_id,SQLERRM;
   END;
  END LOOP;
 END IF;
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ElooGo support notification dispatch failed for conversation %: %',NEW.conversation_id,SQLERRM; RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS eloogo_support_assignment_audit ON public.eloogo_support_conversations;
CREATE TRIGGER eloogo_support_assignment_audit
AFTER INSERT OR UPDATE OF assigned_to, status ON public.eloogo_support_conversations
FOR EACH ROW EXECUTE FUNCTION public.audit_eloogo_support_assignment();

CREATE OR REPLACE FUNCTION public.notify_eloogo_support_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE v_tenant_name text; v_subject text; v_actor uuid; v_action_url text;
BEGIN
 IF NEW.assigned_to IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.assigned_to IS NOT DISTINCT FROM NEW.assigned_to THEN RETURN NEW; END IF;
 v_actor:=auth.uid();
 IF v_actor IS NOT NULL AND NEW.assigned_to=v_actor THEN RETURN NEW; END IF;
 SELECT t.name INTO v_tenant_name FROM public.tenants t WHERE t.id=NEW.tenant_id;
 v_subject:=NEW.subject;
 v_action_url:=CASE WHEN EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=NEW.assigned_to AND ur.role='admin'::public.app_role)
  THEN '/admin?section=business-discussions&conversation='||NEW.id::text
  ELSE '/support?conversation='||NEW.id::text END;
 IF coalesce((SELECT pnp.in_app_enabled FROM public.platform_notification_preferences pnp WHERE pnp.user_id=NEW.assigned_to),true) THEN
  INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
  VALUES(NEW.assigned_to,'support.assignment','Une conversation vous a été attribuée',
   left(coalesce(v_tenant_name,'Entreprise')||' · '||coalesce(v_subject,'Nouvelle demande'),400),v_action_url);
 END IF;
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ElooGo support assignment notification failed for conversation %: %',NEW.id,SQLERRM; RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS eloogo_support_assignment_notify ON public.eloogo_support_conversations;
CREATE TRIGGER eloogo_support_assignment_notify AFTER INSERT OR UPDATE OF assigned_to ON public.eloogo_support_conversations
FOR EACH ROW EXECUTE FUNCTION public.notify_eloogo_support_assignment();