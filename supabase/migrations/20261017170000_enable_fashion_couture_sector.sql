-- Enable Mode & couture as a first-class ElooGo sector.
-- Preserve the existing tenant-creation workflow and extend it through guarded source replacements.
begin;

insert into public.role_permissions (sector, role, permission)
select 'fashion',
       case when role = 'seller' then 'sales' else role end,
       permission
from public.role_permissions
where sector = 'commerce'
  and role in ('manager', 'seller', 'stock', 'driver', 'accountant')
on conflict (sector, role, permission) do nothing;

insert into public.role_permissions (sector, role, permission)
values
  ('fashion', 'manager', 'rec.collection'),
  ('fashion', 'manager', 'rec.measurement'),
  ('fashion', 'manager', 'rec.custom_order'),
  ('fashion', 'manager', 'rec.fitting'),
  ('fashion', 'manager', 'rec.fabric'),
  ('fashion', 'designer', 'rec.collection'),
  ('fashion', 'designer', 'rec.product'),
  ('fashion', 'designer', 'rec.measurement'),
  ('fashion', 'designer', 'rec.custom_order'),
  ('fashion', 'designer', 'rec.fitting'),
  ('fashion', 'tailor', 'rec.measurement'),
  ('fashion', 'tailor', 'rec.custom_order'),
  ('fashion', 'tailor', 'rec.fitting'),
  ('fashion', 'tailor', 'rec.fabric'),
  ('fashion', 'tailor', 'rec.collection'),
  ('fashion', 'sales', 'rec.collection'),
  ('fashion', 'sales', 'rec.measurement'),
  ('fashion', 'sales', 'rec.custom_order'),
  ('fashion', 'sales', 'orders.view'),
  ('fashion', 'sales', 'orders.manage'),
  ('fashion', 'stock', 'rec.fabric'),
  ('fashion', 'stock', 'rec.product'),
  ('fashion', 'stock', 'inventory.manage')
on conflict (sector, role, permission) do nothing;

do $migration$
declare
  v_definition text;
  v_before text;
  v_after text;
begin
  select pg_get_functiondef(
    'public.create_tenant(text,text,text,text,text,text,text,text,text,text,text,text,jsonb)'::regprocedure
  ) into v_definition;

  v_before := 'if p_sector not in (''restaurant'',''school'',''clinic'',''hotel'',''construction'',''commerce'') then raise exception ''sector_unavailable''; end if;';
  v_after := 'if p_sector not in (''restaurant'',''school'',''clinic'',''hotel'',''construction'',''commerce'',''fashion'') then raise exception ''sector_unavailable''; end if;';
  if position(v_before in v_definition) = 0 then
    raise exception 'Security check: create_tenant sector allowlist has changed; review this migration before applying';
  end if;
  v_definition := replace(v_definition, v_before, v_after);

  v_before := 'mods := case when p_sector = ''restaurant'' then array[''core'',''sites'',''crm'',''cms'',''restaurant'',''delivery'',''marketing'']
               else array[''core'',''sites'',''crm'',''cms'', p_sector] end;';
  v_after := 'mods := case when p_sector = ''restaurant'' then array[''core'',''sites'',''crm'',''cms'',''restaurant'',''delivery'',''marketing'']
               when p_sector = ''fashion'' then array[''core'',''sites'',''crm'',''cms'',''commerce'',''fashion'',''delivery'',''marketing'']
               else array[''core'',''sites'',''crm'',''cms'', p_sector] end;';
  if position(v_before in v_definition) = 0 then
    raise exception 'Security check: create_tenant module mapping has changed; review this migration before applying';
  end if;
  v_definition := replace(v_definition, v_before, v_after);

  v_before := '  insert into public.records (tenant_id, kind, title, status, is_public, data) values
    (tid,''faq'',''Comment vous contacter ?'',null,true,jsonb_build_object(''answer'',''Par téléphone ou via le formulaire de contact de ce site.'')),
    (tid,''task'',''Compléter les informations de votre site'',''à faire'',false,''{}'');';
  v_after := '  if p_sector = ''fashion'' then
    insert into public.records (tenant_id, kind, title, status, amount, is_public, data)
    values (tid, ''product'', ''Création de démonstration'', ''en stock'', 15000, true,
      ''{"sku":"MODE-001","category":"Collection de démonstration","quantity":"5","description":"Remplacez cette fiche par votre première création."}''::jsonb);
  end if;

  insert into public.records (tenant_id, kind, title, status, is_public, data) values
    (tid,''faq'',''Comment vous contacter ?'',null,true,jsonb_build_object(''answer'',''Par téléphone ou via le formulaire de contact de ce site.'')),
    (tid,''task'',''Compléter les informations de votre site'',''à faire'',false,''{}'');';
  if position(v_before in v_definition) = 0 then
    raise exception 'Security check: create_tenant default records have changed; review this migration before applying';
  end if;
  v_definition := replace(v_definition, v_before, v_after);

  execute v_definition;
end
$migration$;

commit;
