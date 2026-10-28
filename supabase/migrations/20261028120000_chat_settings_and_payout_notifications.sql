-- ElooGo production repair: chat settings upsert permissions and payout notifications.
-- RLS policies remain the authorization boundary for tenant chat settings.
grant update (
  widget_enabled,
  welcome_message,
  accent_color,
  require_name,
  brand_logo_path,
  updated_at
) on table public.tenant_chat_settings to authenticated;

-- Payout events notify platform administrators and the relevant tenant operators.
-- This trigger only emits notifications on insert or an actual status transition.
create or replace function public.notify_payout_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_tenant_name text;
  v_slug text;
  v_event text;
  v_title text;
  v_body text;
  v_status_changed boolean := false;
begin
  select name, slug into v_tenant_name, v_slug
    from public.tenants
   where id = new.tenant_id;

  if not found then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_event := 'payout.requested';
    v_title := 'Nouvelle demande de reversement';
    v_body := left(
      coalesce(v_tenant_name, 'Entreprise') || ' · ' ||
      to_char(new.amount, 'FM999G999G999G990D00') || ' ' ||
      coalesce(new.currency, 'XOF') || ' · ' ||
      case when new.method = 'mobile_money' then 'Mobile Money' else 'Virement bancaire' end,
      400
    );

    perform public.notify_platform_admins(v_event, v_title, v_body);
    perform public.enqueue_tenant_notification(
      new.tenant_id,
      null,
      v_event,
      'Demande de reversement enregistrée',
      left('Votre demande de reversement de ' ||
        to_char(new.amount, 'FM999G999G999G990D00') || ' ' ||
        coalesce(new.currency, 'XOF') || ' est en attente de traitement.', 400),
      '/app/' || v_slug || '/finance'
    );
    return new;
  end if;

  v_status_changed := new.status is distinct from old.status;
  if not v_status_changed then
    return new;
  end if;

  if new.status = 'completed' then
    v_event := 'payout.completed';
    v_title := 'Reversement effectué';
    v_body := 'Votre reversement de ' ||
      to_char(new.amount, 'FM999G999G999G990D00') || ' ' ||
      coalesce(new.currency, 'XOF') || ' a été effectué.' ||
      case when nullif(new.reference, '') is not null then ' Référence : ' || new.reference else '' end;
  elsif new.status = 'rejected' then
    v_event := 'payout.rejected';
    v_title := 'Demande de reversement rejetée';
    v_body := 'Votre demande de reversement de ' ||
      to_char(new.amount, 'FM999G999G999G990D00') || ' ' ||
      coalesce(new.currency, 'XOF') || ' a été rejetée.' ||
      case when nullif(new.rejection_reason, '') is not null then ' Motif : ' || new.rejection_reason else '' end;
  else
    v_event := 'payout.' || new.status;
    v_title := 'Mise à jour de votre reversement';
    v_body := 'Votre demande de reversement de ' ||
      to_char(new.amount, 'FM999G999G999G990D00') || ' ' ||
      coalesce(new.currency, 'XOF') || ' : ' || new.status || '.';
  end if;

  perform public.enqueue_tenant_notification(
    new.tenant_id,
    null,
    v_event,
    left(v_title, 140),
    left(v_body, 400),
    '/app/' || v_slug || '/finance'
  );

  perform public.notify_platform_admins(
    v_event,
    left(v_title, 140),
    left(coalesce(v_tenant_name, 'Entreprise') || ' · ' || v_body, 400)
  );

  return new;
end;
$function$;

revoke all on function public.notify_payout_activity() from public, anon, authenticated;

drop trigger if exists payout_activity_notifications on public.payout_requests;
create trigger payout_activity_notifications
  after insert or update on public.payout_requests
  for each row execute function public.notify_payout_activity();
