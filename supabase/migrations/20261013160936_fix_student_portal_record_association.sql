CREATE OR REPLACE FUNCTION public.get_student_portal(p_slug text, p_matricule text, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  t record;
  s record;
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
    RETURN NULL;
  END IF;

  SELECT id, title, data
    INTO s
    FROM public.records
   WHERE tenant_id = t.id
     AND kind = 'student'
     AND lower(trim(data->>'matricule')) = lower(trim(p_matricule))
     AND coalesce(data->>'portal_code', '') <> ''
     AND data->>'portal_code' = trim(p_code)
   LIMIT 1;

  IF s.id IS NULL THEN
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
