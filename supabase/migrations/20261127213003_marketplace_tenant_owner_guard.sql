create or replace function public.submit_marketplace_seller_application(
 p_seller_type text,p_business_name text,p_contact_name text,p_contact_phone text,
 p_email text default null,p_country text default 'BJ',p_city text default null,p_description text default null,
 p_existing_tenant_id uuid default null,p_terms_accepted boolean default false
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'authentication_required'; end if;
 if p_terms_accepted is not true then raise exception 'marketplace_terms_required'; end if;
 if p_seller_type not in ('external','eloogo') then raise exception 'invalid_seller_type'; end if;
 if length(trim(coalesce(p_business_name,''))) not between 2 and 120 or length(trim(coalesce(p_contact_name,''))) not between 2 and 120 or length(trim(coalesce(p_contact_phone,''))) not between 6 and 40 then raise exception 'invalid_application'; end if;
 if p_seller_type='eloogo' then
  if p_existing_tenant_id is null or not exists(select 1 from public.tenant_members where tenant_id=p_existing_tenant_id and user_id=auth.uid() and role='owner') then raise exception 'tenant_owner_required'; end if;
 elsif p_existing_tenant_id is not null then raise exception 'unexpected_tenant'; end if;
 insert into public.marketplace_seller_applications(user_id,seller_type,business_name,contact_name,contact_phone,email,country,city,description,existing_tenant_id,terms_accepted_at)
 values(auth.uid(),p_seller_type,trim(p_business_name),trim(p_contact_name),trim(p_contact_phone),nullif(trim(coalesce(p_email,'')),''),upper(left(coalesce(p_country,'BJ'),2)),nullif(trim(coalesce(p_city,'')),''),nullif(trim(coalesce(p_description,'')),''),p_existing_tenant_id,now())
 on conflict(user_id) do update set seller_type=excluded.seller_type,business_name=excluded.business_name,contact_name=excluded.contact_name,contact_phone=excluded.contact_phone,email=excluded.email,country=excluded.country,city=excluded.city,description=excluded.description,existing_tenant_id=excluded.existing_tenant_id,terms_accepted_at=now(),status='pending',review_note=null,reviewed_by=null,reviewed_at=null,updated_at=now()
 returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.submit_marketplace_seller_application(text,text,text,text,text,text,text,text,uuid,boolean) from public,anon;
grant execute on function public.submit_marketplace_seller_application(text,text,text,text,text,text,text,text,uuid,boolean) to authenticated;
create or replace function public.marketplace_review_seller_application(p_application uuid,p_decision text,p_note text default null,p_commission numeric default 5)
returns uuid language plpgsql security definer set search_path=public as $$
declare a public.marketplace_seller_applications%rowtype; sid uuid; base_slug text; final_slug text; n int:=0;
begin
 if not public.marketplace_is_staff('marketplace.sellers') then raise exception 'forbidden'; end if;
 if p_decision not in ('approved','rejected','needs_info') or p_commission<0 or p_commission>50 then raise exception 'invalid_review'; end if;
 select * into a from public.marketplace_seller_applications where id=p_application for update;
 if not found then raise exception 'application_not_found'; end if;
 update public.marketplace_seller_applications set status=p_decision,review_note=nullif(trim(coalesce(p_note,'')),''),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_application;
 if p_decision<>'approved' then return null; end if;
 if a.seller_type='eloogo' then
  if not exists(select 1 from public.tenant_members where tenant_id=a.existing_tenant_id and user_id=a.user_id and role='owner') then raise exception 'tenant_owner_required'; end if;
  select slug into final_slug from public.tenants where id=a.existing_tenant_id and status='active';
  if final_slug is null then raise exception 'tenant_not_active'; end if;
 else
  base_slug:=trim(both '-' from lower(regexp_replace(a.business_name,'[^a-zA-Z0-9]+','-','g')));
  if length(base_slug)<3 then base_slug:='boutique-'||substr(a.id::text,1,8); end if;
  final_slug:=left(base_slug,55);
  while exists(select 1 from public.marketplace_sellers where store_slug=final_slug) loop n:=n+1; final_slug:=left(base_slug,50)||'-'||n::text; end loop;
 end if;
 insert into public.marketplace_sellers(owner_user_id,tenant_id,seller_type,store_name,store_slug,description,country,city,contact_phone,status,commission_rate,verified_at)
 values(a.user_id,a.existing_tenant_id,a.seller_type,a.business_name,final_slug,a.description,a.country,a.city,a.contact_phone,'active',p_commission,now())
 on conflict(tenant_id) do update set owner_user_id=excluded.owner_user_id,status='active',commission_rate=excluded.commission_rate,verified_at=now()
 returning id into sid;
 return sid;
end; $$;
revoke all on function public.marketplace_review_seller_application(uuid,text,text,numeric) from public,anon;
grant execute on function public.marketplace_review_seller_application(uuid,text,text,numeric) to authenticated;