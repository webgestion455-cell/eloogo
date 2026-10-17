-- Secure private Supabase Realtime signaling for authenticated, active conversation participants.
-- Topic format: eloogo-call:<tenant UUID>:<conversation UUID>.
create policy eloogo_call_signals_read
  on realtime.messages
  for select
  to authenticated
  using (
    split_part(realtime.topic(), ':', 1) = 'eloogo-call'
    and exists (
      select 1
      from public.tenant_conversation_participants p
      join public.tenant_conversations c
        on c.id = p.conversation_id and c.tenant_id = p.tenant_id
      where p.tenant_id::text = split_part(realtime.topic(), ':', 2)
        and p.conversation_id::text = split_part(realtime.topic(), ':', 3)
        and p.user_id = auth.uid()
        and p.left_at is null
        and c.type = 'internal_direct'
    )
  );

create policy eloogo_call_signals_send
  on realtime.messages
  for insert
  to authenticated
  with check (
    split_part(realtime.topic(), ':', 1) = 'eloogo-call'
    and exists (
      select 1
      from public.tenant_conversation_participants p
      join public.tenant_conversations c
        on c.id = p.conversation_id and c.tenant_id = p.tenant_id
      where p.tenant_id::text = split_part(realtime.topic(), ':', 2)
        and p.conversation_id::text = split_part(realtime.topic(), ':', 3)
        and p.user_id = auth.uid()
        and p.left_at is null
        and c.type = 'internal_direct'
    )
  );
