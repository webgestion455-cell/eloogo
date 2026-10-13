-- Temporary compatibility rollback: the currently deployed worker still uses the
-- anon storage client. Remove this policy again only after the new media proxy
-- has been deployed to production.
CREATE POLICY "media public read"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id = 'media'::text);
