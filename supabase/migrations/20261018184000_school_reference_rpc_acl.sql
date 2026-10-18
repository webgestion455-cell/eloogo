-- Keep school reference lookups private to signed-in staff; attendance is authenticated-only.
REVOKE ALL ON FUNCTION public.get_school_reference_options(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_school_reference_options(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.save_school_attendance(uuid, text, date, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_school_attendance(uuid, text, date, jsonb) TO authenticated;
