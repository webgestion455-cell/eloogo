-- Official deliberation records should be visible to school owners/directors,
-- not to teacher or secretary roles by default.
DELETE FROM public.role_permissions
WHERE sector = 'school'
  AND role IN ('teacher', 'secretary')
  AND permission = 'rec.deliberation';
