-- Allow every legitimate tenant role to use internal messaging.
-- Conversation visibility remains enforced by participant-scoped RLS; these permissions only expose the feature in the UI.
insert into public.role_permissions (sector, role, permission)
select roles.sector, roles.role, permissions.permission
from (values
  ('restaurant', 'owner'),
  ('restaurant', 'manager'),
  ('restaurant', 'cashier'),
  ('restaurant', 'waiter'),
  ('restaurant', 'kitchen'),
  ('restaurant', 'driver'),
  ('school', 'owner'),
  ('school', 'director'),
  ('school', 'teacher'),
  ('school', 'accountant'),
  ('school', 'secretary'),
  ('clinic', 'owner'),
  ('clinic', 'admin'),
  ('clinic', 'doctor'),
  ('clinic', 'nurse'),
  ('clinic', 'reception'),
  ('clinic', 'accountant'),
  ('hotel', 'owner'),
  ('hotel', 'manager'),
  ('hotel', 'reception'),
  ('hotel', 'housekeeping'),
  ('hotel', 'accountant'),
  ('construction', 'owner'),
  ('construction', 'manager'),
  ('construction', 'site_manager'),
  ('construction', 'sales'),
  ('construction', 'accountant'),
  ('commerce', 'owner'),
  ('commerce', 'manager'),
  ('commerce', 'seller'),
  ('commerce', 'stock'),
  ('commerce', 'driver'),
  ('commerce', 'accountant')
) as roles(sector, role)
cross join (values ('messages.view'), ('messages.send')) as permissions(permission)
on conflict (sector, role, permission) do nothing;
