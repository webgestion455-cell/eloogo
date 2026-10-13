-- Migrate legacy public Storage URLs to the controlled media proxy.
CREATE OR REPLACE FUNCTION public._rewrite_media_urls(v jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $function$
DECLARE
  out_value jsonb;
  text_value text;
BEGIN
  IF v IS NULL THEN
    RETURN NULL;
  END IF;

  CASE jsonb_typeof(v)
    WHEN 'string' THEN
      text_value := v #>> '{}';
      text_value := regexp_replace(
        text_value,
        '^https?://[^/]+/storage/v1/object/public/media/',
        '/api/public/media/'
      );
      RETURN to_jsonb(text_value);
    WHEN 'array' THEN
      SELECT coalesce(jsonb_agg(public._rewrite_media_urls(x)), '[]'::jsonb)
        INTO out_value
        FROM jsonb_array_elements(v) AS x;
      RETURN out_value;
    WHEN 'object' THEN
      SELECT coalesce(jsonb_object_agg(k, public._rewrite_media_urls(val)), '{}'::jsonb)
        INTO out_value
        FROM jsonb_each(v) AS e(k, val);
      RETURN out_value;
    ELSE
      RETURN v;
  END CASE;
END
$function$;

UPDATE public.sites
   SET draft = public._rewrite_media_urls(draft),
       published = public._rewrite_media_urls(published)
 WHERE draft IS NOT NULL OR published IS NOT NULL;

UPDATE public.menu_items
   SET image_url = regexp_replace(
     image_url,
     '^https?://[^/]+/storage/v1/object/public/media/',
     '/api/public/media/'
   )
 WHERE image_url ~ '^https?://[^/]+/storage/v1/object/public/media/';

UPDATE public.records
   SET data = public._rewrite_media_urls(data)
 WHERE data IS NOT NULL;

DROP FUNCTION public._rewrite_media_urls(jsonb);

CREATE OR REPLACE FUNCTION public.is_published_media(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT CASE
    WHEN p_path IS NULL OR p_path !~* '^[0-9a-f-]{36}/[\w.-]{1,120}$' THEN false
    ELSE
      EXISTS (
        SELECT 1
          FROM public.sites s
         WHERE s.published IS NOT NULL
           AND strpos(s.published::text, p_path) > 0
      )
      OR EXISTS (
        SELECT 1
          FROM public.menu_items i
         WHERE i.available
           AND strpos(coalesce(i.image_url, ''), p_path) > 0
      )
      OR EXISTS (
        SELECT 1
          FROM public.records r
         WHERE r.is_public
           AND r.kind IN ('service','faq','testimonial','article','room','product')
           AND strpos(r.data::text, p_path) > 0
      )
  END
$function$;

REVOKE ALL ON FUNCTION public.is_published_media(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_published_media(text) TO service_role;

DROP POLICY IF EXISTS "media public read" ON storage.objects;
