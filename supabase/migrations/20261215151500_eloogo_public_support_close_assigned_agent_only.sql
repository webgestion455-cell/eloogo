drop policy if exists "platform support updates public support conversations" on public.eloogo_public_support_conversations;
create policy "assigned platform support agent updates public support conversations"
on public.eloogo_public_support_conversations for update to authenticated
using (public.claim_platform_support() and (assigned_to=auth.uid() or public.has_role(auth.uid(),'admin'::public.app_role)))
with check (public.claim_platform_support() and (assigned_to=auth.uid() or public.has_role(auth.uid(),'admin'::public.app_role)));