create or replace function public.effective_plan(_tenant uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select s.plan_code
    from public.subscriptions s
    where s.tenant_id = _tenant
      and (
        (s.status = 'active' and (
          s.current_period_end is null
          or s.current_period_end > now()
          or (s.plan_code <> 'essentiel' and not s.cancel_at_period_end
              and s.current_period_end + interval '3 days' > now())
        ))
        or (s.status = 'trialing' and (s.current_period_end is null or s.current_period_end > now()))
        or (s.status = 'past_due' and s.plan_code <> 'essentiel'
            and s.current_period_end is not null
            and s.current_period_end + interval '3 days' > now())
      )
    order by s.created_at desc
    limit 1
  ), 'essentiel')
$$;
