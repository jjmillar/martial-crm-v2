-- Tienda ↔ Contabilidad: the order follows its payment when the school changes the payment directly.
-- * Payment marked 'fallido' (Contabilidad → "Marcar fallido") → the active order is cancelled; undelivered stock goes back.
-- * A cancelled order's payment cannot be reopened ('pendiente' or 'pagado'): the student would owe money for an order
--   that no longer exists. (shop_cancel_order cancels the order first, so its own update to 'fallido' is a no-op here.)
-- * 'pagado' and 'reembolsado' leave the order as it is (a refund may or may not mean the goods came back).
create or replace function public.payments_shop_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.shop_orders;
begin
  select * into o from public.shop_orders where payment_id = new.id for update;
  if not found then return new; end if;
  if o.status = 'cancelado' and new.status in ('pendiente', 'pagado') then
    raise exception 'order cancelled';
  end if;
  if new.status = 'fallido' and o.status = 'activo' then
    if o.delivered_at is null then
      update public.shop_variants va set stock = va.stock + i.qty
      from (select variant_id, sum(qty)::integer qty from public.shop_order_items where order_id = o.id and variant_id is not null group by variant_id) i
      where va.id = i.variant_id and va.stock is not null;
    end if;
    update public.shop_orders set status = 'cancelado', cancelled_at = now(), cancelled_by = auth.uid() where id = o.id;
    perform public.audit(o.school_id, 'shop_cancel', 'shop_orders', o.id, jsonb_build_object('amount', new.amount, 'by_payment', true));
  end if;
  return new;
end;
$$;
revoke execute on function public.payments_shop_sync() from public, anon, authenticated;
create trigger payments_shop_sync after update of status on public.payments
  for each row when (new.kind = 'tienda' and new.status is distinct from old.status)
  execute function public.payments_shop_sync();
