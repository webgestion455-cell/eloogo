-- ElooGo Secure Core: remove the duplicate tenant-membership identity guard.
-- Both historical triggers called the same function. Keep the canonical
-- tenant_member_identity_immutable trigger and remove the older duplicate.
begin;

drop trigger if exists prevent_tenant_member_identity_change on public.tenant_members;

comment on trigger tenant_member_identity_immutable on public.tenant_members is
  'Secure Core: prevents client-side changes to tenant/user membership identity fields.';

commit;
