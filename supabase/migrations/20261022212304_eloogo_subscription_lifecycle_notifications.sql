create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create or replace function public.normalize_essential_subscription_period()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.plan_code = 'essentiel' then
    new.current_period_end := null;
    new.cancel_at_period_end := false;
  end if;
  return new;
end;
$$;

drop trigger if exists normalize_essential_subscription_period on public.subscriptions;
create trigger normalize_essential_subscription_period
before insert or update of plan_code, current_period_end, cancel_at_period_end
on public.subscriptions for each row
execute function public.normalize_essential_subscription_period();

update public.subscriptions
set current_period_end = null, cancel_at_period_end = false
where plan_code = 'essentiel' and current_period_end is not null;

create or replace function public.effective_plan(_tenant uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select s.plan_code
    from public.subscriptions s
    where s.tenant_id = _tenant
      and (
        (s.status in ('active','trialing') and (s.current_period_end is null or s.current_period_end > now()))
        or (s.status = 'past_due' and s.plan_code <> 'essentiel'
            and s.current_period_end is not null
            and s.current_period_end + interval '3 days' > now())
      )
    order by s.created_at desc limit 1
  ), 'essentiel')
$$;

create or replace function public.enqueue_subscription_notice(
  p_tenant_id uuid, p_subscription_id uuid, p_event_key text, p_title text, p_body text
)
returns void language plpgsql security definer set search_path = public as $$
declare v_slug text; v_owner record;
begin
  select slug into v_slug from public.tenants where id = p_tenant_id;
  if v_slug is null then return; end if;
  for v_owner in
    select tm.user_id
    from public.tenant_members tm
    left join public.notification_preferences np
      on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
    where tm.tenant_id = p_tenant_id and tm.role = 'owner'
      and coalesce(np.in_app_enabled, true)
  loop
    if not exists (
      select 1 from public.notifications n
      where n.user_id = v_owner.user_id and n.entity_id = p_subscription_id and n.event_key = p_event_key
    ) then
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (p_tenant_id,v_owner.user_id,left(p_event_key,120),left(p_title,140),
        left(p_body,400),'/app/' || v_slug || '/billing','subscription',p_subscription_id);
    end if;
  end loop;
end;
$$;

create or replace function public.notify_subscription_lifecycle_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text; v_end text;
begin
  if tg_op = 'INSERT' then
    select name into v_name from public.plans where code = new.plan_code;
    if new.plan_code = 'essentiel' then
      perform public.enqueue_subscription_notice(new.tenant_id,new.id,'account.welcome',
        'Bienvenue sur ElooGo',
        'Votre espace est créé. Le plan Essentiel est gratuit à vie, sans expiration ni paiement requis.');
    elsif new.status = 'trialing' then
      v_end := coalesce(to_char(new.current_period_end at time zone 'UTC','DD/MM/YYYY "à" HH24:MI'),'dans 14 jours');
      perform public.enqueue_subscription_notice(new.tenant_id,new.id,'account.welcome',
        'Bienvenue sur ElooGo — votre essai est activé',
        'Votre essai ' || coalesce(v_name,new.plan_code) || ' de 14 jours est activé jusqu’au ' || v_end || ' UTC. Aucun paiement automatique n’est déclenché. À la fin, votre espace repassera au plan Essentiel gratuit si vous ne souscrivez pas.');
    end if;
  elsif tg_op = 'UPDATE' and new.status = 'active' and new.plan_code <> 'essentiel'
        and (old.status is distinct from new.status or old.plan_code is distinct from new.plan_code) then
    select name into v_name from public.plans where code = new.plan_code;
    perform public.enqueue_subscription_notice(new.tenant_id,new.id,'subscription.activated',
      'Votre abonnement ElooGo est activé',
      'Le plan ' || coalesce(v_name,new.plan_code) || ' est maintenant actif. Consultez Facturation pour suivre votre période et vos prochaines échéances.');
  end if;
  return new;
end;
$$;

drop trigger if exists subscription_lifecycle_write_notice on public.subscriptions;
create trigger subscription_lifecycle_write_notice
after insert or update of status, plan_code on public.subscriptions
for each row execute function public.notify_subscription_lifecycle_write();

create or replace function public.dispatch_subscription_lifecycle_notifications()
returns integer language plpgsql security definer set search_path = public as $$
declare
  s record; v_plan_name text; v_count integer := 0; v_event text;
  v_title text; v_body text; v_days integer; v_end_label text;
begin
  for s in
    select sub.*, t.name as tenant_name, t.slug
    from public.subscriptions sub join public.tenants t on t.id = sub.tenant_id
    where sub.plan_code <> 'essentiel' and sub.current_period_end is not null
      and sub.status in ('trialing','active','past_due')
  loop
    select name into v_plan_name from public.plans where code = s.plan_code;
    v_end_label := to_char(s.current_period_end at time zone 'UTC','DD/MM/YYYY "à" HH24:MI') || ' UTC';
    if s.status in ('trialing','active') then
      for v_days in select unnest(array[7,3,1]) loop
        if s.current_period_end > now() + make_interval(days => v_days - 1)
           and s.current_period_end <= now() + make_interval(days => v_days) then
          if s.status = 'trialing' then
            v_event := 'subscription.trial_' || v_days || '_days';
            v_title := case v_days when 7 then 'Votre essai se termine dans 7 jours' when 3 then 'Plus que 3 jours d’essai' else 'Dernier jour de votre essai ElooGo' end;
            v_body := 'Votre essai ' || coalesce(v_plan_name,s.plan_code) || ' se termine le ' || v_end_label || '. Pour conserver les fonctions payantes, activez ce plan depuis Facturation. Sans souscription, votre espace repassera au plan Essentiel gratuit ; vos données seront conservées et aucun paiement automatique ne sera effectué.';
          else
            v_event := 'subscription.period_' || v_days || '_days';
            v_title := case v_days when 7 then 'Votre période payée se termine dans 7 jours' when 3 then 'Votre période payée se termine dans 3 jours' else 'Votre période payée se termine demain' end;
            v_body := 'La période du plan ' || coalesce(v_plan_name,s.plan_code) || ' se termine le ' || v_end_label || '. Consultez Facturation pour renouveler manuellement si vous souhaitez conserver les fonctions payantes. Aucune facturation automatique n’est présumée par cette notification.';
            if s.cancel_at_period_end then v_body := v_body || ' La fin de période est déjà programmée ; réactivez l’abonnement avant cette date si vous souhaitez le conserver.'; end if;
          end if;
          perform public.enqueue_subscription_notice(s.tenant_id,s.id,v_event,v_title,v_body);
          v_count := v_count + 1;
        end if;
      end loop;
    end if;

    if s.status = 'trialing' and s.current_period_end <= now() then
      update public.subscriptions set status = 'canceled' where id = s.id and status = 'trialing';
      perform public.enqueue_subscription_notice(s.tenant_id,s.id,'subscription.trial_expired',
        'Votre essai gratuit est terminé',
        'Votre essai ' || coalesce(v_plan_name,s.plan_code) || ' est arrivé à son terme. Votre espace reste accessible avec le plan Essentiel gratuit ; les fonctions payantes sont suspendues, mais vos données sont conservées. Vous pouvez activer un plan payant à tout moment.');
      v_count := v_count + 1;
    elsif s.status = 'active' and s.current_period_end <= now() then
      if s.cancel_at_period_end then
        update public.subscriptions set status = 'canceled' where id = s.id and status = 'active';
        perform public.enqueue_subscription_notice(s.tenant_id,s.id,'subscription.period_ended',
          'Votre période payée est terminée',
          'La période payée est terminée comme prévu. Votre espace continue sur le plan Essentiel gratuit. Vos données sont conservées et vous pouvez reprendre un abonnement à tout moment.');
      else
        update public.subscriptions set status = 'past_due' where id = s.id and status = 'active';
        perform public.enqueue_subscription_notice(s.tenant_id,s.id,'subscription.payment_due',
          'Votre période payée est arrivée à échéance',
          'Votre période payée est terminée. Une période de grâce de 3 jours est appliquée pour vous permettre de régulariser. Si le renouvellement n’est pas effectué pendant ce délai, votre espace repassera au plan Essentiel gratuit. Vos données restent conservées.');
      end if;
      v_count := v_count + 1;
    elsif s.status = 'past_due' and s.current_period_end + interval '3 days' <= now() then
      update public.subscriptions set status = 'canceled' where id = s.id and status = 'past_due';
      perform public.enqueue_subscription_notice(s.tenant_id,s.id,'subscription.grace_ended',
        'La période de grâce est terminée',
        'Le renouvellement n’a pas été enregistré pendant les 3 jours de grâce. Votre espace utilise maintenant le plan Essentiel gratuit. Vos données restent conservées ; vous pouvez réactiver un plan payant depuis Facturation.');
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.enqueue_subscription_notice(uuid,uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.notify_subscription_lifecycle_write() from public, anon, authenticated;
revoke all on function public.dispatch_subscription_lifecycle_notifications() from public, anon, authenticated;
grant execute on function public.dispatch_subscription_lifecycle_notifications() to postgres;

do $$
declare v_job record;
begin
  for v_job in select jobid from cron.job where jobname = 'eloogo-subscription-lifecycle' loop
    perform cron.unschedule(v_job.jobid);
  end loop;
  perform cron.schedule('eloogo-subscription-lifecycle','15 * * * *','select public.dispatch_subscription_lifecycle_notifications();');
end;
$$;
