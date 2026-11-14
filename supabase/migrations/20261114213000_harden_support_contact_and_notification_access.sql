-- Apply the active support-team access gate to contact requests and support notifications.
drop policy if exists "contact_reply_insert_platform_staff" on public.contact_message_replies;
create policy "contact_reply_insert_platform_staff" on public.contact_message_replies
for insert to authenticated
with check (author_id = auth.uid() and public.claim_platform_support());
drop policy if exists "contact_reply_read_platform_staff" on public.contact_message_replies;
create policy "contact_reply_read_platform_staff" on public.contact_message_replies
for select to authenticated using (public.claim_platform_support());

drop policy if exists "contact_messages_platform_support_select" on public.contact_messages;
create policy "contact_messages_platform_support_select" on public.contact_messages
for select to authenticated using (public.claim_platform_support());
drop policy if exists "contact_messages_platform_support_update" on public.contact_messages;
create policy "contact_messages_platform_support_update" on public.contact_messages
for update to authenticated using (public.claim_platform_support())
with check (public.claim_platform_support());

drop policy if exists "platform_notifications_read_self_support" on public.platform_notifications;
create policy "platform_notifications_read_self_support" on public.platform_notifications
for select to authenticated
using (user_id = auth.uid() and public.claim_platform_support());
drop policy if exists "platform_notifications_update_self_support" on public.platform_notifications;
create policy "platform_notifications_update_self_support" on public.platform_notifications
for update to authenticated
using (user_id = auth.uid() and public.claim_platform_support())
with check (user_id = auth.uid() and public.claim_platform_support());
