-- Buyer declaration of a manually completed Marketplace payment.
-- No payment gateway, transfer API, or automatic collection is involved.
create or replace function public.marketplace_submit_manual_payment(
  p_order uuid,
  p_method text,
  p_reference text,
  p_proof_url text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reference text := nullif(trim(coalesce(p_reference, '')), '');
  v_proof text := nullif(trim(coalesce(p_proof_url, '')), '');
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if p_method not in ('manual_transfer', 'mobile_money') then raise exception 'invalid_manual_payment_method'; end if;
  if v_reference is null or length(v_reference) < 4 or length(v_reference) > 120 then
    raise exception 'payment_reference_required';
  end if;
  if v_proof is not null and (length(v_proof) > 2048 or v_proof !~* '^https://') then
    raise exception 'invalid_payment_proof_url';
  end if;

  update public.marketplace_orders
  set payment_method = p_method,
      payment_status = 'awaiting_confirmation',
      payment_reference = v_reference,
      payment_proof_url = v_proof,
      updated_at = now()
  where id = p_order
    and buyer_user_id = auth.uid()
    and status <> 'cancelled'
    and payment_status in ('pending', 'failed');

  if not found then raise exception 'order_not_payable'; end if;
  return true;
end;
$$;

revoke all on function public.marketplace_submit_manual_payment(uuid, text, text, text) from public, anon;
grant execute on function public.marketplace_submit_manual_payment(uuid, text, text, text) to authenticated;
