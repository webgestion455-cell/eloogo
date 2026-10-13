CREATE OR REPLACE FUNCTION public.get_student_portal(p_slug text, p_matricule text, p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; s record;
BEGIN
  IF p_slug IS NULL OR length(p_matricule) NOT BETWEEN 1 AND 60 OR length(p_code) NOT BETWEEN 4 AND 40 THEN RETURN NULL; END IF;
  SELECT id, name, status, sector INTO t FROM tenants WHERE slug = p_slug;
  IF t.id IS NULL OR t.sector <> 'school' OR t.status = 'suspended' THEN RETURN NULL; END IF;
  SELECT id, title, data INTO s FROM records
   WHERE tenant_id = t.id AND kind = 'student'
     AND lower(trim(data->>'matricule')) = lower(trim(p_matricule))
     AND coalesce(data->>'portal_code','') <> '' AND data->>'portal_code' = trim(p_code)
   LIMIT 1;
  IF s.id IS NULL THEN PERFORM pg_sleep(0.6); RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'school', t.name,
    'student', jsonb_build_object('name', s.title, 'matricule', s.data->>'matricule',
      'class', (SELECT title FROM records WHERE id::text = s.data->>'class' AND tenant_id = t.id)),
    'grades', coalesce((SELECT jsonb_agg(jsonb_build_object('subject', data->>'subject', 'score', data->>'score', 'coef', coalesce(data->>'coef','1'), 'term', data->>'term') ORDER BY data->>'term', data->>'subject')
       FROM records WHERE tenant_id = t.id AND kind = 'grade' AND (title = s.id::text OR data->>'title' = s.id::text)), '[]'::jsonb),
    'fees', coalesce((SELECT jsonb_agg(jsonb_build_object('term', data->>'term', 'amount', amount, 'status', status, 'date', created_at) ORDER BY created_at DESC)
       FROM records WHERE tenant_id = t.id AND kind = 'fee' AND (title = s.id::text OR data->>'title' = s.id::text)), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.get_student_portal(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_portal(text, text, text) TO anon, authenticated;