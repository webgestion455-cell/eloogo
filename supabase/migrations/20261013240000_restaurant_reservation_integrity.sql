-- Restaurant reservation integrity: serialize booking requests and enforce real 2-hour slot overlap.
CREATE OR REPLACE FUNCTION public.create_reservation(
  p_slug text,
  p_name text,
  p_phone text,
  p_email text,
  p_party integer,
  p_starts timestamp with time zone,
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  booked integer;
  cap integer;
  rid uuid;
BEGIN
  SELECT * INTO t
    FROM public.tenants
   WHERE slug = lower(trim(coalesce(p_slug, '')))
     AND status = 'active';

  IF NOT FOUND OR t.sector IS DISTINCT FROM 'restaurant' THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  IF length(trim(coalesce(p_name, ''))) < 2
     OR length(trim(coalesce(p_phone, ''))) < 6
     OR p_party IS NULL OR p_party < 1 OR p_party > 50
     OR p_starts IS NULL THEN
    RAISE EXCEPTION 'invalid';
  END IF;

  IF p_starts < now() THEN
    RAISE EXCEPTION 'past_date';
  END IF;

  cap := greatest(1, least(500, coalesce(nullif(t.settings->>'capacity', '')::integer, 40)));

  -- Serialize capacity checks so concurrent requests cannot overbook the same restaurant.
  PERFORM pg_advisory_xact_lock(hashtextextended(t.id::text || ':restaurant-reservations', 0));

  -- A reservation occupies two hours; only overlapping reservations count toward capacity.
  SELECT coalesce(sum(party_size), 0)::integer
    INTO booked
    FROM public.reservations
   WHERE tenant_id = t.id
     AND status IN ('pending', 'confirmed', 'seated')
     AND starts_at < p_starts + interval '2 hours'
     AND starts_at + interval '2 hours' > p_starts;

  IF booked + p_party > cap THEN
    RAISE EXCEPTION 'full';
  END IF;

  INSERT INTO public.reservations (
    tenant_id, customer_name, phone, email, party_size, starts_at, notes
  )
  VALUES (
    t.id,
    trim(p_name),
    trim(p_phone),
    nullif(trim(coalesce(p_email, '')), ''),
    p_party,
    p_starts,
    nullif(trim(coalesce(p_notes, '')), '')
  )
  RETURNING id INTO rid;

  RETURN jsonb_build_object('id', rid);
END
$function$;
