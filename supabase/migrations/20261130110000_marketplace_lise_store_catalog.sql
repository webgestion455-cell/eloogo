-- ElooGo Marketplace: support professional product summaries and safe links to existing ElooGo catalog media.
begin;

alter table public.mp_products
  add column if not exists short_description text not null default '',
  add column if not exists source_record_id uuid references public.records(id) on delete set null;

create unique index if not exists mp_products_source_record_unique
  on public.mp_products(source_record_id)
  where source_record_id is not null;

-- Focused subcategories matching the real Lise Store inventory.
insert into public.mp_categories(parent_id, slug, name_en, name_fr, sort_order)
select p.id, v.slug, v.name_en, v.name_fr, v.sort_order
from (values
  ('home-living','kitchenware-cookware','Kitchenware & Cookware','Ustensiles et cuisson',11),
  ('home-living','tableware-serving','Tableware & Serving','Arts de la table et service',12),
  ('home-living','home-storage','Home Storage & Organization','Rangement et organisation',13),
  ('home-living','tools-diy','Tools & DIY','Bricolage et outillage',14),
  ('electronics','small-appliances','Small Home Appliances','Petit électroménager',21),
  ('electronics','connectivity-devices','Connectivity & Wi-Fi','Connectivité et Wi-Fi',22),
  ('electronics','drones-gadgets','Drones & Gadgets','Drones et gadgets',23),
  ('beauty-health','beauty-fragrance','Fragrance & Beauty','Parfums et beauté',31),
  ('beauty-health','wellness-massage','Wellness & Massage Accessories','Bien-être et accessoires de massage',32),
  ('toys-baby','educational-toys','Educational Toys','Jouets éducatifs',41),
  ('sports-outdoors','sports-mobility','Sports & Mobility','Sport et mobilité',51)
) as v(parent_slug,slug,name_en,name_fr,sort_order)
join public.mp_categories p on p.slug=v.parent_slug
on conflict(slug) do update set
  parent_id=excluded.parent_id,
  name_en=excluded.name_en,
  name_fr=excluded.name_fr,
  sort_order=excluded.sort_order,
  enabled=true,
  updated_at=now();

commit;
