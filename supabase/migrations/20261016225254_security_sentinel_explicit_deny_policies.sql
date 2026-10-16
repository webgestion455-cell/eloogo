-- Explicit deny policies are defense in depth; direct client grants remain revoked.
create policy sentinel_scans_deny_client
  on sentinel_private.scans for all to anon, authenticated
  using (false) with check (false);
create policy sentinel_findings_deny_client
  on sentinel_private.findings for all to anon, authenticated
  using (false) with check (false);
create policy sentinel_audit_events_deny_client
  on sentinel_private.audit_events for all to anon, authenticated
  using (false) with check (false);

create index sentinel_findings_status_severity_idx
  on sentinel_private.findings (status, severity, finding_key);
create index sentinel_scans_started_at_idx
  on sentinel_private.scans (started_at desc);
