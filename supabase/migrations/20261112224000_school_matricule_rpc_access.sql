revoke all on function public.school_next_matricule(uuid) from public,anon;
grant execute on function public.school_next_matricule(uuid) to authenticated,service_role;
