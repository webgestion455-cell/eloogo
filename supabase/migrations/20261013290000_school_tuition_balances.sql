-- Expose tuition charges and payment references to the authenticated student portal.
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
BEGIN
  IF p_slug IS NULL
     OR length(trim(coalesce(p_matricule, ''))) NOT BETWEEN 1 AND 60
     OR length(trim(coalesce(p_code, ''))) NOT BETWEEN 4 AND 40 THEN
    RETURN NULL;
  END IF;

  SELECT id, name, status, sector, settings
    INTO t
    FROM public.tenants
   WHERE slug = lower(trim(p_slug));

  IF t.id IS NULL OR t.sector <> 'school' OR t.status = 'suspended' THEN
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  SELECT id, title, data
    INTO s
    FROM public.records
   WHERE tenant_id = t.id
     AND kind = 'student'
     AND lower(trim(data->>'matricule')) = lower(trim(p_matricule))
   LIMIT 1;

  IF s.id IS NULL THEN
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  SELECT attempts, window_started_at
    INTO v_attempts, v_window_started_at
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

  -- Successful logins do not consume the failed-attempt budget.
  INSERT INTO public.student_portal_attempts (tenant_id, student_id, attempts, window_started_at)
  VALUES (t.id, s.id, 0, now())
  ON CONFLICT (tenant_id, student_id) DO UPDATE SET
    attempts = 0,
    window_started_at = now();

  RETURN jsonb_build_object(
    'school', t.name,
    'currency', coalesce(nullif(t.settings->>'currency', ''), 'XOF'),
    'student', jsonb_build_object(
      'name', s.title,
      'matricule', s.data->>'matricule',
      'class', (
        SELECT r.title
          FROM public.records r
         WHERE r.id::text = s.data->>'class'
           AND r.tenant_id = t.id
         LIMIT 1
      )
    ),
    'grades', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'subject', r.data->>'subject',
        'score', r.data->>'score',
        'coef', coalesce(nullif(r.data->>'coef', ''), '1'),
        'term', r.data->>'term'
      ) ORDER BY r.data->>'term', r.data->>'subject')
        FROM public.records r
       WHERE r.tenant_id = t.id
         AND r.kind = 'grade'
         AND (r.title = s.id::text OR r.data->>'title' = s.id::text)
    ), '[]'::jsonb),
    'fees', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'term', r.data->>'term',
        'amount', r.amount,
        'status', r.status,
        'date', r.created_at,
        'method', r.data->>'method',
        'receipt_no', r.data->>'receipt_no',
        'charge_id', r.data->>'charge_id'
      ) ORDER BY r.created_at DESC)
        FROM public.records r
       WHERE r.tenant_id = t.id
         AND r.kind = 'fee'
         AND (r.title = s.id::text OR r.data->>'title' = s.id::text)
    ), '[]'::jsonb),
    'charges', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id,
        'term', r.data->>'term',
        'amount_due', r.amount,
        'status', r.status,
        'due_date', r.starts_at,
        'notes', r.data->>'notes'
      ) ORDER BY r.starts_at ASC NULLS LAST, r.created_at DESC)
        FROM public.records r
       WHERE r.tenant_id = t.id
         AND r.kind = 'tuition_charge'
         AND (r.title = s.id::text OR r.data->>'title' = s.id::text)
    ), '[]'::jsonb)
  );
END
$function$
;

INSERT INTO public.role_permissions (sector, role, permission)
VALUES
  ('school', 'director', 'rec.tuition_charge'),
  ('school', 'accountant', 'rec.tuition_charge'),
  ('school', 'secretary', 'rec.tuition_charge')
ON CONFLICT (sector, role, permission) DO NOTHING;
