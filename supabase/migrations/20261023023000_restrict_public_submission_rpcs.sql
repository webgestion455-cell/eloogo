-- Public visitors must submit reviews/reservations through guarded server functions.
-- These RPCs are SECURITY DEFINER and previously bypassed app-level honeypots and IP limits.
revoke execute on function public.create_reservation(text,text,text,text,integer,timestamp with time zone,text) from public, anon, authenticated;
grant execute on function public.create_reservation(text,text,text,text,integer,timestamp with time zone,text) to service_role;

revoke execute on function public.submit_review(text,text,integer,text) from public, anon, authenticated;
grant execute on function public.submit_review(text,text,integer,text) to service_role;

-- Keep rate-limit storage bounded without retaining client identifiers beyond 48 hours.
do $$
declare v_job record;
begin
  for v_job in select jobid from cron.job where jobname = 'eloogo-public-rate-limit-cleanup' loop
    perform cron.unschedule(v_job.jobid);
  end loop;
  perform cron.schedule(
    'eloogo-public-rate-limit-cleanup',
    '17 * * * *',
    $$delete from public.public_submission_rate_limits where updated_at < now() - interval '48 hours';$$
  );
end;
$$;
