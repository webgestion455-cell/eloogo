begin;
create or replace function public.mp_admin_review_saas_payout(
 p_actor_user_id uuid,p_payout_request_id uuid,p_status text,p_reason text
) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.payout_requests;
begin
 if p_actor_user_id is null or not public.has_role(p_actor_user_id,'admin') then raise exception 'forbidden'; end if;
 if p_status not in ('approved','rejected') then raise exception 'invalid_payout_review_status'; end if;
 if p_status='rejected' and length(trim(coalesce(p_reason,'')))<3 then raise exception 'invalid_rejection_reason'; end if;
 select * into v from public.payout_requests where id=p_payout_request_id for update;
 if not found then raise exception 'payout_not_found'; end if;
 if v.status not in ('pending','approved','processing') then raise exception 'payout_not_pending'; end if;
 update public.payout_requests set status=p_status,
   rejection_reason=case when p_status='rejected' then left(trim(p_reason),500) else null end,
   processed_at=case when p_status='rejected' then now() else null end,updated_at=now()
 where id=p_payout_request_id;
 perform public.platform_log(case when p_status='approved' then 'payout.approved' else 'payout.rejected' end,
   jsonb_build_object('payout',p_payout_request_id,'tenant',v.tenant_id,'amount',v.amount,'currency',v.currency,'reason',left(coalesce(p_reason,''),500)));
 return true;
end;$$;

create or replace function public.mp_admin_complete_saas_payout(
 p_actor_user_id uuid,p_payout_request_id uuid,p_reference text
) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v public.payout_requests;v_reference text:=trim(coalesce(p_reference,''));
begin
 if p_actor_user_id is null or not public.has_role(p_actor_user_id,'admin') then raise exception 'forbidden'; end if;
 if length(v_reference)<3 or length(v_reference)>160 then raise exception 'invalid_reference'; end if;
 select * into v from public.payout_requests where id=p_payout_request_id for update;
 if not found then raise exception 'payout_not_found'; end if;
 if v.status not in ('approved','processing') then raise exception 'payout_not_pending'; end if;
 update public.payout_requests set status='completed',reference=v_reference,processed_at=now(),updated_at=now()
 where id=p_payout_request_id;
 insert into public.ledger_entries(tenant_id,kind,amount,currency,method,reference,label,reconciled,occurred_at,created_by)
 values(v.tenant_id,'payout',v.amount,v.currency,v.method,v_reference,
   'Retrait validé · '||case when v.method='mobile_money' then coalesce(v.recipient_operator,'Mobile Money') else 'Virement bancaire' end,
   true,now(),p_actor_user_id);
 perform public.platform_log('payout.completed',
   jsonb_build_object('payout',v.id,'tenant',v.tenant_id,'amount',v.amount,'currency',v.currency,'reference',v_reference));
 return true;
end;$$;

revoke all on function public.mp_admin_review_saas_payout(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.mp_admin_complete_saas_payout(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mp_admin_review_saas_payout(uuid,uuid,text,text) to service_role;
grant execute on function public.mp_admin_complete_saas_payout(uuid,uuid,text) to service_role;
commit;