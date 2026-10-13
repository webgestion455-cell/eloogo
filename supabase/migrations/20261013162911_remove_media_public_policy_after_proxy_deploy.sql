-- The new server-side media proxy is deployed to production. Public clients must
-- not be able to read arbitrary objects directly from the private media bucket.
DROP POLICY IF EXISTS "media public read" ON storage.objects;
