CREATE OR REPLACE FUNCTION public.notify_security_team_of_phishing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_key text; v_title text; v_body text;
BEGIN
 IF TG_TABLE_NAME='tenant_email_security_cases' THEN
  v_key:='tenant_inbound_phishing_detected';v_title:='Nouveau dossier phishing à examiner';
  v_body:='Un signalement lié à un espace entreprise nécessite une analyse. Consultez le Centre de sécurité ElooGo.';
 ELSE
  v_key:='platform_public_phishing_detected';v_title:='Nouvelle alerte de sécurité publique';
  v_body:='Un signalement public présente des signaux de phishing. Consultez le Centre de sécurité ElooGo.';
 END IF;
 INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
 SELECT s.user_id,v_key,v_title,v_body,'/support?section=security'
 FROM public.platform_staff s WHERE s.active=true
  AND ('security.manage'=ANY(s.permissions) OR 'compliance.manage'=ANY(s.permissions))
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.notify_security_team_of_phishing() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS notify_security_team_on_tenant_phishing ON public.tenant_email_security_cases;
CREATE TRIGGER notify_security_team_on_tenant_phishing AFTER INSERT ON public.tenant_email_security_cases FOR EACH ROW EXECUTE FUNCTION public.notify_security_team_of_phishing();
DROP TRIGGER IF EXISTS notify_security_team_on_public_phishing ON public.platform_security_events;
CREATE TRIGGER notify_security_team_on_public_phishing AFTER INSERT ON public.platform_security_events FOR EACH ROW EXECUTE FUNCTION public.notify_security_team_of_phishing();