begin;
create table if not exists public.mp_seller_applications(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete restrict,
 seller_kind text not null check(seller_kind in ('individual','professional','business')),
 country_code char(2) not null references public.mp_countries(country_code),
 display_name text not null check(char_length(trim(display_name)) between 2 and 120),
 legal_name text,
 store_name text not null check(char_length(trim(store_name)) between 2 and 120),
 store_slug text not null check(store_slug ~ '^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$'),
 description text,
 status text not null default 'submitted' check(status in ('submitted','in_review','approved','rejected')),
 review_notes text,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(user_id),
 unique(store_slug)
);
alter table public.mp_seller_applications enable row level security;
revoke all on public.mp_seller_applications from anon,authenticated;
grant all on public.mp_seller_applications to service_role;
commit;