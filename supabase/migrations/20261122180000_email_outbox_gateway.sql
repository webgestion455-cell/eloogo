create extension if not exists pgcrypto;

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  recipient_email text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  lock_token uuid,
  provider text,
  provider_message_id text,
  last_http_status integer,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists email_outbox_due_idx
  on public.email_outbox (run_after, created_at) where status in ('pending','processing');

alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;
grant all on public.email_outbox to service_role;

create or replace function public.claim_email_outbox(p_limit integer default 20)
returns setof public.email_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with candidates as (
    select id from public.email_outbox
    where (status = 'pending' and run_after <= now())
       or (status = 'processing' and locked_at < now() - interval '10 minutes')
    order by run_after, created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 20), 100))
  )
  update public.email_outbox q
     set status = 'processing', attempts = q.attempts + 1,
         locked_at = now(), lock_token = gen_random_uuid(), updated_at = now()
    from candidates c
   where q.id = c.id
  returning q.*;
end;
$$;

revoke all on function public.claim_email_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_email_outbox(integer) to service_role;
