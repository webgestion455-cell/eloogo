CREATE OR REPLACE FUNCTION public.marketplace_admin_moderate_review(p_review uuid, p_status text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NOT public.marketplace_is_staff('marketplace.catalog') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_status NOT IN ('published','hidden','reported') THEN RAISE EXCEPTION 'invalid_review_status'; END IF;
  UPDATE public.marketplace_reviews SET status = p_status WHERE id = p_review;
  IF NOT FOUND THEN RAISE EXCEPTION 'review_not_found'; END IF;
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.marketplace_admin_moderate_review(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketplace_admin_moderate_review(uuid,text) TO authenticated;
