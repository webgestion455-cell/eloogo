alter table public.marketplace_sellers alter column commission_rate set default 0;
update public.marketplace_sellers set commission_rate=0,updated_at=now() where seller_type='eloogo';
create or replace function public.marketplace_review_seller_application(p_application uuid,p_decision text,p_note text default null,p_commission numeric default 0)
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