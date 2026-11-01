-- Public read-only logo assets for the official ElooGo platform email identity.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eloogo-email-brand-assets', 'eloogo-email-brand-assets', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Platform admins upload ElooGo email brand assets" on storage.objects;
create policy "Platform admins upload ElooGo email brand assets"
on storage.objects for insert to authenticated
with check (bucket_id = 'eloogo-email-brand-assets' and public.has_role(auth.uid(), 'admin'));

drop policy if exists "Platform admins update ElooGo email brand assets" on storage.objects;
create policy "Platform admins update ElooGo email brand assets"
on storage.objects for update to authenticated
using (bucket_id = 'eloogo-email-brand-assets' and public.has_role(auth.uid(), 'admin'))
with check (bucket_id = 'eloogo-email-brand-assets' and public.has_role(auth.uid(), 'admin'));

drop policy if exists "Platform admins delete ElooGo email brand assets" on storage.objects;
create policy "Platform admins delete ElooGo email brand assets"
on storage.objects for delete to authenticated
using (bucket_id = 'eloogo-email-brand-assets' and public.has_role(auth.uid(), 'admin'));

update public.platform_settings
set email_brand_logo_url = 'https://eloogo.app/email-logo.svg'
where id = 1 and nullif(btrim(email_brand_logo_url), '') is null;
