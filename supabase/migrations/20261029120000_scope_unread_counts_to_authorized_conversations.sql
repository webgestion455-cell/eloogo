-- Limit unread counts to customer-chat managers and actual internal conversation participants.
create or replace function public.get_tenant_unread_message_counts(p_tenant_id uuid)
returns table(conversation_id uuid, unread_count bigint)
language sql
stable
security definer
set search_path = public
as $function$
  select m.conversation_id, count(*)::bigint as unread_count
  from public.tenant_messages m
  join public.tenant_conversations c
    on c.id = m.conversation_id and c.tenant_id = m.tenant_id
  join public.tenants t on t.id = m.tenant_id
  where m.tenant_id = p_tenant_id
    and auth.uid() is not null
    and m.deleted_at is null
    and (
      (
        c.type = 'customer_chat'
        and exists (
          select 1 from public.tenant_members tm
          where tm.tenant_id = p_tenant_id and tm.user_id = auth.uid()
            and (
              tm.role in ('owner', 'admin', 'manager', 'director')
              or exists (
                select 1 from public.role_permissions rp
                where rp.sector = t.sector and rp.role = tm.role and rp.permission = 'messages.manage'
              )
            )
        )
      )
      or
      (
        c.type in ('internal_direct', 'internal_group')
        and exists (
          select 1 from public.tenant_conversation_participants p
          where p.conversation_id = c.id and p.tenant_id = p_tenant_id
            and p.user_id = auth.uid() and p.left_at is null
        )
      )
    )
    and (
      (c.type = 'customer_chat' and m.sender_type = 'visitor')
      or
      (c.type in ('internal_direct', 'internal_group')
        and m.sender_type = 'member'
        and m.sender_id is distinct from auth.uid())
    )
    and not exists (
      select 1 from public.tenant_message_reads r
      where r.message_id = m.id and r.tenant_id = m.tenant_id and r.user_id = auth.uid()
    )
  group by m.conversation_id;
$function$;
revoke all on function public.get_tenant_unread_message_counts(uuid) from public, anon;
grant execute on function public.get_tenant_unread_message_counts(uuid) to authenticated;
