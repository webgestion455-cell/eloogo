DROP POLICY IF EXISTS platform_security_assignment_events_staff_read ON public.platform_security_assignment_events;
CREATE POLICY platform_security_assignment_events_staff_read ON public.platform_security_assignment_events
 FOR SELECT TO authenticated USING (
  public.claim_platform_support()
  OR public.claim_platform_staff_permission('security.manage')
  OR public.claim_platform_staff_permission('compliance.manage')
 );