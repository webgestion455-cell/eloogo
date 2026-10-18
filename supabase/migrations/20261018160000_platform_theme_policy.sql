-- Global light/dark policy controlled exclusively by the platform Super Admin.
alter table public.platform_settings
  add column if not exists theme_mode text not null default 'both';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_theme_mode_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_theme_mode_check
      check (theme_mode in ('light', 'dark', 'both'));
  end if;
end $$;

create or replace function public.get_platform_theme_mode()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select ps.theme_mode from public.platform_settings ps where ps.id = 1), 'both');
$$;

revoke all on function public.get_platform_theme_mode() from public;
grant execute on function public.get_platform_theme_mode() to anon, authenticated;

create or replace function public.admin_set_platform_theme_mode(p_mode text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden';
  end if;
  if p_mode not in ('light', 'dark', 'both') then
    raise exception 'invalid_theme_mode';
  end if;

  update public.platform_settings
    set theme_mode = p_mode, updated_at = now()
    where id = 1;

  if not found then
    raise exception 'platform_settings_missing';
  end if;

  perform public.platform_log('platform.theme_mode_changed', jsonb_build_object('theme_mode', p_mode));
end;
$$;

revoke all on function public.admin_set_platform_theme_mode(text) from public, anon;
grant execute on function public.admin_set_platform_theme_mode(text) to authenticated;
