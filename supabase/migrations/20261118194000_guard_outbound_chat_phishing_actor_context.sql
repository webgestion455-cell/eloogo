-- Ensure only a genuine tenant member message can be security-blocked by the moderation trigger.
-- Prevent the outgoing chat row from being created when a high-confidence phishing signal is detected.
-- Inspect and block high-confidence phishing in outgoing tenant live-chat messages.
CREATE OR REPLACE FUNCTION public.block_outbound_chat_phishing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_body text := left(coalesce(NEW.body,''),48000);
  v_sender text;
  v_recipient text;
  v_subject text;
  v_owner_email text;
  v_owner_id uuid;
  v_slug text;
  v_brand text;
  v_has_url boolean := false;
  v_has_sensitive boolean := false;
  v_credential_request boolean := false;
  v_urgent boolean := false;
  v_suspicious_link boolean := false;
  v_dangerous_attachment boolean := false;
  v_reasons text[] := ARRAY[]::text[];
  v_case_id uuid;
  v_action_url text;
BEGIN
  IF NEW.sender_type <> 'member' OR NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL AND NEW.sender_id IS DISTINCT FROM auth.uid() THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members m
    WHERE m.tenant_id=NEW.tenant_id AND m.user_id=NEW.sender_id
  ) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_conversations c
    WHERE c.id=NEW.conversation_id AND c.tenant_id=NEW.tenant_id AND c.visitor_id IS NOT NULL
  ) THEN
    RETURN NEW;
  END IF;

  SELECT t.email,t.created_by,t.slug
    INTO v_owner_email,v_owner_id,v_slug
  FROM public.tenants t WHERE t.id=NEW.tenant_id;

  SELECT
    coalesce(tm.display_name,'Membre de l’équipe') || coalesce(' <' || nullif(u.email,'') || '>',''),
    coalesce(v.display_name,'Visiteur') || coalesce(' <' || nullif(v.contact_email,'') || '>',''),
    c.title
  INTO v_sender,v_recipient,v_subject
  FROM public.tenant_conversations c
  LEFT JOIN public.tenant_chat_visitors v ON v.id=c.visitor_id
  LEFT JOIN public.tenant_members tm ON tm.tenant_id=c.tenant_id AND tm.user_id=NEW.sender_id
  LEFT JOIN auth.users u ON u.id=NEW.sender_id
  WHERE c.id=NEW.conversation_id AND c.tenant_id=NEW.tenant_id;

  v_has_url := v_body ~* '(https?://|www\.)';
  v_has_sensitive := v_body ~* '(mot[[:space:]]+de[[:space:]]+passe|password|otp|pin|cvv|cryptogramme|seed[[:space:]]+phrase|phrase[[:space:]]+de[[:space:]]+récupération|clé[[:space:]]+privée|numéro[[:space:]]+de[[:space:]]+carte|identifiants)';
  v_credential_request := v_body ~* '(communiqu(ez|er)|envoy(ez|er)|transmett(ez|re)|saisissez|indiquez|confirmez|verify|provide|send|enter|share).{0,120}(mot[[:space:]]+de[[:space:]]+passe|password|code[[:space:]]+(otp|de[[:space:]]+vérification)|otp|pin|cvv|cryptogramme|numéro[[:space:]]+de[[:space:]]+carte|seed[[:space:]]+phrase|phrase[[:space:]]+de[[:space:]]+récupération|clé[[:space:]]+privée)';
  v_urgent := v_body ~* '(urgent|immédiatement|dernière[[:space:]]+chance|sous[[:space:]]+24[[:space:]]*h|compte[[:space:]]+(bloqué|suspendu)|action[[:space:]]+requise|verify[[:space:]]+now|act[[:space:]]+now|final[[:space:]]+warning|unusual[[:space:]]+activity)';
  v_suspicious_link := v_body ~* '(bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rb\.gy|ow\.ly|shorturl\.at|rebrand\.ly|lnkd\.in|xn--|https?://[0-9]{1,3}(\.[0-9]{1,3}){3})';
  v_dangerous_attachment := v_body ~* '\.(exe|scr|com|bat|cmd|ps1|vbs|vbe|js|jse|hta|msi|msp|jar|apk|dmg|iso|lnk|reg|docm|xlsm|pptm|chm)';

  SELECT b.name INTO v_brand
  FROM (VALUES
    ('BNP Paribas','\mBNP[[:space:]]*Paribas\M'),
    ('PayPal','\mPay[[:space:]]*Pal\M'),
    ('Société Générale','\m(Société[[:space:]]+Générale|Societe[[:space:]]+Generale|Socgen)\M'),
    ('Ecobank','\mEcobank\M'),
    ('UBA','\mUBA\M'),
    ('Western Union','\mWestern[[:space:]]+Union\M'),
    ('MoneyGram','\mMoneyGram\M'),
    ('MTN','\mMTN\M'),
    ('Moov','\mMoov([[:space:]]+Africa)?\M'),
    ('Celtiis','\mCeltiis\M'),
    ('Orange','\mOrange[[:space:]]+(Money|Bank|Finance)\M'),
    ('Coris Bank','\mCoris[[:space:]]+Bank\M'),
    ('DHL','\mDHL\M'),
    ('FedEx','\mFedEx\M'),
    ('Amazon','\mAmazon\M'),
    ('Google','\mGoogle\M'),
    ('Microsoft','\mMicrosoft\M'),
    ('Apple','\mApple\M')
  ) AS b(name,pattern)
  WHERE v_body ~* b.pattern
    AND NOT EXISTS (
      SELECT 1 FROM public.platform_brand_authorization_requests a
      WHERE a.tenant_id=NEW.tenant_id
        AND lower(a.brand_name)=lower(b.name)
        AND a.status='approved'
    )
  ORDER BY length(b.name) DESC
  LIMIT 1;

  IF v_credential_request THEN
    v_reasons := array_append(v_reasons,'Demande de mot de passe, code OTP, PIN ou donnée bancaire.');
  END IF;
  IF v_suspicious_link AND (v_has_sensitive OR v_urgent) THEN
    v_reasons := array_append(v_reasons,'Lien raccourci, domaine IDN ou adresse IP associé à des données sensibles ou à une urgence.');
  END IF;
  IF v_brand IS NOT NULL
     AND v_body ~* '(support|service[[:space:]]+client|customer[[:space:]]+service|security|sécurité|officiel|official|vérification|verify|compte[[:space:]]+(bloqué|suspendu))'
     AND (v_credential_request OR (v_suspicious_link AND (v_has_sensitive OR v_urgent)) OR (v_urgent AND v_has_url)) THEN
    v_reasons := array_append(v_reasons,'Usurpation possible d’une marque tierce dans un message de support, sécurité ou vérification.');
  END IF;
  IF v_dangerous_attachment THEN
    v_reasons := array_append(v_reasons,'Nom de pièce jointe exécutable ou active potentiellement dangereux.');
  END IF;

  IF cardinality(v_reasons)=0 THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tenant_email_security_cases c
    WHERE c.tenant_id=NEW.tenant_id
      AND c.detection_rule='outbound_chat_phishing'
      AND c.evidence->>'source_message_id'=NEW.id::text
  ) THEN
    RETURN NULL;
  END IF;

  v_action_url := '/app/' || coalesce(v_slug,'') || '/support';

  INSERT INTO public.tenant_email_security_cases (
    tenant_id,created_by,owner_email,severity,status,detection_rule,reasons,
    sender_identity,recipient,subject,body_excerpt,evidence
  ) VALUES (
    NEW.tenant_id,NEW.sender_id,v_owner_email,'high','open','outbound_chat_phishing',
    to_jsonb(v_reasons),v_sender,v_recipient,v_subject,left(v_body,4000),
    jsonb_build_object('source','tenant_messages','direction','outbound','source_message_id',NEW.id::text,'brand',v_brand,'detected_at',now())
  ) RETURNING id INTO v_case_id;

  INSERT INTO public.notifications (tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
  SELECT NEW.tenant_id,recipients.user_id,'security.outbound_phishing_blocked',
    'Message bloqué par la protection anti-phishing',
    'Un message sortant a été masqué avant sa diffusion car il présente plusieurs signaux de phishing. Consultez le dossier et demandez un réexamen si nécessaire.',
    v_action_url,'tenant_email_security_case',v_case_id
  FROM (
    SELECT v_owner_id AS user_id
    UNION
    SELECT NEW.sender_id
  ) recipients
  WHERE recipients.user_id IS NOT NULL;

  INSERT INTO public.platform_notifications (user_id,event_key,title,body,action_url)
  SELECT recipients.user_id,'tenant_outbound_chat_phishing_detected',
    'Message sortant bloqué pour suspicion de phishing',
    'Un message d’un espace entreprise a été masqué avant diffusion. Le dossier est disponible dans le centre anti-phishing.',
    '/support'
  FROM (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role='admin'
    UNION
    SELECT ps.user_id FROM public.platform_staff ps
    WHERE ps.active=true AND (ps.department IN ('support','product') OR ps.departments && ARRAY['support','product']::text[] OR ps.permissions @> ARRAY['support.manage']::text[])
  ) recipients
  WHERE recipients.user_id IS NOT NULL;

  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_block_outbound_chat_phishing ON public.tenant_messages;
CREATE TRIGGER trg_block_outbound_chat_phishing
BEFORE INSERT ON public.tenant_messages
FOR EACH ROW EXECUTE FUNCTION public.block_outbound_chat_phishing();
