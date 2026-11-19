-- Optimize department-scoped RLS evaluation and index workflow foreign keys.
DROP POLICY IF EXISTS platform_departments_staff_read ON public.platform_departments;
CREATE POLICY platform_departments_staff_read ON public.platform_departments FOR SELECT TO authenticated
USING (public.has_role((select auth.uid()),'admin') OR EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=(select auth.uid()) AND s.active=true));
CREATE INDEX IF NOT EXISTS platform_departments_head_user_idx ON public.platform_departments(head_user_id);
CREATE INDEX IF NOT EXISTS platform_work_items_approved_by_idx ON public.platform_work_items(approved_by);
CREATE INDEX IF NOT EXISTS platform_work_items_created_by_idx ON public.platform_work_items(created_by);
CREATE INDEX IF NOT EXISTS platform_work_items_current_department_idx ON public.platform_work_items(current_department);
CREATE INDEX IF NOT EXISTS platform_work_items_target_department_idx ON public.platform_work_items(target_department);
CREATE INDEX IF NOT EXISTS platform_workflow_events_actor_idx ON public.platform_workflow_events(actor_id);
CREATE INDEX IF NOT EXISTS platform_workflow_events_from_assignee_idx ON public.platform_workflow_events(from_assignee);
CREATE INDEX IF NOT EXISTS platform_workflow_events_from_department_idx ON public.platform_workflow_events(from_department);
CREATE INDEX IF NOT EXISTS platform_workflow_events_to_assignee_idx ON public.platform_workflow_events(to_assignee);
CREATE INDEX IF NOT EXISTS platform_workflow_events_to_department_idx ON public.platform_workflow_events(to_department);