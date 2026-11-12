alter table public.school_student_access_outbox
  drop constraint if exists school_student_access_outbox_status_check;
alter table public.school_student_access_outbox
  add constraint school_student_access_outbox_status_check check (status in ('pending','sending','sent','failed'));
create index if not exists school_student_access_outbox_sending_idx
  on public.school_student_access_outbox(next_attempt_at) where status='sending';
