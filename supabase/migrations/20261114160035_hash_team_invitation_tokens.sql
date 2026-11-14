-- Store company invitation bearer tokens as one-way SHA-256 hashes.
ALTER TABLE public.invitations ADD COLUMN IF NOT EXISTS token_hash text;
UPDATE public.invitations SET token_hash = encode(extensions.digest(token, 'sha256'), 'hex') WHERE token_hash IS NULL;
ALTER TABLE public.invitations ALTER COLUMN token_hash SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS invitations_token_hash_uidx ON public.invitations(token_hash);
ALTER TABLE public.invitations DROP COLUMN token;

CREATE OR REPLACE FUNCTION public.get_invitation_preview(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE inv record; t record; v_hash text;
BEGIN
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  SELECT * INTO inv FROM public.invitations WHERE token_hash = v_hash AND accepted_at IS NULL;
  IF inv IS NULL THEN RETURN jsonb_build_object('valid', false, 'reason', 'Invitation introuvable ou déjà utilisée.'); END IF;
  IF inv.expires_at <= now() THEN RETURN jsonb_build_object('valid', false, 'reason', 'Cette invitation a expiré.'); END IF;
  SELECT * INTO t FROM public.tenants WHERE id = inv.tenant_id AND status = 'active';
  IF t IS NULL THEN RETURN jsonb_build_object('valid', false, 'reason', 'Entreprise introuvable ou suspendue.'); END IF;
  RETURN jsonb_build_object('valid', true, 'email', inv.email, 'role', inv.role, 'tenant_name', t.name, 'tenant_slug', t.slug, 'tenant_sector', t.sector);
END
$function$;

CREATE OR REPLACE FUNCTION public.accept_invitation(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE inv record; em text; s text; v_hash text;
BEGIN
  SELECT email INTO em FROM auth.users WHERE id = auth.uid();
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  SELECT * INTO inv FROM public.invitations WHERE token_hash = v_hash AND accepted_at IS NULL FOR UPDATE;
  IF auth.uid() IS NULL OR inv IS NULL OR lower(trim(inv.email)) IS DISTINCT FROM lower(trim(em)) OR inv.expires_at <= now()
     OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = inv.tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'invalid_invitation';
  END IF;
  INSERT INTO public.tenant_members(tenant_id,user_id,role) VALUES(inv.tenant_id,auth.uid(),inv.role)
  ON CONFLICT(tenant_id,user_id) DO UPDATE SET role = excluded.role;
  UPDATE public.invitations SET accepted_at = now() WHERE id = inv.id AND accepted_at IS NULL AND expires_at > now();
  IF inv.role = 'driver' THEN
    INSERT INTO public.drivers(tenant_id,name,user_id) VALUES(inv.tenant_id,split_part(em,'@',1),auth.uid()) ON CONFLICT DO NOTHING;
  END IF;
  PERFORM public.write_audit(inv.tenant_id,'member.accepted_invite','tenant_members',jsonb_build_object('email',em,'role',inv.role));
  SELECT slug INTO s FROM public.tenants WHERE id = inv.tenant_id;
  RETURN jsonb_build_object('slug',s);
END
$function$;
