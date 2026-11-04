-- Notify ElooGo administrators and authorized opportunity reviewers for new career/partnership submissions.
alter table public.platform_notifications
  drop constraint if exists platform_notifications_action_url_check;

alter table public.platform_notifications
  add constraint platform_notifications_action_url_check
  check (
    action_url = any (array['/admin'::text, '/support'::text, '/admin-opportunites'::text])
    or action_url ~ '^/support[?]conversation=[0-9a-f-]{36}$'
    or action_url ~ '^/admin[?](conversation|contact)=[0-9a-f-]{36}$'
    or action_url ~ '^/admin[?]section=(business-discussions|site-visitors|contact-forms|outreach)&(conversation|contact)=[0-9a-f-]{36}$'
    or action_url ~ '^/admin[?]section=(overview|monitoring|tenants|users|staff|payouts|billing|plans|templates|appearance|flags|business-discussions|site-visitors|contact-forms|outreach|logs|payments|maintenance|email-brand)$'
  );

create or replace function public.notify_platform_opportunity_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient record;
  v_title text;
  v_body text;
begin
  v_title := case when new.kind = 'career'
    then 'Nouvelle candidature reçue'
    else 'Nouvelle proposition de partenariat'
  end;
  v_body := left(
    coalesce(new.name, 'Nouveau contact')
    || case when nullif(new.organization, '') is not null then ' · ' || new.organization else '' end
    || case when nullif(new.role, '') is not null then ' · ' || new.role else '' end,
    400
  );

  for v_recipient in
    select recipients.user_id
    from (
      select ur.user_id
      from public.user_roles ur
      where ur.role::text = 'admin'
      union
      select ps.user_id
      from public.platform_staff ps
      where ps.active = true
        and 'opportunities.manage' = any(ps.permissions)
    ) recipients
    left join public.platform_notification_preferences pref
      on pref.user_id = recipients.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id, event_key, title, body, action_url)
    values (
      v_recipient.user_id,
      'platform.opportunity.new',
      v_title,
      v_body,
      '/admin-opportunites'
    );
  end loop;
  return new;
end;
$$;

revoke all on function public.notify_platform_opportunity_submission() from public, anon, authenticated;

drop trigger if exists platform_opportunity_submission_notification on platform_private.opportunities;
create trigger platform_opportunity_submission_notification
after insert on platform_private.opportunities
for each row execute function public.notify_platform_opportunity_submission();
