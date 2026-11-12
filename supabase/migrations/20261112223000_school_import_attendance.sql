alter table public.school_import_batches
  drop constraint if exists school_import_batches_entity_type_check;
alter table public.school_import_batches
  add constraint school_import_batches_entity_type_check
  check (entity_type in ('student','class','staff','grade','guardian','fee','attendance'));
