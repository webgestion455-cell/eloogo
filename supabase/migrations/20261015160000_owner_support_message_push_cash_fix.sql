-- Restrict ElooGo support to business owners and deliver chat notifications
-- as in-app + push only. Also fix cash collection: payment_mode is a platform
-- accounting field and accepts only 'direct' or 'platform'; cash is payment_method.

drop policy if exists "support conversation participants can read" on public.eloogo_support_conversations;
create policy "support conversation participants can read"
on public.eloogo_support_conversations for select to authenticated
using (
  public.claim_platform_support()
  or exists (
    select 1 from public.tenant_members m
    where m.tenant_id = eloogo_support_conversations.tenant_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  )
);

drop policy if exists "tenant members can start support conversations" on public.eloogo_support_conversations;
create policy "tenant owners can start support conversations"
on public.eloogo_support_conversations for insert to authenticated
with check (
  created_by = auth.uid()
  and exists (
    select 1 from public.tenant_members m
    where m.tenant_id = eloogo_support_conversations.tenant_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  )
);

drop policy if exists "support message participants can read" on public.eloogo_support_messages;
create policy "support message participants can read"
on public.eloogo_support_messages for select to authenticated
using (
  public.claim_platform_support()
  or exists (
    select 1 from public.tenant_members m
    where m.tenant_id = eloogo_support_messages.tenant_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  )
);

drop policy if exists "participants can send support messages" on public.eloogo_support_messages;
create policy "participants can send support messages"
on public.eloogo_support_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = eloogo_support_messages.conversation_id
      and c.tenant_id = eloogo_support_messages.tenant_id
      and c.status in ('open','in_progress','waiting')
      and (
        (eloogo_support_messages.sender_type = 'business' and exists (
          select 1 from public.tenant_members m
          where m.tenant_id = c.tenant_id and m.user_id = auth.uid() and m.role = 'owner'
        ))
        or (eloogo_support_messages.sender_type = 'eloogo' and public.claim_platform_support())
      )
  )
);

-- Every internal message notifies the other active participants. Public-site chat
-- messages notify members with the customer-chat permission. The dispatch worker
-- suppresses email for these event keys and sends push when a device is subscribed.
create or replace function public.notify_tenant_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_type text;
  v_title text;
  v_slug text;
  v_tenant_name text;
  v_sector text;
  v_sender_name text;
  v_recipient record;
begin
  select c.type, c.title, t.slug, t.name, t.sector
    into v_type, v_title, v_slug, v_tenant_name, v_sector
  from public.tenant_conversations c
  join public.tenants t on t.id = c.tenant_id
  where c.id = new.conversation_id and c.tenant_id = new.tenant_id;

  if not found or v_slug is null then return new; end if;

  if v_type in ('internal_direct','internal_group') and new.sender_type = 'member' then
    select coalesce(nullif(tm.display_name,''), tm.role, 'Un membre')
      into v_sender_name
    from public.tenant_members tm
    where tm.tenant_id = new.tenant_id and tm.user_id = new.sender_id;

    for v_recipient in
      select p.user_id
      from public.tenant_conversation_participants p
      left join public.notification_preferences np
        on np.user_id = p.user_id and np.tenant_id = p.tenant_id
      where p.conversation_id = new.conversation_id
        and p.tenant_id = new.tenant_id
        and p.user_id <> new.sender_id
        and p.left_at is null
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'message.internal',
        case when v_type = 'internal_group' then 'Nouveau message de groupe' else 'Nouveau message privé' end,
        left(coalesce(v_sender_name,'Un membre') || ' : ' || new.body, 400),
        '/app/' || v_slug || '/messages', 'message', new.id
      );
    end loop;
  elsif v_type = 'customer_chat' and new.sender_type = 'visitor' then
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and coalesce(np.in_app_enabled, true)
        and (
          tm.role in ('owner','admin','manager','director')
          or exists (
            select 1 from public.role_permissions rp
            where rp.sector = v_sector and rp.role = tm.role
              and rp.permission = 'messages.manage'
          )
        )
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'chat.customer',
        'Nouveau message depuis votre site',
        left(coalesce(v_title,'Un visiteur') || ' : ' || new.body, 400),
        '/app/' || v_slug || '/chat-clients', 'message', new.id
      );
    end loop;
  end if;
  return new;
end;
$function$;
revoke all on function public.notify_tenant_message_recipients() from public, anon, authenticated;
drop trigger if exists tenant_messages_notify_recipients on public.tenant_messages;
create trigger tenant_messages_notify_recipients
after insert on public.tenant_messages
for each row execute function public.notify_tenant_message_recipients();

-- Notify platform support agents about a new business message, and notify the
-- business owner when ElooGo replies. These event keys are also never emailed.
create or replace function public.notify_eloogo_support_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_slug text;
  v_tenant_name text;
  v_recipient record;
begin
  select t.slug, t.name into v_slug, v_tenant_name
  from public.tenants t where t.id = new.tenant_id;

  if v_slug is null then return new; end if;

  if new.sender_type = 'business' then
    for v_recipient in
      select ur.user_id
      from public.user_roles ur
      left join public.platform_notification_preferences pnp on pnp.user_id = ur.user_id
      where ur.role in ('admin','support')
        and ur.user_id <> new.sender_id
        and coalesce(pnp.in_app_enabled, true)
    loop
      insert into public.platform_notifications(user_id,event_key,title,body,action_url)
      values (
        v_recipient.user_id, 'support.business_message',
        'Nouveau message d’une entreprise',
        left(v_tenant_name || ' : ' || new.body, 400),
        '/support'
      );
    end loop;
  elsif new.sender_type = 'eloogo' then
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and tm.role = 'owner'
        and tm.user_id <> new.sender_id
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'support.owner_reply',
        'Nouvelle réponse du support ElooGo',
        left(new.body, 400),
        '/app/' || v_slug, 'support', new.conversation_id
      );
    end loop;
  end if;
  return new;
end;
$function$;
revoke all on function public.notify_eloogo_support_message_recipients() from public, anon, authenticated;
drop trigger if exists eloogo_support_message_notify_recipients on public.eloogo_support_messages;
create trigger eloogo_support_message_notify_recipients
after insert on public.eloogo_support_messages
for each row execute function public.notify_eloogo_support_message_recipients();

-- The old value 'cash_on_delivery' violates orders_payment_mode_check. Cash is
-- represented by payment_method='cash'; payment_mode remains direct/platform.
create or replace function public.driver_confirm_cash_payment(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_order public.orders%rowtype;
  v_driver_user uuid;
begin
  select o.* into v_order
  from public.orders o
  where o.id = p_order
  for update;

  if not found then raise exception 'not_found'; end if;

  select d.user_id into v_driver_user
  from public.drivers d
  where d.id = v_order.driver_id and d.tenant_id = v_order.tenant_id;

  if v_driver_user is distinct from auth.uid()
     and not public.has_tenant_permission(v_order.tenant_id, 'delivery.manage') then
    raise exception 'forbidden'; 
  end if;
  if v_order.type <> 'delivery' then raise exception 'not_delivery_order'; end if;
  if lower(coalesce(v_order.payment_method, '')) not in ('cash','espèces','especes') then
    raise exception 'cash_payment_only'; 
  end if;
  if v_order.status not in ('out_for_delivery','delivered') then raise exception 'invalid_transition'; end if;
  if v_order.payment_status = 'paid' then
    return jsonb_build_object('ok', true, 'already_paid', true);
  end if;
  if v_order.payment_status not in ('unpaid','pending','failed','cancelled') then
    raise exception 'payment_state_not_confirmable';
  end if;

  update public.orders
     set payment_status = 'paid',
         payment_reference = coalesce(nullif(payment_reference,''), 'cash-collected-by-driver'),
         updated_at = now()
   where id = p_order;

  return jsonb_build_object('ok', true, 'already_paid', false);
end;
$function$;
revoke all on function public.driver_confirm_cash_payment(uuid) from public, anon;
grant execute on function public.driver_confirm_cash_payment(uuid) to authenticated, service_role;
