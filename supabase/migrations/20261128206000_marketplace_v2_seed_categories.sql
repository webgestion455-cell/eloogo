-- Seed the initial bilingual taxonomy for the new ElooGo Marketplace.
-- Commission rates intentionally remain NULL until commercial rates are approved per category.
begin;
insert into public.mp_categories (slug, name_en, name_fr, commission_rate_bps, enabled, sort_order)
values
 ('electronics','Electronics','Électronique',null,true,10),
 ('fashion','Fashion & Accessories','Mode et accessoires',null,true,20),
 ('home-living','Home & Living','Maison et décoration',null,true,30),
 ('beauty-health','Beauty & Personal Care','Beauté et soins personnels',null,true,40),
 ('sports-outdoors','Sports & Outdoors','Sport et plein air',null,true,50),
 ('books-media','Books & Media','Livres et médias',null,true,60),
 ('toys-baby','Toys & Baby','Jouets et bébé',null,true,70),
 ('food-grocery','Food & Grocery','Alimentation et épicerie',null,true,80),
 ('automotive','Automotive','Automobile',null,true,90),
 ('office-supplies','Office Supplies','Fournitures de bureau',null,true,100)
on conflict (slug) do update set
 name_en=excluded.name_en, name_fr=excluded.name_fr, enabled=true, sort_order=excluded.sort_order;
commit;
