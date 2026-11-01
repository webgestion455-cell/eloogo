alter table public.platform_customer_email_messages add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.tenant_customer_email_messages add column if not exists attachments jsonb not null default '[]'::jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'email-attachments',
  'email-attachments',
  false,
  15728640,
  array[
    'image/png','image/jpeg','image/gif','image/webp','image/avif',
    'application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel','application/vnd.ms-powerpoint',
    'application/zip','application/rtf','text/plain','text/csv',
    'audio/mpeg','audio/mp4','audio/wav','audio/ogg','video/mp4','video/webm'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

revoke all on storage.objects from anon, authenticated;
