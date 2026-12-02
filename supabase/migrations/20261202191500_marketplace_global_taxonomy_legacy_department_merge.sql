-- Consolidate legacy seed departments into the new global taxonomy without deleting category IDs.
begin;
update public.mp_categories
set name_fr='Bébé, enfants & jouets', name_en='Baby, kids & toys', sort_order=700, enabled=true
where slug='toys-baby';
update public.mp_categories
set parent_id=(select id from public.mp_categories where slug='toys-baby')
where slug in ('baby-kids','toys-games');
update public.mp_categories
set parent_id=(select id from public.mp_categories where slug='office-business')
where slug='office-supplies';
commit;
