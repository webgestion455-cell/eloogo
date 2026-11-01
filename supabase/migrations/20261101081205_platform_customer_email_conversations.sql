create table if not exists public.platform_customer_email_conversations (
 id uuid primary key default gen_random_uuid(),
 customer_name text not null default '',
 customer_email text not null,
 subject text not null,
 status text not null default 'open' check(status in ('open','closed')),
 created_by uuid not null references auth.users(id) on delete restrict,
 last_message_at timestamptz not null default now(),
 last_message_preview text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint platform_customer_email_valid check(length(customer_email) between 3 and 320 and customer_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 constraint platform_customer_email_subject_length check(length(subject) between 1 and 180)
);
create index if not exists platform_customer_email_conversations_recent_idx on public.platform_customer_email_conversations(last_message_at desc);
create table if not exists public.platform_customer_email_messages (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.platform_customer_email_conversations(id) on delete cascade,
 sender_id uuid references auth.users(id) on delete set null,
 sender_type text not null check(sender_type in ('eloogo','customer')),
 sender_name text not null,
 sender_avatar_url text,
 sender_signature text,
 sender_signoff text,
 body_html text not null default '',
 body_text text not null default '',
 delivery_status text not null default 'received' check(delivery_status in ('pending','sent','received','failed')),
 resend_email_id text unique,
 delivery_error text,
 created_at timestamptz not null default now(),
 constraint platform_customer_email_message_body check(length(body_html)<=18000 and length(body_text)<=18000)
);
create index if not exists platform_customer_email_messages_thread_idx on public.platform_customer_email_messages(conversation_id,created_at asc);
alter table public.platform_customer_email_conversations enable row level security;
alter table public.platform_customer_email_messages enable row level security;
revoke all on public.platform_customer_email_conversations from anon,authenticated;
revoke all on public.platform_customer_email_messages from anon,authenticated;
grant all on public.platform_customer_email_conversations to service_role;
grant all on public.platform_customer_email_messages to service_role;
