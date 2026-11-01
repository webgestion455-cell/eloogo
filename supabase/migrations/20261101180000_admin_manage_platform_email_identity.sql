create or replace function public.admin_update_platform_email_brand(p_logo_url text,p_default_signoff text,p_default_title text) returns boolean language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
 if auth.uid() is null or not public.has_role(auth.uid(),'admin') then raise exception 'forbidden' using errcode='42501'; end if;
 if p_logo_url is not null and (length(p_logo_url)>2048 or p_logo_url !~ '^https://') then raise exception 'invalid_logo_url' using errcode='22023'; end if;
 if length(coalesce(p_default_signoff,''))>160 or length(coalesce(p_default_title,''))>160 then raise exception 'invalid_email_identity' using errcode='22023'; end if;
 update public.platform_settings set email_brand_logo_url=nullif(btrim(p_logo_url),''),email_default_signoff=coalesce(nullif(btrim(p_default_signoff),''),'Cordialement,'),email_default_title=coalesce(nullif(btrim(p_default_title),''),'Équipe ElooGo'),updated_at=now() where id=1;
 return found;
end; $$;
revoke all on function public.admin_update_platform_email_brand(text,text,text) from public,anon;
grant execute on function public.admin_update_platform_email_brand(text,text,text) to authenticated;
create or replace function public.admin_update_platform_staff_email_identity(p_user uuid,p_display_name text,p_email_title text,p_email_signoff text) returns boolean language plpgsql security definer set search_path=pg_catalog,public,auth as $$
begin
 if auth.uid() is null or not public.has_role(auth.uid(),'admin') then raise exception 'forbidden' using errcode='42501'; end if;
 if p_user is null or p_user=auth.uid() then raise exception 'invalid_staff_user' using errcode='22023'; end if;
 if length(coalesce(p_display_name,''))>120 or length(coalesce(p_email_title,''))>160 or length(coalesce(p_email_signoff,''))>160 then raise exception 'invalid_email_identity' using errcode='22023'; end if;
 update public.platform_staff set display_name=nullif(btrim(p_display_name),''),email_title=nullif(btrim(p_email_title),''),email_signoff=nullif(btrim(p_email_signoff),''),updated_at=now() where user_id=p_user;
 return found;
end; $$;
revoke all on function public.admin_update_platform_staff_email_identity(uuid,text,text,text) from public,anon;
grant execute on function public.admin_update_platform_staff_email_identity(uuid,text,text,text) to authenticated;