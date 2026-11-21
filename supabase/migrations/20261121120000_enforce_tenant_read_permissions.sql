-- Align direct PostgREST reads with the same permissions used by tenant pages.
-- This prevents a member who cannot open a module from reading its data through
-- the Supabase REST API. Public-site reads continue through the existing public
-- RPCs and are not changed here.

drop policy if exists "members read" on public.customers;
create policy "customers read permission"
  on public.customers for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'customers.view'));

drop policy if exists "members read" on public.orders;
create policy "orders read permission"
  on public.orders for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'orders.view'));

drop policy if exists "delivery profile tenant read" on public.delivery_profiles;
create policy "delivery profile read permission"
  on public.delivery_profiles for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'delivery.manage'));

drop policy if exists "members read" on public.delivery_zones;
create policy "delivery zones read permission"
  on public.delivery_zones for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'delivery.manage'));

drop policy if exists "members read" on public.dining_tables;
create policy "dining tables read permission"
  on public.dining_tables for select to authenticated
  using (
    public.has_tenant_permission(tenant_id, 'reservations.manage')
    or public.has_tenant_permission(tenant_id, 'orders.manage')
  );

drop policy if exists "domains read" on public.domains;
create policy "domains read permission"
  on public.domains for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'settings.manage'));

drop policy if exists "members read" on public.drivers;
create policy "drivers read permission"
  on public.drivers for select to authenticated
  using (
    public.has_tenant_permission(tenant_id, 'delivery.manage')
    or public.has_tenant_permission(tenant_id, 'orders.manage')
  );

drop policy if exists "members read" on public.menu_categories;
create policy "menu categories read permission"
  on public.menu_categories for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'menu.manage'));

drop policy if exists "members read" on public.menu_items;
create policy "menu items read permission"
  on public.menu_items for select to authenticated
  using (
    public.has_tenant_permission(tenant_id, 'menu.manage')
    or public.has_tenant_permission(tenant_id, 'orders.manage')
    or public.has_tenant_permission(tenant_id, 'inventory.manage')
  );

drop policy if exists "members read" on public.promo_codes;
create policy "promo codes read permission"
  on public.promo_codes for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'marketing.manage'));

drop policy if exists "members read" on public.reservations;
create policy "reservations read permission"
  on public.reservations for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'reservations.manage'));

drop policy if exists "restaurant_cash_movements_read" on public.restaurant_cash_movements;
create policy "restaurant cash movements read permission"
  on public.restaurant_cash_movements for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'cash.manage'));

drop policy if exists "restaurant_cash_shifts_read" on public.restaurant_cash_shifts;
create policy "restaurant cash shifts read permission"
  on public.restaurant_cash_shifts for select to authenticated
  using (
    public.has_tenant_permission(tenant_id, 'cash.manage')
    or public.has_tenant_permission(tenant_id, 'orders.manage')
  );

drop policy if exists "restaurant_ingredient_movements_read" on public.restaurant_ingredient_movements;
create policy "restaurant ingredient movements read permission"
  on public.restaurant_ingredient_movements for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'inventory.manage'));

drop policy if exists "restaurant_ingredients_read" on public.restaurant_ingredients;
create policy "restaurant ingredients read permission"
  on public.restaurant_ingredients for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'inventory.manage'));

drop policy if exists "restaurant_recipe_lines_read" on public.restaurant_recipe_lines;
create policy "restaurant recipe lines read permission"
  on public.restaurant_recipe_lines for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'inventory.manage'));

drop policy if exists "restaurant_recipes_read" on public.restaurant_recipes;
create policy "restaurant recipes read permission"
  on public.restaurant_recipes for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'inventory.manage'));

drop policy if exists "members read" on public.reviews;
create policy "reviews read permission"
  on public.reviews for select to authenticated
  using (
    public.has_tenant_permission(tenant_id, 'site.edit')
    or public.has_tenant_permission(tenant_id, 'marketing.manage')
  );

drop policy if exists "versions read" on public.site_versions;
create policy "site versions read permission"
  on public.site_versions for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'site.edit'));

drop policy if exists "site read" on public.sites;
create policy "site read permission"
  on public.sites for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'site.edit'));

drop policy if exists "sub read" on public.subscriptions;
create policy "subscriptions read permission"
  on public.subscriptions for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'billing.manage'));

drop policy if exists "tenant members read chat settings" on public.tenant_chat_settings;
create policy "tenant chat settings read permission"
  on public.tenant_chat_settings for select to authenticated
  using (
    public.has_tenant_permission(tenant_id, 'messages.manage')
    or public.has_tenant_permission(tenant_id, 'settings.manage')
  );

drop policy if exists "tenant_live_message_purchases_member_read" on public.tenant_live_message_purchases;
create policy "tenant live message purchases read permission"
  on public.tenant_live_message_purchases for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'billing.manage'));

drop policy if exists "tenant_live_message_wallets_member_read" on public.tenant_live_message_wallets;
create policy "tenant live message wallets read permission"
  on public.tenant_live_message_wallets for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'billing.manage'));

drop policy if exists "members read members" on public.tenant_members;
create policy "tenant members read permission"
  on public.tenant_members for select to authenticated
  using (
    public.has_tenant_permission(tenant_id, 'team.manage')
    or public.has_tenant_permission(tenant_id, 'messages.view')
  );
