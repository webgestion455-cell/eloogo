-- School-sector readiness: align attendance with class record IDs, isolate admissions,
-- and make the parent portal available only to enrolled students.
CREATE UNIQUE INDEX IF NOT EXISTS records_school_matricule_unique
  ON public.records (tenant_id, lower(trim(data->>'matricule')))
  WHERE kind = 'student'
    AND status = 'inscrit'
    AND nullif(trim(data->>'matricule'), '') IS NOT NULL;

-- Normalize any attendance rows written by the earlier title-based implementation.
UPDATE public.records a
   SET data = jsonb_set(a.data, '{class}', to_jsonb(c.id::text), true),
       updated_at = now()
  FROM public.records c
 WHERE a.kind = 'attendance'
   AND c.kind = 'class'
   AND a.tenant_id = c.tenant_id
   AND a.data->>'class' = c.title
   AND nullif(a.data->>'class', '') IS NOT NULL
   AND (SELECT count(*) FROM public.records c2
         WHERE c2.tenant_id = a.tenant_id AND c2.kind = 'class' AND c2.title = a.data->>'class') = 1;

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
  v_class_id text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_tenant_permission(p_tenant, 'rec.attendance') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT sector INTO v_sector
    FROM public.tenants
   WHERE id = p_tenant AND status = 'active';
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

  -- Accept both IDs (current UI) and legacy class titles during rollout, but store IDs.
  SELECT c.id::text INTO v_class_id
    FROM public.records c
   WHERE c.tenant_id = p_tenant AND c.kind = 'class'
     AND (c.id::text = p_class OR c.title = p_class)
     AND c.status IS DISTINCT FROM 'fermée'
   ORDER BY (c.id::text = p_class) DESC
   LIMIT 1;
  IF v_class_id IS NULL THEN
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

  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || ':attendance:' || v_class_id || ':' || p_date::text, 0));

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
       AND data->>'class' = v_class_id
       AND status IS DISTINCT FROM 'sorti';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_attendance_student_class';
    END IF;

    SELECT id INTO v_record_id
      FROM public.records
     WHERE tenant_id = p_tenant
       AND kind = 'attendance'
       AND data->>'class' = v_class_id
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
          'class', v_class_id,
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
               'class', v_class_id,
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

-- Public admissions are applications, not student records with missing class/matricule/portal credentials.
CREATE OR REPLACE FUNCTION public.submit_request(
  p_slug text,
  p_kind text,
  p_name text,
  p_phone text,
  p_email text,
  p_message text,
  p_date timestamp with time zone
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  tid uuid;
  v_sector text;
  v_record_kind text;
BEGIN
  IF p_kind NOT IN ('lead', 'appointment', 'booking', 'student') THEN
    RAISE EXCEPTION 'invalid_kind';
  END IF;
  IF char_length(coalesce(trim(p_name),'')) NOT BETWEEN 2 AND 100
     OR char_length(coalesce(trim(p_phone),'')) NOT BETWEEN 6 AND 30 THEN
    RAISE EXCEPTION 'missing_contact';
  END IF;
  IF char_length(coalesce(p_message,'')) > 2000 OR char_length(coalesce(p_email,'')) > 200 THEN
    RAISE EXCEPTION 'too_long';
  END IF;
  IF p_date IS NOT NULL AND p_date < now() - interval '1 hour' THEN
    RAISE EXCEPTION 'past_date';
  END IF;

  SELECT id, sector INTO tid, v_sector
    FROM public.tenants
   WHERE slug = lower(trim(p_slug)) AND status = 'active';
  IF tid IS NULL THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  IF p_kind = 'student' AND v_sector <> 'school' THEN
    RAISE EXCEPTION 'school_tenant_required';
  END IF;
  v_record_kind := CASE WHEN p_kind = 'student' THEN 'admission' ELSE p_kind END;

  IF (
    SELECT count(*) FROM public.records
     WHERE tenant_id = tid
       AND kind = v_record_kind
       AND created_at > now() - interval '1 minute'
       AND data->>'phone' = trim(p_phone)
  ) >= 3 THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;

  INSERT INTO public.records (tenant_id, kind, title, status, starts_at, data)
  VALUES (
    tid, v_record_kind, trim(p_name), 'nouveau', p_date,
    jsonb_build_object('phone', trim(p_phone), 'email', trim(coalesce(p_email,'')),
      'message', coalesce(p_message,''), 'source', 'site')
  );
END;
$function$;

-- The parent portal must never authenticate a pending application or a departed student.
CREATE OR REPLACE FUNCTION public.get_student_portal(p_slug text, p_matricule text, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  s record;
  v_attempts integer;
  v_window_started_at timestamptz;
  v_student_count integer;
BEGIN
  IF p_slug IS NULL
     OR length(trim(coalesce(p_matricule, ''))) NOT BETWEEN 1 AND 60
     OR length(trim(coalesce(p_code, ''))) NOT BETWEEN 6 AND 40 THEN
    RETURN NULL;
  END IF;

  SELECT id, name, status, sector, settings INTO t
    FROM public.tenants WHERE slug = lower(trim(p_slug));
  IF t.id IS NULL OR t.sector <> 'school' OR t.status <> 'active' THEN
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  SELECT count(*) INTO v_student_count
    FROM public.records
   WHERE tenant_id = t.id AND kind = 'student' AND status = 'inscrit'
     AND lower(trim(data->>'matricule')) = lower(trim(p_matricule));
  IF v_student_count <> 1 THEN
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  SELECT id, title, data INTO s
    FROM public.records
   WHERE tenant_id = t.id AND kind = 'student' AND status = 'inscrit'
     AND lower(trim(data->>'matricule')) = lower(trim(p_matricule));

  PERFORM pg_advisory_xact_lock(hashtextextended(t.id::text || ':student-portal:' || s.id::text, 0));
  SELECT attempts, window_started_at INTO v_attempts, v_window_started_at
    FROM public.student_portal_attempts
   WHERE tenant_id = t.id AND student_id = s.id;

  IF v_window_started_at >= now() - interval '15 minutes'
     AND coalesce(v_attempts, 0) >= 10 THEN
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  IF coalesce(s.data->>'portal_code', '') = ''
     OR coalesce(extensions.crypt(trim(p_code), s.data->>'portal_code'), '') <> s.data->>'portal_code' THEN
    INSERT INTO public.student_portal_attempts (tenant_id, student_id, attempts, window_started_at)
    VALUES (t.id, s.id, 1, now())
    ON CONFLICT (tenant_id, student_id) DO UPDATE SET
      attempts = CASE
        WHEN student_portal_attempts.window_started_at < now() - interval '15 minutes' THEN 1
        ELSE student_portal_attempts.attempts + 1
      END,
      window_started_at = CASE
        WHEN student_portal_attempts.window_started_at < now() - interval '15 minutes' THEN now()
        ELSE student_portal_attempts.window_started_at
      END;
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  INSERT INTO public.student_portal_attempts (tenant_id, student_id, attempts, window_started_at)
  VALUES (t.id, s.id, 0, now())
  ON CONFLICT (tenant_id, student_id) DO UPDATE SET attempts = 0, window_started_at = now();

  RETURN jsonb_build_object(
    'school', t.name,
    'currency', coalesce(nullif(t.settings->>'currency', ''), 'XOF'),
    'student', jsonb_build_object(
      'name', s.title,
      'matricule', s.data->>'matricule',
      'class', (SELECT r.title FROM public.records r WHERE r.id::text = s.data->>'class' AND r.tenant_id = t.id LIMIT 1)
    ),
    'grades', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'subject', r.data->>'subject', 'score', r.data->>'score',
        'coef', coalesce(nullif(r.data->>'coef', ''), '1'), 'term', r.data->>'term'
      ) ORDER BY r.data->>'term', r.data->>'subject')
      FROM public.records r
      WHERE r.tenant_id = t.id AND r.kind = 'grade'
        AND r.status = 'publié'
        AND (r.title = s.id::text OR r.data->>'title' = s.id::text)
    ), '[]'::jsonb),
    'fees', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'term', r.data->>'term', 'amount', r.amount, 'status', r.status, 'date', r.created_at,
        'method', r.data->>'method', 'receipt_no', r.data->>'receipt_no', 'charge_id', r.data->>'charge_id'
      ) ORDER BY r.created_at DESC)
      FROM public.records r
      WHERE r.tenant_id = t.id AND r.kind = 'fee'
        AND (r.title = s.id::text OR r.data->>'title' = s.id::text)
    ), '[]'::jsonb),
    'charges', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'term', r.data->>'term', 'amount_due', r.amount, 'status', r.status,
        'due_date', r.starts_at, 'notes', r.data->>'notes'
      ) ORDER BY r.starts_at ASC NULLS LAST, r.created_at DESC)
      FROM public.records r
      WHERE r.tenant_id = t.id AND r.kind = 'tuition_charge'
        AND (r.title = s.id::text OR r.data->>'title' = s.id::text)
    ), '[]'::jsonb)
  );
END;
$function$;

INSERT INTO public.role_permissions (sector, role, permission)
VALUES
  ('school', 'director', 'rec.admission'),
  ('school', 'secretary', 'rec.admission')
ON CONFLICT (sector, role, permission) DO NOTHING;

REVOKE ALL ON FUNCTION public.get_student_portal(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_portal(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_request(text, text, text, text, text, text, timestamp with time zone) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_request(text, text, text, text, text, text, timestamp with time zone) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.save_school_attendance(uuid, text, date, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_school_attendance(uuid, text, date, jsonb) TO authenticated;
