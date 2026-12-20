-- ElooGo Marketplace phase 4: proof of delivery, announced contest window, dispute center.
-- Financial model (internal hold, NOT a legal escrow): a seller order only becomes `delivered`
-- (which is what makes seller_payable funds withdrawable in mp_request_seller_payout) after a
-- reliable delivery proof and without an open dispute.

create table if not exists public.mp_delivery_codes (
  seller_order_id uuid primary key references public.mp_seller_orders(id) on delete restrict,
  attempts integer not null default 0 check (attempts >= 0),
  locked_until timestamptz,
  consumed_at timestamptz,
  consumed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mp_delivery_confirmations (
  seller_order_id uuid primary key references public.mp_seller_orders(id) on delete restrict,
  method text not null check (method in ('buyer_code','buyer_confirmation','seller_declared','carrier_event','admin_decision')),
  proof_at timestamptz not null default now(),
  proof_actor uuid,
  contest_until timestamptz,
  finalized_at timestamptz,
  finalized_method text check (finalized_method in ('buyer_code','buyer_confirmation','auto_after_window','admin_decision')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mp_delivery_confirmations_due_idx
  on public.mp_delivery_confirmations(contest_until) where finalized_at is null;

create table if not exists public.mp_disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.mp_orders(id) on delete restrict,
  seller_order_id uuid not null references public.mp_seller_orders(id) on delete restrict,
  opened_by_role text not null check (opened_by_role in ('buyer','seller')),
  opened_by_user_id uuid,
  reason_code text not null check (reason_code in ('not_delivered','not_as_described','damaged','incomplete','seller_non_compliance','no_receipt_confirmation','abusive_claim')),
  description text not null check (char_length(description) between 10 and 2000),
  status text not null default 'awaiting_seller' check (status in ('awaiting_seller','awaiting_buyer','under_review','resolved_refund','resolved_release')),
  status_before text,
  resolution_note text check (resolution_note is null or char_length(resolution_note) between 20 and 2000),
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists mp_disputes_one_active_per_seller_order
  on public.mp_disputes(seller_order_id) where status in ('awaiting_seller','awaiting_buyer','under_review');
create index if not exists mp_disputes_status_idx on public.mp_disputes(status, created_at desc);

create table if not exists public.mp_dispute_events (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references public.mp_disputes(id) on delete restrict,
  actor_role text not null check (actor_role in ('buyer','seller','admin','system')),
  actor_user_id uuid,
  kind text not null check (kind in ('opened','message','evidence','status_change','decision')),
  message text not null check (char_length(message) between 1 and 4000),
  evidence_url text check (evidence_url is null or evidence_url ~ '^https://'),
  created_at timestamptz not null default now()
);
create index if not exists mp_dispute_events_dispute_idx on public.mp_dispute_events(dispute_id, created_at);

create or replace function public.mp_reject_dispute_event_mutation() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin raise exception 'mp_dispute_events_are_append_only'; end $$;
drop trigger if exists mp_dispute_events_immutable on public.mp_dispute_events;
create trigger mp_dispute_events_immutable before update or delete on public.mp_dispute_events
  for each row execute function public.mp_reject_dispute_event_mutation();

alter table public.mp_delivery_codes enable row level security;
alter table public.mp_delivery_confirmations enable row level security;
alter table public.mp_disputes enable row level security;
alter table public.mp_dispute_events enable row level security;
revoke all on public.mp_delivery_codes, public.mp_delivery_confirmations, public.mp_disputes, public.mp_dispute_events from anon, authenticated;
-- No RLS policies on purpose: these tables are only reachable through the server API (service role),
-- where buyer / seller / admin ownership is checked before any call.

-- Single-use code attempts (the code itself is derived server-side with an HMAC and never stored).
create or replace function public.mp_register_code_attempt(p_seller_order_id uuid, p_valid boolean, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_row public.mp_delivery_codes;
begin
  insert into public.mp_delivery_codes(seller_order_id) values (p_seller_order_id) on conflict do nothing;
  select * into v_row from public.mp_delivery_codes where seller_order_id = p_seller_order_id for update;
  if v_row.consumed_at is not null then return jsonb_build_object('result','already_used'); end if;
  if v_row.locked_until is not null and v_row.locked_until > now() then
    return jsonb_build_object('result','locked','locked_until',v_row.locked_until);
  end if;
  if p_valid then
    update public.mp_delivery_codes set consumed_at = now(), consumed_by = p_actor, attempts = 0, updated_at = now()
      where seller_order_id = p_seller_order_id;
    return jsonb_build_object('result','ok');
  end if;
  update public.mp_delivery_codes
    set attempts = attempts + 1,
        locked_until = case when attempts + 1 >= 5 then now() + interval '30 minutes' else null end,
        updated_at = now()
    where seller_order_id = p_seller_order_id
    returning * into v_row;
  return jsonb_build_object('result', case when v_row.locked_until is not null then 'locked' else 'invalid' end,
                            'attempts_left', greatest(0, 5 - v_row.attempts));
end $$;

-- Record a delivery proof. Buyer-originated proofs release immediately; seller/carrier declarations
-- only start the announced contest window.
create or replace function public.mp_record_delivery_proof(
  p_seller_order_id uuid, p_method text, p_actor uuid, p_contest_hours integer default 72)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_so public.mp_seller_orders; v_ship public.mp_shipments; v_until timestamptz; v_buyer boolean;
begin
  if p_method not in ('buyer_code','buyer_confirmation','seller_declared','carrier_event') then raise exception 'delivery_method_invalid'; end if;
  select * into v_so from public.mp_seller_orders where id = p_seller_order_id for update;
  if not found then raise exception 'seller_order_not_found'; end if;
  if v_so.status = 'delivered' then return jsonb_build_object('status','already_delivered'); end if;
  if v_so.status not in ('shipped','in_transit') then raise exception 'delivery_order_not_shipped'; end if;
  if exists (select 1 from public.mp_disputes where seller_order_id = v_so.id and status in ('awaiting_seller','awaiting_buyer','under_review')) then
    raise exception 'delivery_open_dispute';
  end if;
  v_buyer := p_method in ('buyer_code','buyer_confirmation');
  v_until := case when v_buyer then null else now() + make_interval(hours => greatest(24, least(p_contest_hours, 240))) end;

  insert into public.mp_delivery_confirmations(seller_order_id, method, proof_actor, contest_until)
    values (v_so.id, p_method, p_actor, v_until)
  on conflict (seller_order_id) do update
    set method = case when public.mp_delivery_confirmations.finalized_at is null then excluded.method else public.mp_delivery_confirmations.method end,
        proof_actor = case when public.mp_delivery_confirmations.finalized_at is null then excluded.proof_actor else public.mp_delivery_confirmations.proof_actor end,
        contest_until = case when public.mp_delivery_confirmations.finalized_at is null then excluded.contest_until else public.mp_delivery_confirmations.contest_until end,
        updated_at = now();

  select * into v_ship from public.mp_shipments where seller_order_id = v_so.id for update;
  if found and v_ship.status <> 'delivered' then
    update public.mp_shipments set status = 'delivered', delivered_at = now(), updated_at = now() where id = v_ship.id;
    insert into public.mp_shipment_events(shipment_id, event_code, event_label, event_at, source)
      values (v_ship.id, 'delivered',
        case p_method when 'buyer_code' then 'Livraison confirmée par le code de l’acheteur'
                      when 'buyer_confirmation' then 'Réception confirmée par l’acheteur'
                      when 'seller_declared' then 'Livraison déclarée par le vendeur (contestable)'
                      else 'Livraison signalée par le transporteur (contestable)' end,
        now(), case when p_method = 'carrier_event' then 'carrier' else 'seller' end);
  end if;

  if v_buyer then return public.mp_finalize_delivery(v_so.id, p_method); end if;
  return jsonb_build_object('status','awaiting_contest_window','contest_until', v_until);
end $$;

-- Atomic code consumption + delivery proof: a failed proof rolls back the code consumption too.
create or replace function public.mp_confirm_delivery_code(
  p_seller_order_id uuid, p_valid boolean, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare v_attempt jsonb;
begin
  v_attempt := public.mp_register_code_attempt(p_seller_order_id, p_valid, p_actor);
  if v_attempt->>'result' <> 'ok' then return v_attempt; end if;
  return public.mp_record_delivery_proof(p_seller_order_id, 'buyer_code', p_actor, 72);
end $fn$;

create or replace function public.mp_finalize_delivery(p_seller_order_id uuid, p_method text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_so public.mp_seller_orders; v_conf public.mp_delivery_confirmations;
begin
  if p_method not in ('buyer_code','buyer_confirmation','auto_after_window','admin_decision') then raise exception 'delivery_method_invalid'; end if;
  select * into v_so from public.mp_seller_orders where id = p_seller_order_id for update;
  if not found then raise exception 'seller_order_not_found'; end if;
  if v_so.status = 'delivered' then return jsonb_build_object('status','delivered','idempotent',true); end if;
  if p_method <> 'admin_decision' and v_so.status not in ('shipped','in_transit') then raise exception 'delivery_order_not_shipped'; end if;
  if p_method <> 'admin_decision' and exists (select 1 from public.mp_disputes where seller_order_id = v_so.id and status in ('awaiting_seller','awaiting_buyer','under_review')) then
    raise exception 'delivery_open_dispute';
  end if;
  select * into v_conf from public.mp_delivery_confirmations where seller_order_id = v_so.id for update;
  if not found then raise exception 'delivery_proof_missing'; end if;
  if p_method = 'auto_after_window' and (v_conf.contest_until is null or v_conf.contest_until > now()) then
    raise exception 'delivery_contest_window_open';
  end if;
  update public.mp_seller_orders set status = 'delivered', updated_at = now() where id = v_so.id;
  update public.mp_delivery_confirmations set finalized_at = now(), finalized_method = p_method, updated_at = now() where seller_order_id = v_so.id;
  return jsonb_build_object('status','delivered','method',p_method);
end $$;

create or replace function public.mp_finalize_due_deliveries()
returns integer language plpgsql security definer set search_path = pg_catalog, public as $$
declare r record; n integer := 0;
begin
  for r in select c.seller_order_id from public.mp_delivery_confirmations c
           join public.mp_seller_orders so on so.id = c.seller_order_id
           where c.finalized_at is null and c.contest_until is not null and c.contest_until <= now()
             and so.status in ('shipped','in_transit')
             and not exists (select 1 from public.mp_disputes d where d.seller_order_id = c.seller_order_id and d.status in ('awaiting_seller','awaiting_buyer','under_review'))
           order by c.contest_until limit 200 loop
    begin
      perform public.mp_finalize_delivery(r.seller_order_id, 'auto_after_window');
      n := n + 1;
    exception when others then continue;
    end;
  end loop;
  return n;
end $$;

create or replace function public.mp_open_dispute(
  p_seller_order_id uuid, p_role text, p_user_id uuid, p_reason text, p_description text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_so public.mp_seller_orders; v_id uuid;
begin
  if p_role not in ('buyer','seller') then raise exception 'dispute_role_invalid'; end if;
  if p_role = 'buyer' and p_reason = 'abusive_claim' then raise exception 'dispute_reason_invalid'; end if;
  if p_role = 'seller' and p_reason not in ('abusive_claim','no_receipt_confirmation','seller_non_compliance') then raise exception 'dispute_reason_invalid'; end if;
  select * into v_so from public.mp_seller_orders where id = p_seller_order_id for update;
  if not found then raise exception 'seller_order_not_found'; end if;
  if v_so.status not in ('paid','confirmed','preparing','shipped','in_transit') then raise exception 'dispute_order_not_eligible'; end if;
  insert into public.mp_disputes(order_id, seller_order_id, opened_by_role, opened_by_user_id, reason_code, description, status, status_before)
    values (v_so.order_id, v_so.id, p_role, p_user_id, p_reason, p_description,
            case when p_role = 'buyer' then 'awaiting_seller' else 'awaiting_buyer' end, v_so.status)
    returning id into v_id;
  insert into public.mp_dispute_events(dispute_id, actor_role, actor_user_id, kind, message)
    values (v_id, p_role, p_user_id, 'opened', p_description);
  update public.mp_seller_orders set status = 'disputed', updated_at = now() where id = v_so.id;
  return jsonb_build_object('id', v_id, 'status', case when p_role = 'buyer' then 'awaiting_seller' else 'awaiting_buyer' end);
exception when unique_violation then raise exception 'dispute_already_open';
end $$;

create or replace function public.mp_post_dispute_event(
  p_dispute_id uuid, p_role text, p_user_id uuid, p_kind text, p_message text, p_evidence_url text, p_new_status text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_d public.mp_disputes; v_status text;
begin
  if p_kind not in ('message','evidence') then raise exception 'dispute_kind_invalid'; end if;
  select * into v_d from public.mp_disputes where id = p_dispute_id for update;
  if not found then raise exception 'dispute_not_found'; end if;
  if v_d.status not in ('awaiting_seller','awaiting_buyer','under_review') then raise exception 'dispute_closed'; end if;
  insert into public.mp_dispute_events(dispute_id, actor_role, actor_user_id, kind, message, evidence_url)
    values (p_dispute_id, p_role, p_user_id, p_kind, p_message, p_evidence_url);
  v_status := v_d.status;
  if p_role = 'admin' and p_new_status in ('awaiting_seller','awaiting_buyer','under_review') then v_status := p_new_status;
  elsif p_role in ('buyer','seller') and v_d.status in ('awaiting_seller','awaiting_buyer')
        and ((p_role = 'seller' and v_d.status = 'awaiting_seller') or (p_role = 'buyer' and v_d.status = 'awaiting_buyer')) then v_status := 'under_review';
  end if;
  if v_status <> v_d.status then
    update public.mp_disputes set status = v_status, updated_at = now() where id = v_d.id;
    insert into public.mp_dispute_events(dispute_id, actor_role, actor_user_id, kind, message)
      values (p_dispute_id, case when p_role = 'admin' then 'admin' else 'system' end, p_user_id, 'status_change', v_d.status || ' -> ' || v_status);
  else
    update public.mp_disputes set updated_at = now() where id = v_d.id;
  end if;
  return jsonb_build_object('status', v_status);
end $$;

-- Admin decision. 'release' = seller wins (order becomes delivered => funds withdrawable).
-- 'refund' only records the decision: the refund itself is created beforehand by the server through the
-- existing return/refund flow, so funds stay held until the refund is processed.
create or replace function public.mp_resolve_dispute(p_dispute_id uuid, p_admin_id uuid, p_outcome text, p_note text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_d public.mp_disputes; v_so public.mp_seller_orders; v_ship public.mp_shipments;
begin
  if p_outcome not in ('release','refund') then raise exception 'dispute_outcome_invalid'; end if;
  if p_note is null or char_length(trim(p_note)) < 20 then raise exception 'dispute_decision_note_required'; end if;
  select * into v_d from public.mp_disputes where id = p_dispute_id for update;
  if not found then raise exception 'dispute_not_found'; end if;
  if v_d.status not in ('awaiting_seller','awaiting_buyer','under_review') then raise exception 'dispute_closed'; end if;
  select * into v_so from public.mp_seller_orders where id = v_d.seller_order_id for update;
  update public.mp_disputes
    set status = case p_outcome when 'release' then 'resolved_release' else 'resolved_refund' end,
        resolution_note = trim(p_note), resolved_by = p_admin_id, resolved_at = now(), updated_at = now()
    where id = v_d.id;
  insert into public.mp_dispute_events(dispute_id, actor_role, actor_user_id, kind, message)
    values (v_d.id, 'admin', p_admin_id, 'decision', p_outcome || ': ' || trim(p_note));
  if p_outcome = 'release' then
    select * into v_ship from public.mp_shipments where seller_order_id = v_so.id for update;
    if found and v_ship.status <> 'delivered' then
      update public.mp_shipments set status = 'delivered', delivered_at = now(), updated_at = now() where id = v_ship.id;
      insert into public.mp_shipment_events(shipment_id, event_code, event_label, event_at, source)
        values (v_ship.id, 'delivered', 'Livraison validée par décision administrative', now(), 'admin');
    end if;
    insert into public.mp_delivery_confirmations(seller_order_id, method, proof_actor, contest_until, finalized_at, finalized_method)
      values (v_so.id, 'admin_decision', p_admin_id, null, now(), 'admin_decision')
    on conflict (seller_order_id) do update set finalized_at = now(), finalized_method = 'admin_decision', updated_at = now();
    update public.mp_seller_orders set status = 'delivered', updated_at = now() where id = v_so.id;
  end if;
  return jsonb_build_object('status', case p_outcome when 'release' then 'resolved_release' else 'resolved_refund' end);
end $$;

revoke all on function public.mp_register_code_attempt(uuid, boolean, uuid), public.mp_record_delivery_proof(uuid, text, uuid, integer),
  public.mp_finalize_delivery(uuid, text), public.mp_finalize_due_deliveries(), public.mp_open_dispute(uuid, text, uuid, text, text),
  public.mp_post_dispute_event(uuid, text, uuid, text, text, text, text), public.mp_resolve_dispute(uuid, uuid, text, text),
  public.mp_confirm_delivery_code(uuid, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.mp_register_code_attempt(uuid, boolean, uuid), public.mp_record_delivery_proof(uuid, text, uuid, integer),
  public.mp_finalize_delivery(uuid, text), public.mp_finalize_due_deliveries(), public.mp_open_dispute(uuid, text, uuid, text, text),
  public.mp_post_dispute_event(uuid, text, uuid, text, text, text, text), public.mp_resolve_dispute(uuid, uuid, text, text),
  public.mp_confirm_delivery_code(uuid, boolean, uuid)
  to service_role;
