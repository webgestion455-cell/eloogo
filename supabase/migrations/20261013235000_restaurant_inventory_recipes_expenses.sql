create table if not exists public.restaurant_ingredients (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120),
 unit text not null check(length(trim(unit)) between 1 and 24),
 on_hand numeric(14,3) not null default 0 check(on_hand >= 0),
 low_stock numeric(14,3) not null default 0 check(low_stock >= 0),
 cost_per_unit numeric(14,2) not null default 0 check(cost_per_unit >= 0),
 supplier text, active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,name), unique(tenant_id,id)
);
create table if not exists public.restaurant_stock_movements (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 ingredient_id uuid not null, direction text not null check(direction in ('in','out')),
 quantity numeric(14,3) not null check(quantity > 0),
 unit_cost numeric(14,2) not null default 0 check(unit_cost >= 0),
 reason text not null check(length(trim(reason)) between 1 and 240),
 order_id uuid references public.orders(id) on delete set null,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 foreign key(tenant_id,ingredient_id) references public.restaurant_ingredients(tenant_id,id) on delete restrict
);
create table if not exists public.restaurant_recipes (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 menu_item_id uuid not null references public.menu_items(id) on delete cascade,
 instructions text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,menu_item_id), unique(tenant_id,id)
);
create table if not exists public.restaurant_recipe_items (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 recipe_id uuid not null, ingredient_id uuid not null, quantity numeric(14,3) not null check(quantity > 0),
 created_at timestamptz not null default now(),
 foreign key(tenant_id,recipe_id) references public.restaurant_recipes(tenant_id,id) on delete cascade,
 foreign key(tenant_id,ingredient_id) references public.restaurant_ingredients(tenant_id,id) on delete restrict,
 unique(recipe_id,ingredient_id)
);
create table if not exists public.restaurant_expenses (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 category text not null check(category in ('Achats alimentaires','Boissons','Énergie & eau','Loyer','Personnel','Transport','Entretien','Emballages','Autre')),
 description text not null check(length(trim(description)) between 1 and 240),
 amount numeric(14,2) not null check(amount > 0),
 method text not null default 'cash' check(method in ('cash','mobile_money','card','transfer','credit')),
 supplier text, receipt_url text, spent_at date not null default current_date,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index if not exists restaurant_ingredients_tenant_idx on public.restaurant_ingredients(tenant_id,active,name);
create index if not exists restaurant_stock_movements_tenant_idx on public.restaurant_stock_movements(tenant_id,created_at desc);
create index if not exists restaurant_recipe_items_recipe_idx on public.restaurant_recipe_items(tenant_id,recipe_id);
create index if not exists restaurant_expenses_tenant_idx on public.restaurant_expenses(tenant_id,spent_at desc);
alter table public.orders add column if not exists ingredients_deducted boolean not null default false;

alter table public.restaurant_ingredients enable row level security;
alter table public.restaurant_stock_movements enable row level security;
alter table public.restaurant_recipes enable row level security;
alter table public.restaurant_recipe_items enable row level security;
alter table public.restaurant_expenses enable row level security;

create policy restaurant_ingredients_read on public.restaurant_ingredients for select to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.view') or public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_ingredients_insert on public.restaurant_ingredients for insert to authenticated with check (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_ingredients_update on public.restaurant_ingredients for update to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage')) with check (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_ingredients_delete on public.restaurant_ingredients for delete to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_movements_read on public.restaurant_stock_movements for select to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.view') or public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_movements_insert on public.restaurant_stock_movements for insert to authenticated with check (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_recipes_read on public.restaurant_recipes for select to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.view') or public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_recipes_insert on public.restaurant_recipes for insert to authenticated with check (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_recipes_update on public.restaurant_recipes for update to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage')) with check (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_recipes_delete on public.restaurant_recipes for delete to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_recipe_items_read on public.restaurant_recipe_items for select to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.view') or public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_recipe_items_insert on public.restaurant_recipe_items for insert to authenticated with check (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_recipe_items_delete on public.restaurant_recipe_items for delete to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.inventory.manage'));
create policy restaurant_expenses_read on public.restaurant_expenses for select to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.expenses.view') or public.has_tenant_permission(tenant_id,'restaurant.expenses.manage'));
create policy restaurant_expenses_insert on public.restaurant_expenses for insert to authenticated with check (public.has_tenant_permission(tenant_id,'restaurant.expenses.manage'));
create policy restaurant_expenses_update on public.restaurant_expenses for update to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.expenses.manage')) with check (public.has_tenant_permission(tenant_id,'restaurant.expenses.manage'));
create policy restaurant_expenses_delete on public.restaurant_expenses for delete to authenticated using (public.has_tenant_permission(tenant_id,'restaurant.expenses.manage'));

create or replace function public.apply_restaurant_stock_delta(p_tenant uuid,p_ingredient uuid,p_delta numeric)
returns void language plpgsql security definer set search_path=public as $$
declare v_current numeric; v_next numeric;
begin
 select on_hand into v_current from public.restaurant_ingredients where tenant_id=p_tenant and id=p_ingredient for update;
 if not found then raise exception 'restaurant_ingredient_not_found'; end if;
 v_next:=v_current+p_delta;
 if v_next<0 then raise exception 'restaurant_insufficient_stock'; end if;
 update public.restaurant_ingredients set on_hand=v_next,updated_at=now() where tenant_id=p_tenant and id=p_ingredient;
end; $$;
create or replace function public.apply_restaurant_stock_movement()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if tg_op='DELETE' then
  perform public.apply_restaurant_stock_delta(old.tenant_id,old.ingredient_id,old.quantity*case when old.direction='in' then -1 else 1 end);
  return old;
 end if;
 if tg_op='UPDATE' then
  perform public.apply_restaurant_stock_delta(old.tenant_id,old.ingredient_id,old.quantity*case when old.direction='in' then -1 else 1 end);
 end if;
 perform public.apply_restaurant_stock_delta(new.tenant_id,new.ingredient_id,new.quantity*case when new.direction='in' then 1 else -1 end);
 return new;
end; $$;
create trigger restaurant_stock_movement_apply after insert or update or delete on public.restaurant_stock_movements for each row execute function public.apply_restaurant_stock_movement();

create or replace function public.deduct_restaurant_order_ingredients()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_sector text; v_item jsonb; v_recipe record; v_qty numeric; v_any boolean:=false;
begin
 if new.status is distinct from old.status and new.status='preparing' and not coalesce(old.ingredients_deducted,false) then
  select sector into v_sector from public.tenants where id=new.tenant_id;
  if v_sector is distinct from 'restaurant' then return new; end if;
  for v_item in select * from jsonb_array_elements(coalesce(new.items,'[]'::jsonb)) loop
   if nullif(v_item->>'item_id','') is null then continue; end if;
   for v_recipe in select ri.ingredient_id,ri.quantity from public.restaurant_recipes r join public.restaurant_recipe_items ri on ri.tenant_id=r.tenant_id and ri.recipe_id=r.id where r.tenant_id=new.tenant_id and r.menu_item_id=(v_item->>'item_id')::uuid loop
    v_qty:=v_recipe.quantity*greatest(1,coalesce((v_item->>'qty')::numeric,1));
    insert into public.restaurant_stock_movements(tenant_id,ingredient_id,direction,quantity,reason,order_id)
    values(new.tenant_id,v_recipe.ingredient_id,'out',v_qty,'Commande #'||new.number,new.id);
    v_any:=true;
   end loop;
  end loop;
  new.ingredients_deducted:=v_any;
 end if;
 return new;
end; $$;
create trigger orders_deduct_restaurant_ingredients before update of status on public.orders for each row execute function public.deduct_restaurant_order_ingredients();
revoke all on function public.apply_restaurant_stock_delta(uuid,uuid,numeric) from public,anon,authenticated;
revoke all on function public.apply_restaurant_stock_movement() from public,anon,authenticated;
revoke all on function public.deduct_restaurant_order_ingredients() from public,anon,authenticated;

insert into public.role_permissions(sector,role,permission) values
('restaurant','manager','restaurant.inventory.view'),
('restaurant','manager','restaurant.inventory.manage'),
('restaurant','manager','restaurant.expenses.view'),
('restaurant','manager','restaurant.expenses.manage'),
('restaurant','kitchen','restaurant.inventory.view')
on conflict(sector,role,permission) do nothing;
