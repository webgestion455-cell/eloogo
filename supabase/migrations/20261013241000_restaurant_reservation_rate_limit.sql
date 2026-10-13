-- Limit repeated public restaurant booking attempts per normalized phone number.
CREATE TABLE IF NOT EXISTS public.restaurant_reservation_rate_limits (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  phone_hash text NOT NULL,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, phone_hash)
);

ALTER TABLE public.restaurant_reservation_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.restaurant_reservation_rate_limits FROM anon, authenticated;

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
  v_phone_digits text;
  v_phone_hash text;
  v_requests integer;
BEGIN
  SELECT * INTO t
    FROM public.tenants
   WHERE slug = lower(trim(coalesce(p_slug, '')))
     AND status = 'active';

  IF NOT FOUND OR t.sector IS DISTINCT FROM 'restaurant' THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  v_phone_digits := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  IF length(trim(coalesce(p_name, ''))) < 2
     OR length(v_phone_digits) < 6
     OR p_party IS NULL OR p_party < 1 OR p_party > 50
     OR p_starts IS NULL THEN
    RAISE EXCEPTION 'invalid';
  END IF;

  IF p_starts < now() THEN
    RAISE EXCEPTION 'past_date';
  END IF;

  cap := greatest(1, least(500, coalesce(nullif(t.settings->>'capacity', '')::integer, 40)));

  -- Serialize capacity and per-phone checks under one tenant lock.
  PERFORM pg_advisory_xact_lock(hashtextextended(t.id::text || ':restaurant-reservations', 0));

  v_phone_hash := md5(v_phone_digits);
  INSERT INTO public.restaurant_reservation_rate_limits AS rl
    (tenant_id, phone_hash, window_started_at, request_count)
  VALUES (t.id, v_phone_hash, now(), 1)
  ON CONFLICT (tenant_id, phone_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN rl.window_started_at < now() - interval '15 minutes' THEN now()
          ELSE rl.window_started_at
        END,
        request_count = CASE
          WHEN rl.window_started_at < now() - interval '15 minutes' THEN 1
          ELSE rl.request_count + 1
        END
  RETURNING request_count INTO v_requests;

  IF v_requests > 5 THEN
    RETURN jsonb_build_object('error', 'rate_limited');
  END IF;

  SELECT coalesce(sum(party_size), 0)::integer
    INTO booked
    FROM public.reservations
   WHERE tenant_id = t.id
     AND status IN ('pending', 'confirmed', 'seated')
     AND starts_at < p_starts + interval '2 hours'
     AND starts_at + interval '2 hours' > p_starts;

  IF booked + p_party > cap THEN
    RETURN jsonb_build_object('error', 'full');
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
