CREATE TABLE IF NOT EXISTS public.marketplace_buyer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Domicile',
  recipient_name text NOT NULL,
  phone text NOT NULL,
  address text NOT NULL,
  city text NOT NULL,
  country text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marketplace_buyer_addresses_label_length CHECK (length(trim(label)) BETWEEN 1 AND 50),
  CONSTRAINT marketplace_buyer_addresses_name_length CHECK (length(trim(recipient_name)) BETWEEN 2 AND 120),
  CONSTRAINT marketplace_buyer_addresses_phone_length CHECK (length(trim(phone)) BETWEEN 6 AND 30),
  CONSTRAINT marketplace_buyer_addresses_address_length CHECK (length(trim(address)) BETWEEN 3 AND 300),
  CONSTRAINT marketplace_buyer_addresses_city_length CHECK (length(trim(city)) BETWEEN 2 AND 100),
  CONSTRAINT marketplace_buyer_addresses_country_length CHECK (length(trim(country)) BETWEEN 2 AND 100)
);

CREATE INDEX IF NOT EXISTS marketplace_buyer_addresses_user_idx
  ON public.marketplace_buyer_addresses(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_buyer_addresses_one_default_idx
  ON public.marketplace_buyer_addresses(user_id) WHERE is_default = true;

ALTER TABLE public.marketplace_buyer_addresses ENABLE ROW LEVEL SECURITY;

CREATE POLICY marketplace_buyer_addresses_owner_select
ON public.marketplace_buyer_addresses FOR SELECT TO authenticated
USING (user_id = auth.uid());

CREATE POLICY marketplace_buyer_addresses_owner_insert
ON public.marketplace_buyer_addresses FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY marketplace_buyer_addresses_owner_update
ON public.marketplace_buyer_addresses FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY marketplace_buyer_addresses_owner_delete
ON public.marketplace_buyer_addresses FOR DELETE TO authenticated
USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.marketplace_buyer_set_default_address(p_address uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.marketplace_buyer_addresses
    WHERE id = p_address AND user_id = auth.uid()
  ) THEN RAISE EXCEPTION 'address_not_found'; END IF;
  UPDATE public.marketplace_buyer_addresses
  SET is_default = false, updated_at = now()
  WHERE user_id = auth.uid() AND is_default = true;
  UPDATE public.marketplace_buyer_addresses
  SET is_default = true, updated_at = now()
  WHERE id = p_address AND user_id = auth.uid();
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.marketplace_buyer_set_default_address(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketplace_buyer_set_default_address(uuid) TO authenticated;
