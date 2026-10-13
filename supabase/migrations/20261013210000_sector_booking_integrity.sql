-- Sector workflow integrity: school attendance uniqueness, hotel room overlaps and clinic practitioner overlaps.
insert into public.role_permissions (sector, role, permission)
values
  ('school', 'director', 'rec.attendance'),
  ('school', 'teacher', 'rec.attendance'),
  ('school', 'secretary', 'rec.attendance')
on conflict (sector, role, permission) do nothing;

CREATE OR REPLACE FUNCTION public.prevent_sector_booking_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
  v_room text;
  v_room_status text;
  v_nights integer;
  v_doctor text;
  v_duration integer;
  v_end timestamptz;
  v_conflict boolean;
BEGIN
  IF NEW.kind NOT IN ('booking', 'appointment', 'attendance') THEN
    RETURN NEW;
  END IF;

  SELECT sector INTO v_sector FROM public.tenants WHERE id = NEW.tenant_id;
  IF v_sector = 'hotel' AND NEW.kind = 'booking' THEN
    v_room := trim(coalesce(NEW.data->>'room', ''));
    IF v_room = '' THEN
      RETURN NEW;
    END IF;

    -- Check-out/cancellation frees the room unless another guest is still checked in.
    IF NEW.status IN ('parti', 'annulée') THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.records active_booking
         WHERE active_booking.tenant_id = NEW.tenant_id
           AND active_booking.kind = 'booking'
           AND active_booking.id <> NEW.id
           AND active_booking.status = 'arrivé'
           AND lower(trim(coalesce(active_booking.data->>'room', ''))) = lower(v_room)
      ) THEN
        UPDATE public.records
           SET status = 'disponible', updated_at = now()
         WHERE tenant_id = NEW.tenant_id
           AND kind = 'room'
           AND lower(trim(title)) = lower(v_room)
           AND status = 'occupée';
      END IF;
      RETURN NEW;
    END IF;

    IF coalesce(NEW.status, '') NOT IN ('confirmée', 'arrivé') OR NEW.starts_at IS NULL THEN
      RETURN NEW;
    END IF;

    SELECT status INTO v_room_status
      FROM public.records
     WHERE tenant_id = NEW.tenant_id
       AND kind = 'room'
       AND lower(trim(title)) = lower(v_room)
     LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'hotel_room_not_found';
    END IF;
    IF lower(coalesce(v_room_status, '')) = 'hors service' THEN
      RAISE EXCEPTION 'hotel_room_out_of_service';
    END IF;
    BEGIN
      v_nights := coalesce(nullif(trim(NEW.data->>'nights'), '')::integer, 1);
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'invalid_booking_nights';
    END;
    IF v_nights NOT BETWEEN 1 AND 365 THEN
      RAISE EXCEPTION 'invalid_booking_nights';
    END IF;
    v_end := NEW.starts_at + make_interval(days => v_nights);
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':hotel-room:' || lower(v_room), 0));
    SELECT EXISTS (
      SELECT 1
        FROM public.records b
       WHERE b.tenant_id = NEW.tenant_id
         AND b.kind = 'booking'
         AND b.id <> NEW.id
         AND b.status IN ('confirmée', 'arrivé')
         AND lower(trim(coalesce(b.data->>'room', ''))) = lower(v_room)
         AND b.starts_at IS NOT NULL
         AND b.starts_at < v_end
         AND b.starts_at + make_interval(days =>
           CASE
             WHEN coalesce(b.data->>'nights', '') ~ '^[0-9]{1,3}$'
               THEN greatest(1, least(365, (b.data->>'nights')::integer))
             ELSE 1
           END
         ) > NEW.starts_at
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'hotel_booking_overlap';
    END IF;
    IF NEW.status = 'arrivé' THEN
      UPDATE public.records
         SET status = 'occupée', updated_at = now()
       WHERE tenant_id = NEW.tenant_id
         AND kind = 'room'
         AND lower(trim(title)) = lower(v_room)
         AND lower(coalesce(status, '')) <> 'hors service';
    END IF;
    RETURN NEW;
  END IF;

  IF v_sector = 'clinic' AND NEW.kind = 'appointment' THEN
    IF NEW.starts_at IS NULL OR NEW.status IN ('annulé', 'annulée', 'cancelled') THEN
      RETURN NEW;
    END IF;
    v_doctor := trim(coalesce(NEW.data->>'doctor', ''));
    IF v_doctor = '' THEN
      RETURN NEW;
    END IF;
    BEGIN
      v_duration := coalesce(nullif(trim(NEW.data->>'duration_minutes'), '')::integer, 30);
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'invalid_appointment_duration';
    END;
    IF v_duration NOT BETWEEN 15 AND 240 OR mod(v_duration, 15) <> 0 THEN
      RAISE EXCEPTION 'invalid_appointment_duration';
    END IF;
    v_end := NEW.starts_at + make_interval(mins => v_duration);
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':clinic-practitioner:' || lower(v_doctor), 0));
    SELECT EXISTS (
      SELECT 1
        FROM public.records a
       WHERE a.tenant_id = NEW.tenant_id
         AND a.kind = 'appointment'
         AND a.id <> NEW.id
         AND a.status NOT IN ('annulé', 'annulée', 'cancelled')
         AND lower(trim(coalesce(a.data->>'doctor', ''))) = lower(v_doctor)
         AND a.starts_at IS NOT NULL
         AND a.starts_at < v_end
         AND a.starts_at + make_interval(mins =>
           CASE
             WHEN coalesce(a.data->>'duration_minutes', '') ~ '^[0-9]{1,3}$'
               THEN greatest(15, least(240, (a.data->>'duration_minutes')::integer))
             ELSE 30
           END
         ) > NEW.starts_at
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'clinic_appointment_overlap';
    END IF;
    RETURN NEW;
  END IF;

  IF v_sector = 'school' AND NEW.kind = 'attendance' THEN
    IF nullif(trim(NEW.data->>'attendance_date'), '') IS NULL THEN
      RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(
      NEW.tenant_id::text || ':attendance:' || lower(trim(coalesce(NEW.title, ''))) || ':' ||
      lower(trim(coalesce(NEW.data->>'class', ''))) || ':' || (NEW.data->>'attendance_date'), 0
    ));
    SELECT EXISTS (
      SELECT 1 FROM public.records a
       WHERE a.tenant_id = NEW.tenant_id
         AND a.kind = 'attendance'
         AND a.id <> NEW.id
         AND lower(trim(a.title)) = lower(trim(NEW.title))
         AND lower(trim(coalesce(a.data->>'class', ''))) = lower(trim(coalesce(NEW.data->>'class', '')))
         AND a.data->>'attendance_date' = NEW.data->>'attendance_date'
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'attendance_already_recorded';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS prevent_sector_booking_overlap ON public.records;
CREATE TRIGGER prevent_sector_booking_overlap
BEFORE INSERT OR UPDATE OF tenant_id, kind, starts_at, status, data ON public.records
FOR EACH ROW EXECUTE FUNCTION public.prevent_sector_booking_overlap();
