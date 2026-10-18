create policy review_submission_rate_limits_deny_all
on public.review_submission_rate_limits
for all
to anon, authenticated
using (false)
with check (false);
