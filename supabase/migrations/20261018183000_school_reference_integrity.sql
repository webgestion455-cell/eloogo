-- School reference integrity: store stable record IDs for student/class/tuition links.
-- Migrate legacy title-based links only when the reference is unambiguous.
UPDATE public.records s
   SET data = jsonb_set(s.data, '{class}', to_jsonb(c.id::text), true),
       updated_at = now()
  FROM public.records c
 WHERE s.kind = 'student'
   AND c.kind = 'class'
   AND s.tenant_id = c.tenant_id
   AND s.data->>'class' = c.title
   AND nullif(s.data->>'class', '') IS NOT NULL
   AND (SELECT count(*) FROM public.records c2
         WHERE c2.tenant_id = s.tenant_id AND c2.kind = 'class' AND c2.title = s.data->>'class') = 1;

-- A legacy fee linked a tuition charge by its visible student-name label.
-- Convert it only when both the student label and term identify exactly one charge.
UPDATE public.records f
   SET data = jsonb_set(f.data, '{charge_id}', to_jsonb(c.id::text), true),
       updated_at = now()
  FROM public.records c
 WHERE f.kind = 'fee'
   AND c.kind = 'tuition_charge'
   AND f.tenant_id = c.tenant_id
   AND f.data->>'charge_id' = c.title
   AND f.data->>'term' = c.data->>'term'
   AND nullif(f.data->>'charge_id', '') IS NOT NULL
   AND (SELECT count(*) FROM public.records c2
         WHERE c2.tenant_id = f.tenant_id
           AND c2.kind = 'tuition_charge'
           AND c2.title = f.data->>'charge_id'
           AND c2.data->>'term' = f.data->>'term') = 1;

-- Grades, fees and tuition charges use the student ID in records.title, as expected
-- by deliberations and the parent portal. Leave ambiguous legacy names unchanged.
UPDATE public.records x
   SET title = s.id::text,
       updated_at = now()
  FROM public.records s
 WHERE x.kind IN ('grade', 'fee', 'tuition_charge')
   AND s.kind = 'student'
   AND x.tenant_id = s.tenant_id
   AND x.title = s.title
   AND x.title <> s.id::text
   AND (SELECT count(*) FROM public.records s2
         WHERE s2.tenant_id = x.tenant_id AND s2.kind = 'student' AND s2.title = x.title) = 1;

CREATE OR REPLACE FUNCTION public.get_school_reference_options(
  p_tenant uuid,
  p_parent_kind text,
  p_reference_kind text
)
RETURNS TABLE(id uuid, title text, label text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_sector text;
BEGIN
  IF auth.uid() IS NULL OR p_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF NOT (
    (p_parent_kind = 'student' AND p_reference_kind = 'class')
    OR (p_parent_kind = 'grade' AND p_reference_kind = 'student')
    OR (p_parent_kind = 'fee' AND p_reference_kind IN ('student', 'tuition_charge'))
    OR (p_parent_kind = 'tuition_charge' AND p_reference_kind = 'student')
  ) THEN
    RAISE EXCEPTION 'invalid_school_reference';
  END IF;

  SELECT sector INTO v_sector
    FROM public.tenants
   WHERE id = p_tenant AND status = 'active';
  IF v_sector IS DISTINCT FROM 'school'
     OR NOT public.has_tenant_permission(p_tenant, 'rec.' || p_parent_kind) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  RETURN QUERY
  SELECT r.id, r.title,
    CASE
      WHEN p_reference_kind = 'tuition_charge' THEN
        concat_ws(' — ',
          coalesce((SELECT s.title
                      FROM public.records s
                     WHERE s.tenant_id = r.tenant_id
                       AND s.kind = 'student'
                       AND s.id::text = r.title
                     LIMIT 1), r.title),
          nullif(r.data->>'term', ''),
          CASE WHEN r.amount IS NOT NULL THEN r.amount::text END
        )
      ELSE r.title
    END AS label
    FROM public.records r
   WHERE r.tenant_id = p_tenant
     AND r.kind = p_reference_kind
   ORDER BY r.title
   LIMIT 5000;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_school_reference_options(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_school_reference_options(uuid, text, text) TO authenticated;
