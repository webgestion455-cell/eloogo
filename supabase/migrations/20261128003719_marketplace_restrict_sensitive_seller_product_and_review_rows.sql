DROP POLICY IF EXISTS "Public can read active marketplace sellers" ON public.marketplace_sellers;
CREATE POLICY marketplace_seller_owner_read
ON public.marketplace_sellers FOR SELECT TO authenticated
USING (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "Public can read published external marketplace products" ON public.marketplace_external_products;

DROP POLICY IF EXISTS marketplace_reviews_public_read ON public.marketplace_reviews;
CREATE POLICY marketplace_reviews_buyer_read
ON public.marketplace_reviews FOR SELECT TO authenticated
USING (buyer_user_id = auth.uid());

CREATE POLICY marketplace_reviews_seller_read
ON public.marketplace_reviews FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.marketplace_sellers s
    WHERE s.id = marketplace_reviews.seller_id
      AND s.owner_user_id = auth.uid()
      AND s.status = 'active'
  )
);

CREATE POLICY marketplace_reviews_admin_read
ON public.marketplace_reviews FOR SELECT TO authenticated
USING (public.marketplace_is_staff('marketplace.catalog'));
