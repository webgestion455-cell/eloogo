import { readFileSync } from "node:fs";

const migrationPath = "supabase/migrations/20261016222902_security_sentinel_tenant_member_identity_guard.sql";
const sql = readFileSync(migrationPath, "utf8").toLowerCase();
const required = [
  "create or replace function public.prevent_tenant_member_identity_change()",
  "security definer",
  "set search_path = pg_catalog, public, auth",
  "new.tenant_id is distinct from old.tenant_id",
  "new.user_id is distinct from old.user_id",
  "using errcode = '42501'",
  "revoke all on function public.prevent_tenant_member_identity_change() from public, anon, authenticated",
  "before update on public.tenant_members",
  "execute function public.prevent_tenant_member_identity_change()",
];
const missing = required.filter((fragment) => !sql.includes(fragment));
if (missing.length) {
  console.error("Tenant-member identity guard is incomplete:");
  for (const fragment of missing) console.error(` - missing: ${fragment}`);
  process.exit(1);
}
console.log("Tenant-member identity guard static checks passed.");
