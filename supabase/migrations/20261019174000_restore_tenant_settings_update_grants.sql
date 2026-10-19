-- Restore the column-level UPDATE privileges required by the tenant settings form.
-- Row-level security policies still restrict updates to admins or members with settings.manage.
-- Intentionally exclude sensitive/control columns such as sector, plan_code, status and created_by.
GRANT UPDATE (
  name,
  phone,
  email,
  address,
  city,
  country,
  currency,
  timezone,
  date_format,
  settings,
  enabled_modules
) ON TABLE public.tenants TO authenticated;
