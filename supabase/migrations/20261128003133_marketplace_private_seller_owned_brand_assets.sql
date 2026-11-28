INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES (
  'marketplace-assets',
  'marketplace-assets',
  true,
  5242880,
  ARRAY['image/jpeg','image/png','image/webp','image/avif']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Marketplace public assets readable"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'marketplace-assets');

CREATE POLICY "Marketplace sellers upload own assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'marketplace-assets'
  AND (storage.foldername(name))[1] = (
    SELECT s.id::text FROM public.marketplace_sellers s
    WHERE s.owner_user_id = auth.uid() AND s.status = 'active'
    LIMIT 1
  )
  AND metadata->>'mimetype' IN ('image/jpeg','image/png','image/webp','image/avif')
  AND COALESCE(NULLIF(metadata->>'size','')::bigint,0) BETWEEN 1 AND 5242880
);

CREATE POLICY "Marketplace sellers update own assets"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'marketplace-assets'
  AND (storage.foldername(name))[1] = (
    SELECT s.id::text FROM public.marketplace_sellers s
    WHERE s.owner_user_id = auth.uid() AND s.status = 'active'
    LIMIT 1
  )
)
WITH CHECK (
  bucket_id = 'marketplace-assets'
  AND (storage.foldername(name))[1] = (
    SELECT s.id::text FROM public.marketplace_sellers s
    WHERE s.owner_user_id = auth.uid() AND s.status = 'active'
    LIMIT 1
  )
  AND metadata->>'mimetype' IN ('image/jpeg','image/png','image/webp','image/avif')
  AND COALESCE(NULLIF(metadata->>'size','')::bigint,0) BETWEEN 1 AND 5242880
);

CREATE POLICY "Marketplace sellers delete own assets"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'marketplace-assets'
  AND (storage.foldername(name))[1] = (
    SELECT s.id::text FROM public.marketplace_sellers s
    WHERE s.owner_user_id = auth.uid() AND s.status = 'active'
    LIMIT 1
  )
);
