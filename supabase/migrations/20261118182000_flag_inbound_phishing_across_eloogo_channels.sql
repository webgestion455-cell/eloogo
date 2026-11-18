CREATE TABLE IF NOT EXISTS public.platform_security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  severity text NOT NULL DEFAULT 'high',
  status text NOT NULL DEFAULT 'open',
  detection_rule text NOT NULL,
  sender_identity text,
  recipient text,
  subject text,
  body_excerpt text,
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid,
  reviewed_at timestamptz
);
ALTER TABLE public.platform_security_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_security_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.platform_security_events TO service_role;
CREATE OR REPLACE FUNCTION public.flag_inbound_phishing_content()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant_id uuid;
  v_owner_email text;
  v_sender text;
  v_recipient text;
  v_subject text;
  v_body text;
  v_source text := TG_TABLE_NAME;
  v_message_id text := NEW.id::text;
  v_reasons text[] := ARRAY[]::text[];
  v_has_url boolean := false;
  v_has_sensitive boolean := false;
  v_credential_request boolean := false;
  v_urgent boolean := false;
  v_suspicious_link boolean := false;
  v_brand text;
  v_dangerous_attachment boolean := false;
  v_event_id uuid;
  v_action_url text;
BEGIN
  IF TG_TABLE_NAME = 'tenant_customer_email_messages' THEN
    IF NEW.sender_type <> 'customer' THEN RETURN NEW; END IF;
    v_tenant_id := NEW.tenant_id;
    SELECT coalesce(c.customer_name,'Client') || ' <' || coalesce(c.customer_email,'') || '>', c.customer_email, c.subject, t.email
      INTO v_sender, v_recipient, v_subject, v_owner_email
    FROM public.tenant_customer_email_conversations c
    JOIN public.tenants t ON t.id = c.tenant_id
    WHERE c.id = NEW.conversation_id;
    v_body := coalesce(NEW.body_text,'') || E'\n' || coalesce(NEW.body_html,'') || E'\n' || coalesce(to_jsonb(NEW)->>'attachments','');
  ELSIF TG_TABLE_NAME = 'tenant_messages' THEN
    IF NEW.sender_type <> 'visitor' THEN RETURN NEW; END IF;
    v_tenant_id := NEW.tenant_id;
    SELECT t.email INTO v_owner_email FROM public.tenants t WHERE t.id = NEW.tenant_id;
    SELECT coalesce(v.display_name,'Visiteur') || coalesce(' <' || nullif(v.contact_email,'') || '>',''), v.contact_email, c.title
      INTO v_sender, v_recipient, v_subject
    FROM public.tenant_conversations c
    LEFT JOIN public.tenant_chat_visitors v ON v.id = NEW.visitor_id
    WHERE c.id = NEW.conversation_id;
    v_body := coalesce(NEW.body,'');
  ELSIF TG_TABLE_NAME = 'contact_messages' THEN
    v_sender := coalesce(NEW.name,'Visiteur') || ' <' || coalesce(NEW.email,'') || '>';
    v_recipient := 'contact@eloogo.app';
    v_subject := coalesce(NEW.topic,'Formulaire de contact');
    v_body := coalesce(NEW.message,'');
  ELSIF TG_TABLE_NAME = 'eloogo_public_support_messages' THEN
    IF NEW.sender_type <> 'visitor' THEN RETURN NEW; END IF;
    SELECT coalesce(c.visitor_name,'Visiteur') || coalesce(' <' || nullif(c.visitor_email,'') || '>',''), c.visitor_email, c.subject
      INTO v_sender, v_recipient, v_subject
    FROM public.eloogo_public_support_conversations c
    WHERE c.id = NEW.conversation_id;
    v_body := coalesce(NEW.body,'');
  ELSE
    RETURN NEW;
  END IF;

  v_body := left(coalesce(v_body,''), 48000);
  v_has_url := v_body ~* '(https?://|www\.)';
  v_has_sensitive := v_body ~* '(mot[[:space:]]+de[[:space:]]+passe|password|otp|pin|cvv|cryptogramme|seed[[:space:]]+phrase|phrase[[:space:]]+de[[:space:]]+récupération|clé[[:space:]]+privée|numéro[[:space:]]+de[[:space:]]+carte|identifiants)';
  v_credential_request := v_body ~* '(communiqu(ez|er)|envoy(ez|er)|transmett(ez|re)|saisissez|indiquez|confirmez|verify|provide|send|enter|share).{0,120}(mot[[:space:]]+de[[:space:]]+passe|password|code[[:space:]]+(otp|de[[:space:]]+vérification)|otp|pin|cvv|cryptogramme|numéro[[:space:]]+de[[:space:]]+carte|seed[[:space:]]+phrase|phrase[[:space:]]+de[[:space:]]+récupération|clé[[:space:]]+privée)';
  v_urgent := v_body ~* '(urgent|immédiatement|dernière[[:space:]]+chance|sous[[:space:]]+24[[:space:]]*h|compte[[:space:]]+(bloqué|suspendu)|action[[:space:]]+requise|verify[[:space:]]+now|act[[:space:]]+now|final[[:space:]]+warning|unusual[[:space:]]+activity)';
  v_suspicious_link := v_body ~* '(bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rb\.gy|ow\.ly|shorturl\.at|rebrand\.ly|lnkd\.in|xn--|https?://[0-9]{1,3}(\.[0-9]{1,3}){3})';
  v_dangerous_attachment := coalesce(to_jsonb(NEW)->>'attachments','') ~* '\.(exe|scr|com|bat|cmd|ps1|vbs|vbe|js|jse|hta|msi|msp|jar|apk|dmg|iso|lnk|reg|docm|xlsm|pptm|chm)';

  v_brand := CASE
    WHEN v_body ~* '\mBNP[[:space:]]*Paribas\M' THEN 'BNP Paribas'
    WHEN v_body ~* '\mPay[[:space:]]*Pal\M' THEN 'PayPal'
    WHEN v_body ~* '\m(Société[[:space:]]+Générale|Societe[[:space:]]+Generale|Socgen)\M' THEN 'Société Générale'
    WHEN v_body ~* '\mEcobank\M' THEN 'Ecobank'
    WHEN v_body ~* '\mUBA\M' THEN 'UBA'
    WHEN v_body ~* '\mWestern[[:space:]]+Union\M' THEN 'Western Union'
    WHEN v_body ~* '\mMoneyGram\M' THEN 'MoneyGram'
    WHEN v_body ~* '\mMTN\M' THEN 'MTN'
    WHEN v_body ~* '\mMoov([[:space:]]+Africa)?\M' THEN 'Moov'
    WHEN v_body ~* '\mCeltiis\M' THEN 'Celtiis'
    WHEN v_body ~* '\mOrange[[:space:]]+(Money|Bank|Finance)\M' THEN 'Orange'
    WHEN v_body ~* '\mCoris[[:space:]]+Bank\M' THEN 'Coris Bank'
    WHEN v_body ~* '\mDHL\M' THEN 'DHL'
    WHEN v_body ~* '\mFedEx\M' THEN 'FedEx'
    WHEN v_body ~* '\mAmazon\M' THEN 'Amazon'
    WHEN v_body ~* '\mGoogle\M' THEN 'Google'
    WHEN v_body ~* '\mMicrosoft\M' THEN 'Microsoft'
    WHEN v_body ~* '\mApple\M' THEN 'Apple'
    ELSE NULL
  END;

  IF v_credential_request AND (v_has_url OR v_urgent) THEN
    v_reasons := array_append(v_reasons,'Demande de mot de passe, code OTP, PIN ou donnée bancaire associée à un lien ou à une pression urgente.');
  END IF;
  IF v_suspicious_link AND (v_has_sensitive OR v_urgent) THEN
    v_reasons := array_append(v_reasons,'Lien raccourci, domaine IDN ou adresse IP associé à des données sensibles ou à une urgence.');
  END IF;
  IF v_brand IS NOT NULL AND v_body ~* '(support|service[[:space:]]+client|customer[[:space:]]+service|security|sécurité|officiel|official|vérification|verify|compte[[:space:]]+(bloqué|suspendu))' THEN
    v_reasons := array_append(v_reasons,'Usurpation possible d’une marque tierce dans un message de support, sécurité ou vérification de compte.');
  END IF;
  IF v_dangerous_attachment THEN
    v_reasons := array_append(v_reasons,'Pièce jointe exécutable ou active potentiellement dangereuse.');
  END IF;
  IF cardinality(v_reasons) = 0 THEN RETURN NEW; END IF;

  IF v_tenant_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.tenant_email_security_cases c
      WHERE c.tenant_id = v_tenant_id
        AND c.detection_rule IN ('inbound_email_phishing','inbound_chat_phishing')
        AND c.evidence->>'source_message_id' = v_message_id
    ) THEN RETURN NEW; END IF;

    SELECT CASE
      WHEN TG_TABLE_NAME = 'tenant_customer_email_messages' THEN '/app/' || t.slug || '/customer-email?conversation=' || NEW.conversation_id::text
      ELSE '/app/' || t.slug || '/messages'
    END INTO v_action_url
    FROM public.tenants t WHERE t.id = v_tenant_id;

    INSERT INTO public.tenant_email_security_cases (
      tenant_id, created_by, owner_email, severity, status, detection_rule,
      reasons, sender_identity, recipient, subject, body_excerpt, evidence
    ) VALUES (
      v_tenant_id, NULL, v_owner_email, 'high', 'open',
      CASE WHEN TG_TABLE_NAME = 'tenant_customer_email_messages' THEN 'inbound_email_phishing' ELSE 'inbound_chat_phishing' END,
      to_jsonb(v_reasons), v_sender, v_recipient, v_subject, left(v_body,4000),
      jsonb_build_object('source',v_source,'source_message_id',v_message_id,'brand',v_brand,'detected_at',now())
    ) RETURNING id INTO v_event_id;

    INSERT INTO public.notifications (tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
    SELECT v_tenant_id, recipients.user_id, 'security.inbound_phishing_detected',
      'Message suspect détecté',
      'Un message reçu contient des signes possibles de phishing. Consultez le dossier de sécurité avant de cliquer sur un lien ou d’ouvrir une pièce jointe.',
      v_action_url, 'tenant_email_security_case', v_event_id
    FROM (
      SELECT created_by AS user_id FROM public.tenants WHERE id = v_tenant_id
      UNION
      SELECT user_id FROM public.tenant_members WHERE tenant_id = v_tenant_id
    ) recipients
    WHERE recipients.user_id IS NOT NULL;

    INSERT INTO public.platform_notifications (user_id,event_key,title,body,action_url)
    SELECT ur.user_id,'tenant_inbound_phishing_detected',
      'Alerte phishing sur un espace',
      'Un message entrant présente des signaux de phishing. Consultez le dossier de sécurité de l’espace concerné.',
      '/admin'
    FROM public.user_roles ur WHERE ur.role='admin';
  ELSE
    INSERT INTO public.platform_security_events (
      source,severity,status,detection_rule,sender_identity,recipient,subject,body_excerpt,reasons,evidence
    ) VALUES (
      v_source,'high','open','public_inbound_phishing',v_sender,v_recipient,v_subject,left(v_body,4000),
      to_jsonb(v_reasons),jsonb_build_object('source_message_id',v_message_id,'brand',v_brand,'detected_at',now())
    ) RETURNING id INTO v_event_id;

    INSERT INTO public.platform_notifications (user_id,event_key,title,body,action_url)
    SELECT ur.user_id,'platform_public_phishing_detected',
      'Soumission publique suspecte',
      'Une soumission publique contient des signes possibles de phishing. Consultez la boîte de réception et les alertes de sécurité.',
      '/admin'
    FROM public.user_roles ur WHERE ur.role='admin';
  END IF;
  RETURN NEW;
END;
$function$
;

REVOKE ALL ON FUNCTION public.flag_inbound_phishing_content() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_flag_inbound_phishing_tenant_email ON public.tenant_customer_email_messages;
CREATE TRIGGER trg_flag_inbound_phishing_tenant_email AFTER INSERT ON public.tenant_customer_email_messages FOR EACH ROW EXECUTE FUNCTION public.flag_inbound_phishing_content();
DROP TRIGGER IF EXISTS trg_flag_inbound_phishing_tenant_chat ON public.tenant_messages;
CREATE TRIGGER trg_flag_inbound_phishing_tenant_chat AFTER INSERT ON public.tenant_messages FOR EACH ROW EXECUTE FUNCTION public.flag_inbound_phishing_content();
DROP TRIGGER IF EXISTS trg_flag_inbound_phishing_contact ON public.contact_messages;
CREATE TRIGGER trg_flag_inbound_phishing_contact AFTER INSERT ON public.contact_messages FOR EACH ROW EXECUTE FUNCTION public.flag_inbound_phishing_content();
DROP TRIGGER IF EXISTS trg_flag_inbound_phishing_public_support ON public.eloogo_public_support_messages;
CREATE TRIGGER trg_flag_inbound_phishing_public_support AFTER INSERT ON public.eloogo_public_support_messages FOR EACH ROW EXECUTE FUNCTION public.flag_inbound_phishing_content();
