-- Keep invitation preview and acceptance in agreement about expiration.
-- Existing invitations are given a seven-day lifetime based on their creation time.
begin;

alter table public.invitations
  add column if not exists expires_at timestamptz;

update public.invitations
set expires_at = created_at + interval '7 days'
where expires_at is null;

alter table public.invitations
  alter column expires_at set default (now() + interval '7 days'),
  alter column expires_at set not null;

create or replace function public.get_invitation_preview(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  inv record;
  t record;
begin
  select * into inv
  from public.invitations
  where token = p_token and accepted_at is null;

  if inv is null then
    return jsonb_build_object('valid', false, 'reason', 'Invitation introuvable ou déjà utilisée.');
  end if;

  if inv.expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'Cette invitation a expiré.');
  end if;

  select * into t from public.tenants where id = inv.tenant_id;
  if t is null then
    return jsonb_build_object('valid', false, 'reason', 'Entreprise introuvable.');
  end if;

  return jsonb_build_object(
    'valid', true,
    'email', inv.email,
    'role', inv.role,
    'tenant_name', t.name,
    'tenant_slug', t.slug,
    'tenant_sector', t.sector
  );
end
$function$;

create or replace function public.accept_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  inv record;
  em text;
  s text;
begin
  select email into em from auth.users where id = auth.uid();

  select * into inv
  from public.invitations
  where token = p_token and accepted_at is null
  for update;

  if auth.uid() is null
     or inv is null
     or lower(trim(inv.email)) is distinct from lower(trim(em))
     or inv.expires_at <= now() then
    raise exception 'invalid_invitation';
  end if;

  insert into public.tenant_members (tenant_id, user_id, role)
  values (inv.tenant_id, auth.uid(), inv.role)
  on conflict (tenant_id, user_id) do update set role = excluded.role;

  update public.invitations
  set accepted_at = now()
  where id = inv.id and accepted_at is null and expires_at > now();

  if inv.role = 'driver' then
    insert into public.drivers (tenant_id, name, user_id)
    values (inv.tenant_id, split_part(em, '@', 1), auth.uid())
    on conflict do nothing;
  end if;

  perform public.write_audit(
    inv.tenant_id,
    'member.accepted_invite',
    'tenant_members',
    jsonb_build_object('email', em, 'role', inv.role)
  );

  select slug into s from public.tenants where id = inv.tenant_id;
  return jsonb_build_object('slug', s);
end
$function$;

commit;
