CREATE OR REPLACE FUNCTION public.flag_protected_brand_tenant_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  matched_brand text;
  new_case_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.name IS NOT DISTINCT FROM NEW.name THEN
    RETURN NEW;
  END IF;

  matched_brand := CASE
    WHEN NEW.name ~* '\mBNP[[:space:]]*Paribas\M' THEN 'BNP Paribas'
    WHEN NEW.name ~* '\mPay[[:space:]]*Pal\M' THEN 'PayPal'
    WHEN NEW.name ~* '\m(Société[[:space:]]+Générale|Societe[[:space:]]+Generale|Socgen)\M' THEN 'Société Générale'
    WHEN NEW.name ~* '\mEcobank\M' THEN 'Ecobank'
    WHEN NEW.name ~* '\mUBA\M' THEN 'UBA'
    WHEN NEW.name ~* '\mWestern[[:space:]]+Union\M' THEN 'Western Union'
    WHEN NEW.name ~* '\mMoneyGram\M' THEN 'MoneyGram'
    WHEN NEW.name ~* '\mMTN\M' THEN 'MTN'
    WHEN NEW.name ~* '\mMoov([[:space:]]+Africa)?\M' THEN 'Moov'
    WHEN NEW.name ~* '\mOrange[[:space:]]+(Money|Bank|Finance)\M' THEN 'Orange'
    WHEN NEW.name ~* '\mDHL\M' THEN 'DHL'
    WHEN NEW.name ~* '\mFedEx\M' THEN 'FedEx'
    WHEN NEW.name ~* '\mAmazon\M' THEN 'Amazon'
    WHEN NEW.name ~* '\mGoogle\M' THEN 'Google'
    WHEN NEW.name ~* '\mMicrosoft\M' THEN 'Microsoft'
    WHEN NEW.name ~* '\mApple\M' THEN 'Apple'
    ELSE NULL
  END;

  IF matched_brand IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tenant_email_security_cases
    WHERE tenant_id = NEW.id
      AND detection_rule = 'protected_brand_workspace_identity'
      AND status IN ('open', 'under_review', 'awaiting_information')
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.tenant_email_security_cases (
    tenant_id, created_by, owner_email, severity, status, detection_rule,
    reasons, sender_identity, recipient, subject, body_excerpt, evidence
  ) VALUES (
    NEW.id, NEW.created_by, NEW.email, 'high', 'awaiting_information',
    'protected_brand_workspace_identity',
    jsonb_build_array(
      'Le nom de l’espace correspond à une marque tierce protégée.',
      'Une vérification de l’autorisation d’utiliser cette identité est nécessaire avant tout envoi d’e-mail client.'
    ),
    NEW.name, NEW.email, 'Vérification de l’identité de votre entreprise',
    'Le nom de cet espace ressemble à une marque tierce protégée. Les envois d’e-mails clients restent suspendus pendant la vérification par ElooGo.',
    jsonb_build_object(
      'source', 'tenant_identity_registration',
      'brand', matched_brand,
      'sector', NEW.sector,
      'detected_at', now()
    )
  ) RETURNING id INTO new_case_id;

  INSERT INTO public.tenant_email_security_controls (
    tenant_id, status, reason, updated_at, updated_by
  ) VALUES (
    NEW.id, 'restricted',
    'Vérification de l’identité requise : marque tierce détectée dans le nom de l’espace.',
    now(), NEW.created_by
  )
  ON CONFLICT (tenant_id) DO UPDATE SET
    status = 'restricted',
    reason = EXCLUDED.reason,
    updated_at = now(),
    updated_by = NEW.created_by;

  INSERT INTO public.notifications (
    tenant_id, user_id, recipient_email, recipient_name, event_key,
    title, body, action_url, entity_type, entity_id
  ) VALUES (
    NEW.id, NEW.created_by, NEW.email, NEW.name,
    'tenant_email_security_identity_review',
    'Vérification de l’identité de votre espace',
    'Les envois d’e-mails clients sont temporairement suspendus, car le nom de votre espace ressemble à une marque tierce protégée. Contactez l’équipe ElooGo depuis votre espace pour fournir les justificatifs nécessaires.',
    '/app/dashboard', 'tenant_email_security_case', new_case_id
  );

  INSERT INTO public.platform_notifications (user_id, event_key, title, body, action_url)
  SELECT ur.user_id, 'tenant_email_security_case_opened',
    'Vérification d’identité requise',
    'Un nouvel espace utilise un nom correspondant à une marque protégée. Vérifiez les justificatifs avant d’autoriser les e-mails clients.',
    '/admin'
  FROM public.user_roles ur
  WHERE ur.role = 'admin';

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.flag_protected_brand_tenant_identity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_flag_protected_brand_tenant_identity ON public.tenants;
CREATE TRIGGER trg_flag_protected_brand_tenant_identity
AFTER INSERT OR UPDATE OF name ON public.tenants
FOR EACH ROW
EXECUTE FUNCTION public.flag_protected_brand_tenant_identity();
