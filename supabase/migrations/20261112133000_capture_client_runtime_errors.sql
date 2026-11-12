create table if not exists public.client_runtime_errors (
  id bigint generated always as identity primary key,
  error_type text not null default 'tanstack_root_error',
  message text not null,
  stack text not null default '',
  route text not null default '/',
  build text not null default 'unknown',
  user_agent text not null default '',
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  constraint client_runtime_errors_message_length check (char_length(message) <= 2000),
  constraint client_runtime_errors_stack_length check (char_length(stack) <= 12000)
);
alter table public.client_runtime_errors enable row level security;
revoke all on table public.client_runtime_errors from anon, authenticated;
grant insert, select on table public.client_runtime_errors to service_role;
grant usage, select on sequence public.client_runtime_errors_id_seq to service_role;
create index if not exists client_runtime_errors_received_at_idx on public.client_runtime_errors (received_at desc);
