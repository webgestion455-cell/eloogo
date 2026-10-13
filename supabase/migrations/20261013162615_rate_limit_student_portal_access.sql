CREATE TABLE IF NOT EXISTS public.student_portal_attempts (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.records(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, student_id)
);

ALTER TABLE public.student_portal_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.student_portal_attempts FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_student_portal(p_slug text, p_matricule text, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  t record;
  s record;
  v_attempts integer;
BEGIN
  IF p_slug IS NULL
     OR length(trim(coalesce(p_matricule, ''))) NOT BETWEEN 1 AND 60
     OR length(trim(coalesce(p_code, ''))) NOT BETWEEN 4 AND 40 THEN
    RETURN NULL;
  END IF;

  SELECT id, name, status, sector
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
    END
  RETURNING attempts INTO v_attempts;

  IF v_attempts > 10 THEN
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  IF coalesce(s.data->>'portal_code', '') = ''
     OR s.data->>'portal_code' <> trim(p_code) THEN
    PERFORM pg_sleep(0.6);
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'school', t.name,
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
        'date', r.created_at
      ) ORDER BY r.created_at DESC)
        FROM public.records r
       WHERE r.tenant_id = t.id
         AND r.kind = 'fee'
         AND (r.title = s.id::text OR r.data->>'title' = s.id::text)
    ), '[]'::jsonb)
  );
END
$function$;

REVOKE ALL ON FUNCTION public.get_student_portal(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_portal(text, text, text) TO anon, authenticated;
