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
      NEW.tenant_id::text || ':attendance:' || coalesce(NEW.data->>'student_id', lower(trim(coalesce(NEW.title, '')))) || ':' ||
      lower(trim(coalesce(NEW.data->>'class', ''))) || ':' || (NEW.data->>'attendance_date'), 0
    ));
    SELECT EXISTS (
      SELECT 1 FROM public.records a
       WHERE a.tenant_id = NEW.tenant_id
         AND a.kind = 'attendance'
         AND a.id <> NEW.id
         AND (
           (nullif(NEW.data->>'student_id', '') IS NOT NULL AND a.data->>'student_id' = NEW.data->>'student_id')
           OR (
             nullif(NEW.data->>'student_id', '') IS NULL
             AND nullif(a.data->>'student_id', '') IS NULL
             AND lower(trim(a.title)) = lower(trim(NEW.title))
           )
         )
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

CREATE OR REPLACE FUNCTION public.save_school_attendance(
  p_tenant uuid,
  p_class text,
  p_date date,
  p_entries jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_entry jsonb;
  v_student_id uuid;
  v_student_title text;
  v_status text;
  v_reason text;
  v_record_id uuid;
  v_saved integer := 0;
  v_sector text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_tenant_permission(p_tenant, 'rec.attendance') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT sector INTO v_sector FROM public.tenants WHERE id = p_tenant AND status = 'active';
  IF v_sector IS DISTINCT FROM 'school' THEN
    RAISE EXCEPTION 'school_tenant_required';
  END IF;

  IF nullif(trim(coalesce(p_class, '')), '') IS NULL OR p_date IS NULL
     OR jsonb_typeof(p_entries) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'invalid_attendance_payload';
  END IF;
  IF jsonb_array_length(p_entries) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'invalid_attendance_payload';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.records c
     WHERE c.tenant_id = p_tenant AND c.kind = 'class'
       AND c.title = p_class AND c.status IS DISTINCT FROM 'fermée'
  ) THEN
    RAISE EXCEPTION 'invalid_attendance_class';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(p_entries) entry
     GROUP BY entry->>'student_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'duplicate_attendance_student';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || ':attendance:' || p_class || ':' || p_date::text, 0));

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries) LOOP
    BEGIN
      v_student_id := (v_entry->>'student_id')::uuid;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'invalid_attendance_student';
    END;
    v_status := coalesce(v_entry->>'status', '');
    v_reason := left(coalesce(v_entry->>'reason', ''), 500);

    IF v_status NOT IN ('présent', 'absent', 'retard', 'absence justifiée') THEN
      RAISE EXCEPTION 'invalid_attendance_status';
    END IF;

    SELECT title INTO v_student_title
      FROM public.records
     WHERE id = v_student_id
       AND tenant_id = p_tenant
       AND kind = 'student'
       AND data->>'class' = p_class
       AND status IS DISTINCT FROM 'sorti';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_attendance_student_class';
    END IF;

    SELECT id INTO v_record_id
      FROM public.records
     WHERE tenant_id = p_tenant
       AND kind = 'attendance'
       AND data->>'class' = p_class
       AND data->>'attendance_date' = p_date::text
       AND (
         data->>'student_id' = v_student_id::text
         OR (nullif(data->>'student_id', '') IS NULL AND title = v_student_title)
       )
     LIMIT 1
     FOR UPDATE;

    IF v_record_id IS NULL THEN
      INSERT INTO public.records (tenant_id, kind, title, status, data, created_by)
      VALUES (
        p_tenant, 'attendance', v_student_title, v_status,
        jsonb_build_object(
          'student_id', v_student_id::text,
          'class', p_class,
          'attendance_date', p_date::text,
          'reason', v_reason
        ),
        auth.uid()
      );
    ELSE
      UPDATE public.records
         SET status = v_status,
             data = jsonb_build_object(
               'student_id', v_student_id::text,
               'class', p_class,
               'attendance_date', p_date::text,
               'reason', v_reason
             ),
             updated_at = now()
       WHERE id = v_record_id AND tenant_id = p_tenant;
    END IF;
    v_saved := v_saved + 1;
    v_record_id := NULL;
  END LOOP;

  RETURN jsonb_build_object('saved', v_saved);
END;
$function$;

REVOKE ALL ON FUNCTION public.save_school_attendance(uuid, text, date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_school_attendance(uuid, text, date, jsonb) TO authenticated;

DROP TRIGGER IF EXISTS prevent_sector_booking_overlap ON public.records;
CREATE TRIGGER prevent_sector_booking_overlap
BEFORE INSERT OR UPDATE OF tenant_id, kind, starts_at, status, data ON public.records
FOR EACH ROW EXECUTE FUNCTION public.prevent_sector_booking_overlap();
