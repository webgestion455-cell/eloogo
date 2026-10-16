import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/migrations/20261016225153_security_sentinel_private_center.sql", "utf8").toLowerCase();
const server = readFileSync("src/server.ts", "utf8").toLowerCase();
const route = readFileSync("src/routes/_authenticated/sentinel.tsx", "utf8").toLowerCase();
const admin = readFileSync("src/routes/_authenticated/admin.tsx", "utf8");
const root = readFileSync("src/routes/__root.tsx", "utf8");
const requiredSql = [
  "create schema if not exists sentinel_private",
  "revoke all on schema sentinel_private from public, anon, authenticated",
  "alter table sentinel_private.findings enable row level security",
  "alter table sentinel_private.scans enable row level security",
  "public.claim_platform_admin()",
  "raise exception 'forbidden' using errcode = '42501'",
  "revoke all on function public.sentinel_admin_overview() from public, anon",
  "grant execute on function public.sentinel_admin_overview() to authenticated",
];
const missingSql = requiredSql.filter((fragment) => !migration.includes(fragment));
const requiredServer = [
  "default-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "script-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "form-action 'self';",
  "connect-src 'self' https://oibvuplacrxpycqcfwmy.supabase.co",
  "cache-control",
  "private, no-cache, no-store",
];
const missingServer = requiredServer.filter((fragment) => !server.includes(fragment));
const requiredRoute = [
  'createfileroute("/_authenticated/sentinel")',
  'db.rpc("claim_platform_admin")',
  'db.rpc("sentinel_admin_overview")',
  "mfagate",
];
const missingRoute = requiredRoute.filter((fragment) => !route.includes(fragment));
const missingAdminLink = admin.includes('to="/sentinel"') ? [] : ['to="/sentinel"'];
const missingFontRemoval = root.includes("fonts.googleapis.com") || root.includes("fonts.gstatic.com") ? ["external Google Fonts request remains"] : [];
if (missingSql.length || missingServer.length || missingRoute.length || missingAdminLink.length || missingFontRemoval.length) {
  console.error("Sentinel security regression check failed.");
  for (const item of missingSql) console.error(` - SQL missing: ${item}`);
  for (const item of missingServer) console.error(` - server headers missing: ${item}`);
  for (const item of missingRoute) console.error(` - route guard missing: ${item}`);
  for (const item of missingAdminLink) console.error(` - Super Admin navigation link missing: ${item}`);
  for (const item of missingFontRemoval) console.error(` - third-party font check failed: ${item}`);
  process.exit(1);
}
console.log("Sentinel private-schema, admin-RPC, CSP, cache and route guard checks passed.");
