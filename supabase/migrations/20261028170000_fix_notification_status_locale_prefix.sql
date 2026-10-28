-- Ensure English notification prefixes are translated back to French as well.
create or replace function public.localize_notification_status_text_final(p_text text, p_locale text)
returns text
language plpgsql immutable set search_path = public
as $$
declare
  v_text text := public.localize_notification_status_text_extended(p_text, p_locale);
  v_english boolean := lower(coalesce(p_locale,'fr')) like 'en%';
begin
  if v_english then
    v_text := regexp_replace(v_text, 'Statut du paiement\s*:', 'Payment status:', 'gi');
  else
    v_text := regexp_replace(v_text, 'Payment status\s*:', 'Statut du paiement :', 'gi');
  end if;
  return v_text;
end;
$$;

create or replace function public.localize_notification_before_insert()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_locale text;
begin
  if new.user_id is not null then select p.locale into v_locale from public.profiles p where p.id=new.user_id; end if;
  if coalesce(v_locale,'')='' and new.tenant_id is not null then select t.locale into v_locale from public.tenants t where t.id=new.tenant_id; end if;
  new.title := left(public.localize_notification_status_text_final(new.title,coalesce(v_locale,'fr')),140);
  new.body := left(public.localize_notification_status_text_final(new.body,coalesce(v_locale,'fr')),400);
  return new;
end;
$$;

update public.notifications n
set title=left(public.localize_notification_status_text_final(n.title,coalesce((select p.locale from public.profiles p where p.id=n.user_id),(select t.locale from public.tenants t where t.id=n.tenant_id),'fr')),140),
    body=left(public.localize_notification_status_text_final(n.body,coalesce((select p.locale from public.profiles p where p.id=n.user_id),(select t.locale from public.tenants t where t.id=n.tenant_id),'fr')),400);
revoke all on function public.localize_notification_status_text_final(text,text) from public, anon, authenticated;
grant execute on function public.localize_notification_status_text_final(text,text) to service_role;
revoke all on function public.localize_notification_before_insert() from public, anon, authenticated;
