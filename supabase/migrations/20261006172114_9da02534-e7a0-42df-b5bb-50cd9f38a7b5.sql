create table public.platform_settings (id int primary key default 1 check (id = 1), maintenance boolean not null default false, maintenance_message text, updated_at timestamptz not null default now());
grant select on public.platform_settings to anon, authenticated; grant update on public.platform_settings to authenticated; grant all on public.platform_settings to service_role;
alter table public.platform_settings enable row level security;
create policy "ps read" on public.platform_settings for select to anon, authenticated using (true);
create policy "ps admin update" on public.platform_settings for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
insert into public.platform_settings (id) values (1);

create table public.contact_messages (id uuid primary key default gen_random_uuid(), name text not null, email text not null, company text, phone text, topic text, message text not null, handled boolean not null default false, created_at timestamptz not null default now());
grant select, update, delete on public.contact_messages to authenticated; grant all on public.contact_messages to service_role;
alter table public.contact_messages enable row level security;
create policy "cm admin" on public.contact_messages for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create or replace function public.submit_contact(p_name text, p_email text, p_company text, p_phone text, p_topic text, p_message text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if char_length(coalesce(trim(p_name),'')) not between 2 and 100 then raise exception 'invalid_name'; end if;
  if coalesce(p_email,'') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_email) > 200 then raise exception 'invalid_email'; end if;
  if char_length(coalesce(trim(p_message),'')) not between 10 and 3000 then raise exception 'invalid_message'; end if;
  if (select count(*) from public.contact_messages where lower(email) = lower(p_email) and created_at > now() - interval '10 minutes') >= 3 then raise exception 'rate_limited'; end if;
  insert into public.contact_messages (name, email, company, phone, topic, message)
  values (trim(p_name), trim(p_email), left(nullif(trim(p_company),''),120), left(nullif(trim(p_phone),''),30), left(nullif(p_topic,''),60), trim(p_message));
end $$;
grant execute on function public.submit_contact(text,text,text,text,text,text) to anon, authenticated;

alter table public.plans add column if not exists price_yearly numeric not null default 0;
update public.plans set price_yearly = round(price_monthly * 10);
create policy "plans admin update" on public.plans for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
grant update on public.plans to authenticated;

alter table public.subscriptions add column if not exists billing_cycle text not null default 'monthly';

create policy "media public read" on storage.objects for select to anon, authenticated using (bucket_id = 'media');
create policy "media member write" on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_tenant_member(((storage.foldername(name))[1])::uuid));
create policy "media member delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_tenant_member(((storage.foldername(name))[1])::uuid));