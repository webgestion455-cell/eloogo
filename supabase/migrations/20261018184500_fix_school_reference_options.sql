-- Fix PL/pgSQL ambiguity between RETURNS TABLE output columns and tenants columns.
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

  SELECT t.sector INTO v_sector
    FROM public.tenants AS t
   WHERE t.id = p_tenant AND t.status = 'active';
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

REVOKE ALL ON FUNCTION public.get_school_reference_options(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_school_reference_options(uuid, text, text) TO authenticated;
