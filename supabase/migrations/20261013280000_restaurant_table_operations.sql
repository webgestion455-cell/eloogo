-- Restaurant table state, capacity and reservation conflict integrity.
ALTER TABLE public.dining_tables
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'available'
  CHECK (status IN ('available', 'occupied', 'reserved', 'cleaning', 'out_of_service'));

CREATE OR REPLACE FUNCTION public.validate_restaurant_table_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
  v_seats integer;
  v_status text;
  v_conflict boolean;
BEGIN
  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector IS DISTINCT FROM 'restaurant' OR NEW.table_id IS NULL
     OR NEW.status NOT IN ('pending', 'confirmed', 'seated') THEN
    RETURN NEW;
  END IF;

  SELECT seats, status INTO v_seats, v_status
    FROM public.dining_tables
   WHERE id = NEW.table_id AND tenant_id = NEW.tenant_id
   FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'restaurant_table_not_found'; END IF;
  IF v_seats < NEW.party_size THEN RAISE EXCEPTION 'restaurant_table_capacity_exceeded'; END IF;
  IF v_status IN ('cleaning', 'out_of_service') THEN RAISE EXCEPTION 'restaurant_table_unavailable'; END IF;
  IF v_status = 'occupied' AND NOT (TG_OP = 'UPDATE' AND OLD.table_id = NEW.table_id AND OLD.status = 'seated') THEN
    RAISE EXCEPTION 'restaurant_table_unavailable';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':restaurant-table:' || NEW.table_id::text, 0));
  SELECT EXISTS (
    SELECT 1 FROM public.reservations r
     WHERE r.tenant_id = NEW.tenant_id
       AND r.table_id = NEW.table_id
       AND r.id <> NEW.id
       AND r.status IN ('pending', 'confirmed', 'seated')
       AND r.starts_at < NEW.starts_at + interval '2 hours'
       AND r.starts_at + interval '2 hours' > NEW.starts_at
  ) INTO v_conflict;

  IF v_conflict THEN RAISE EXCEPTION 'restaurant_table_conflict'; END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.refresh_restaurant_table_status(
  p_tenant uuid,
  p_table uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_current text;
  v_next text;
BEGIN
  IF p_table IS NULL THEN RETURN; END IF;
  SELECT status INTO v_current FROM public.dining_tables WHERE id = p_table AND tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND OR v_current IN ('cleaning', 'out_of_service') THEN RETURN; END IF;

  SELECT CASE
    WHEN bool_or(status = 'seated') THEN 'occupied'
    WHEN bool_or(status IN ('pending', 'confirmed')) THEN 'reserved'
    ELSE 'available'
  END INTO v_next
  FROM public.reservations
  WHERE tenant_id = p_tenant AND table_id = p_table AND status IN ('pending', 'confirmed', 'seated');

  UPDATE public.dining_tables
     SET status = coalesce(v_next, 'available')
   WHERE id = p_table AND tenant_id = p_tenant;
END
$function$;

CREATE OR REPLACE FUNCTION public.sync_restaurant_table_status_from_reservation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
BEGIN
  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector IS DISTINCT FROM 'restaurant' THEN RETURN NEW; END IF;

  IF TG_OP = 'UPDATE' AND OLD.table_id IS NOT NULL AND OLD.table_id IS DISTINCT FROM NEW.table_id THEN
    PERFORM public.refresh_restaurant_table_status(OLD.tenant_id, OLD.table_id);
  END IF;
  IF NEW.table_id IS NOT NULL THEN
    PERFORM public.refresh_restaurant_table_status(NEW.tenant_id, NEW.table_id);
  END IF;
  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS restaurant_validate_table_assignment ON public.reservations;
CREATE TRIGGER restaurant_validate_table_assignment
BEFORE INSERT OR UPDATE OF table_id, status, party_size, starts_at ON public.reservations
FOR EACH ROW EXECUTE FUNCTION public.validate_restaurant_table_assignment();

DROP TRIGGER IF EXISTS restaurant_sync_table_status ON public.reservations;
CREATE TRIGGER restaurant_sync_table_status
AFTER INSERT OR UPDATE OF table_id, status ON public.reservations
FOR EACH ROW EXECUTE FUNCTION public.sync_restaurant_table_status_from_reservation();

-- Recompute states for tables that already have active reservations.
DO $sync$
DECLARE v_row record;
BEGIN
  FOR v_row IN SELECT id, tenant_id FROM public.dining_tables LOOP
    PERFORM public.refresh_restaurant_table_status(v_row.tenant_id, v_row.id);
  END LOOP;
END
$sync$;
