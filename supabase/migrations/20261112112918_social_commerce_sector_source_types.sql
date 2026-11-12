ALTER TABLE public.tenant_social_publications
  DROP CONSTRAINT IF EXISTS tenant_social_publications_source_type_check;

ALTER TABLE public.tenant_social_publications
  ADD CONSTRAINT tenant_social_publications_source_type_check
  CHECK (source_type = ANY (ARRAY['product'::text, 'menu_item'::text, 'room'::text, 'service'::text, 'site'::text]));
