-- ElooGo Security Sentinel: private findings registry and superadmin-only overview.
-- Make membership identity immutable for every UPDATE, including trusted
-- server-side callers. A reassignment must be modeled as delete + new row.
create or replace function public.prevent_tenant_member_identity_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if new.tenant_id is distinct from old.tenant_id
     or new.user_id is distinct from old.user_id then
    raise exception 'Changing tenant_members tenant_id or user_id is not permitted'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;
revoke all on function public.prevent_tenant_member_identity_change() from public, anon, authenticated;

create schema if not exists sentinel_private;
revoke all on schema sentinel_private from public, anon, authenticated;

create table if not exists sentinel_private.scans (
  id uuid primary key default gen_random_uuid(),
  scanner text not null,
  source text not null default 'github-actions',
  status text not null check (status in ('running','passed','warning','failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  commit_sha text,
  report_url text,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists sentinel_private.findings (
  id uuid primary key default gen_random_uuid(),
  finding_key text not null unique,
  title text not null,
  severity text not null check (severity in ('critical','high','medium','low','info')),
  confidence text not null default 'high' check (confidence in ('high','medium','low')),
  status text not null default 'open' check (status in ('open','acknowledged','resolved','accepted')),
  description text not null,
  evidence jsonb not null default '{}'::jsonb,
  source text not null default 'manual-audit',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sentinel_private.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid,
  event_type text not null,
  target_key text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table sentinel_private.scans enable row level security;
alter table sentinel_private.findings enable row level security;
alter table sentinel_private.audit_events enable row level security;
revoke all on all tables in schema sentinel_private from public, anon, authenticated;
revoke all on all sequences in schema sentinel_private from public, anon, authenticated;

insert into sentinel_private.scans (scanner, source, status, started_at, completed_at, commit_sha, report_url, summary)
values (
  'OWASP ZAP passive baseline',
  'GitHub Actions',
  'warning',
  '2026-10-16T22:32:00Z',
  '2026-10-16T22:34:25Z',
  'ff1192077427ed5d4ebc86f93cf748b39a1681c5',
  'https://github.com/webgestion455-cell/eloogo/actions/runs/38976307847',
  '{"urls_crawled":168,"pass":60,"warn_types":7,"fail":0,"note":"Baseline snapshot; follow-up scan required after header changes."}'::jsonb
)
on conflict do nothing;

insert into sentinel_private.findings (finding_key, title, severity, confidence, status, description, evidence, source, resolution_note, resolved_at)
values
('SEC-001','Réaffectation d’identité dans tenant_members','high','high','resolved',
 'Une politique UPDATE ne contraignait pas tenant_id et user_id dans les nouvelles valeurs. Un déclencheur SQL immuable bloque maintenant toute réaffectation.',
 '{"table":"public.tenant_members","control":"prevent_tenant_member_identity_change","migration":"security_sentinel_tenant_member_identity_guard"}'::jsonb,
 'Supabase SQL Advisor / audit','Migration appliquée et présence du déclencheur vérifiée en production.',now()),
('SEC-002','Fonctions SECURITY DEFINER accessibles à anon','medium','high','open',
 'Supabase Advisor signale 9 fonctions SECURITY DEFINER exécutables par anon. Les fonctions publiques intentionnelles doivent être examinées individuellement et garder des contrôles de jeton, de périmètre et de limitation de débit.',
 '{"count":9,"review":"function-by-function","no_exploit_test_on_production":true}'::jsonb,
 'Supabase Security Advisor',null,null),
('SEC-003','Fonctions SECURITY DEFINER accessibles à authenticated','medium','high','open',
 'Supabase Advisor signale 42 fonctions SECURITY DEFINER exécutables par authenticated. Le nombre est un signal de revue et non un nombre de vulnérabilités confirmées; vérifier les ACL et contrôles d’autorisation de chaque fonction.',
 '{"count":42,"review":"function-by-function"}'::jsonb,
 'Supabase Security Advisor',null,null),
('AUTH-001','Protection contre les mots de passe compromis désactivée','medium','high','open',
 'Supabase Advisor indique que la protection contre les mots de passe compromis est désactivée. Le réglage doit être activé via les paramètres Auth du projet; le connecteur disponible ne permet pas de modifier ce réglage.',
 '{"setting":"password protection against leaked passwords","change_path":"Supabase Dashboard > Authentication > Security and Protection"}'::jsonb,
 'Supabase Security Advisor',null,null),
('ZAP-10015','Cache-Control à vérifier sur les réponses publiques','low','high','open',
 'Le scan passif a signalé des directives de cache sur les pages HTML. Les réponses HTML de l’application doivent être privées et non stockées; les ressources statiques publiques peuvent rester cacheables.',
 '{"rule":"10015","count":4,"urls":["/","/app","/robots.txt"]}'::jsonb,
 'OWASP ZAP passive baseline',null,null),
('ZAP-10049','Contenu cacheable détecté','low','high','open',
 'Le scan a détecté des contenus cacheables. Vérifier que les documents HTML dynamiques sont no-store. Les fichiers publics non sensibles tels que robots.txt peuvent être cacheables par conception.',
 '{"rule":"10049","count":5,"urls":["/","/app","/invite","/robots.txt"]}'::jsonb,
 'OWASP ZAP passive baseline',null,null),
('ZAP-10055','CSP sans directives de repli suffisantes','medium','high','open',
 'La politique CSP précédente ne contenait que frame-ancestors. Une politique avec default-src et directives explicites doit être appliquée après vérification des origines légitimes.',
 '{"rule":"10055","count":12}'::jsonb,
 'OWASP ZAP passive baseline',null,null),
('ZAP-10098','CORS large sur les ressources publiques','low','medium','open',
 'ZAP a signalé des réponses CORS larges sur des ressources statiques publiques. Confirmer que les réponses concernent uniquement des bundles et ressources publiques, jamais des données authentifiées ou des API avec credentials.',
 '{"rule":"10098","count":5,"resource_types":["javascript","css","robots.txt"]}'::jsonb,
 'OWASP ZAP passive baseline',null,null),
('ZAP-90003','Attribut SRI absent sur des ressources chargées','low','medium','open',
 'ZAP a signalé l’absence d’intégrité de sous-ressource sur des ressources. Les ressources tierces stables doivent être épinglées lorsque possible; les feuilles Google Fonts dynamiques et bundles de première partie nécessitent une qualification distincte.',
 '{"rule":"90003","count":5}'::jsonb,
 'OWASP ZAP passive baseline',null,null),
('ZAP-90004','COEP absent ou non valide','info','high','accepted',
 'Le site utilise des ressources tierces et n’a pas encore validé l’isolation cross-origin. Activer COEP sans test peut bloquer des images, polices ou intégrations légitimes. Réévaluer après inventaire des dépendances.',
 '{"rule":"90004","count":9,"reason":"compatibility risk; not enabled without end-to-end resource testing"}'::jsonb,
 'OWASP ZAP passive baseline','Exception temporaire documentée; vérifier à nouveau après tests navigateur complets.',null),
('ZAP-10109','Application moderne détectée','info','high','accepted',
 'Alerte heuristique informative signalant une application web moderne, sans vulnérabilité exploitable identifiée.',
 '{"rule":"10109","count":2}'::jsonb,
 'OWASP ZAP passive baseline','Information non corrective, conservée pour la traçabilité.',null)
on conflict (finding_key) do update set
  title = excluded.title,
  severity = excluded.severity,
  confidence = excluded.confidence,
  description = excluded.description,
  evidence = excluded.evidence,
  source = excluded.source,
  last_seen_at = now(),
  updated_at = now();

create or replace function public.sentinel_admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, sentinel_private, auth
as $function$
declare
  result jsonb;
begin
  if not coalesce(public.claim_platform_admin(), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into sentinel_private.audit_events (actor_id, event_type, details)
  values (auth.uid(), 'sentinel.dashboard.viewed', jsonb_build_object('source','superadmin'));

  select jsonb_build_object(
    'generated_at', now(),
    'summary', jsonb_build_object(
      'open', (select count(*) from sentinel_private.findings where status = 'open'),
      'acknowledged', (select count(*) from sentinel_private.findings where status = 'acknowledged'),
      'resolved', (select count(*) from sentinel_private.findings where status = 'resolved'),
      'accepted', (select count(*) from sentinel_private.findings where status = 'accepted'),
      'high_or_critical', (select count(*) from sentinel_private.findings where status = 'open' and severity in ('high','critical')),
      'last_scan_at', (select max(completed_at) from sentinel_private.scans)
    ),
    'findings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'finding_key', f.finding_key,
        'title', f.title,
        'severity', f.severity,
        'confidence', f.confidence,
        'status', f.status,
        'description', f.description,
        'source', f.source,
        'first_seen_at', f.first_seen_at,
        'last_seen_at', f.last_seen_at,
        'resolution_note', f.resolution_note
      ) order by
        case f.status when 'open' then 0 when 'acknowledged' then 1 when 'accepted' then 2 else 3 end,
        case f.severity when 'critical' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end,
        f.finding_key)
      from sentinel_private.findings f
    ), '[]'::jsonb),
    'scans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'scanner', s.scanner,
        'source', s.source,
        'status', s.status,
        'started_at', s.started_at,
        'completed_at', s.completed_at,
        'commit_sha', s.commit_sha,
        'report_url', s.report_url,
        'summary', s.summary
      ) order by s.started_at desc)
      from sentinel_private.scans s
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$function$;

revoke all on function public.sentinel_admin_overview() from public, anon;
grant execute on function public.sentinel_admin_overview() to authenticated;
