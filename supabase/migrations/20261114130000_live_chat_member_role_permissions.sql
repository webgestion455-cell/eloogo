-- ElooGo Live: grant support access according to the invited member's role.
-- Agents can work conversations; support managers can additionally administer the team.
insert into public.role_permissions (sector, role, permission)
values
  ('live_chat', 'manager', 'dashboard.view'),
  ('live_chat', 'manager', 'messages.view'),
  ('live_chat', 'manager', 'messages.send'),
  ('live_chat', 'manager', 'messages.manage'),
  ('live_chat', 'manager', 'team.manage'),
  ('live_chat', 'agent', 'dashboard.view'),
  ('live_chat', 'agent', 'messages.view'),
  ('live_chat', 'agent', 'messages.send'),
  ('live_chat', 'agent', 'messages.manage')
on conflict (sector, role, permission) do nothing;
