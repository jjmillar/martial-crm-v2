-- Partial payments (abonos), 2026-12-10. A pending payment can be paid in parts, each one by transfer or in cash.
-- * payments.paid_amount = the sum of its approved parts (payment_submissions with status 'aprobada'). Only the DB
--   writes it (guard below). When the parts reach the amount the payment becomes 'pagado' (paid_at, plan activation).
-- * The student reports a part (≤ balance) with submit_payment(..., p_amount); no amount = the whole balance.
-- * Admins approve it (decide_payment_submission) or register a part directly (register_payment_part, by_school).
-- * Marking a payment paid directly still works: the rest is counted at paid_at (see the app's "Recaudado").
-- Methods for parts: only transfer and cash.

alter table public.payment_submissions add column by_school boolean not null default false;

alter table public.payments add column paid_amount integer not null default 0;
update public.payments p set paid_amount = least(p.amount, coalesce((
  select sum(s.amount) from public.payment_submissions s where s.payment_id = p.id and s.status = 'aprobada'), 0));
alter table public.payments add constraint payments_paid_amount_check check (paid_amount >= 0 and paid_amount <= amount);

-- Clients never write paid_amount: a new payment starts at 0 and changes come only from the parts trigger (nested).
create or replace function public.payments_paid_amount_guard()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.paid_amount := 0;
  elsif new.paid_amount is distinct from old.paid_amount and pg_trigger_depth() < 2 then
    raise exception 'paid amount is computed';
  end if;
  return new;
end;
$$;
revoke execute on function public.payments_paid_amount_guard() from public, anon, authenticated;
create trigger payments_paid_amount_guard before insert or update on public.payments
  for each row execute function public.payments_paid_amount_guard();

-- An approved part updates its payment: paid_amount, the method of the last part, and paid once it is all there.
create or replace function public.payment_submissions_apply()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  total integer;
begin
  if new.status <> 'aprobada' or (tg_op = 'UPDATE' and old.status = 'aprobada') then return new; end if;
  select coalesce(sum(amount), 0) into total from public.payment_submissions where payment_id = new.payment_id and status = 'aprobada';
  update public.payments
  set paid_amount = least(total, amount),
      method = new.method,
      status = case when status = 'pendiente' and total >= amount then 'pagado'::public.payment_status else status end
  where id = new.payment_id;
  return new;
end;
$$;
revoke execute on function public.payment_submissions_apply() from public, anon, authenticated;
create trigger payment_submissions_apply after insert or update of status on public.payment_submissions
  for each row execute function public.payment_submissions_apply();

-- The student reports a part (or the whole balance). Replaces the 3-argument version (same calls keep working).
drop function public.submit_payment(uuid, public.payment_method, text);
create function public.submit_payment(p_payment_id uuid, p_method public.payment_method, p_reference text default null, p_amount integer default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  sc public.schools;
  balance integer;
  amt integer;
  sid uuid;
begin
  select * into p from public.payments where id = p_payment_id for update;
  if not found or p.student_id not in (select public.my_student_ids()) then raise exception 'payment not found'; end if;
  if p.status <> 'pendiente' then raise exception 'payment not pending'; end if;
  if p_method is null or p_method not in ('transferencia', 'efectivo') then raise exception 'method not enabled'; end if;
  if p_reference is not null and length(btrim(p_reference)) > 120 then raise exception 'reference too long'; end if;
  balance := p.amount - p.paid_amount;
  amt := coalesce(p_amount, balance);
  if amt <= 0 then raise exception 'invalid amount'; end if;
  if amt > balance then raise exception 'amount exceeds balance'; end if;
  select * into sc from public.schools where id = p.school_id;
  if p_method = 'transferencia' and sc.transfer_account_number is null then raise exception 'transfer not configured'; end if;
  if exists (select 1 from public.payment_submissions where payment_id = p.id and status = 'pendiente') then
    raise exception 'already submitted';
  end if;
  insert into public.payment_submissions (payment_id, school_id, student_id, method, amount, reference)
  values (p.id, p.school_id, p.student_id, p_method, amt, nullif(btrim(p_reference), ''))
  returning id into sid;
  return sid;
end;
$$;
revoke execute on function public.submit_payment(uuid, public.payment_method, text, integer) from public, anon;
grant execute on function public.submit_payment(uuid, public.payment_method, text, integer) to authenticated;

-- Approving = the part counts (the trigger above pays the payment once the parts reach its amount).
create or replace function public.decide_payment_submission(p_id uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.payment_submissions;
  p public.payments;
begin
  select * into s from public.payment_submissions where id = p_id for update;
  if not found then raise exception 'submission not found'; end if;
  if not public.has_school_role(s.school_id, array['admin']::public.school_role[]) then raise exception 'only admins can decide payments'; end if;
  if s.status <> 'pendiente' then raise exception 'submission already decided'; end if;
  if p_approve then
    select * into p from public.payments where id = s.payment_id for update;
    if p.status <> 'pendiente' then raise exception 'payment not pending'; end if;
    if s.amount > p.amount - p.paid_amount then raise exception 'amount exceeds balance'; end if;
    update public.payment_submissions set status = 'aprobada', reject_reason = null, decided_by = auth.uid(), decided_at = now() where id = s.id;
  else
    update public.payment_submissions
    set status = 'rechazada', reject_reason = left(nullif(btrim(p_reason), ''), 200), decided_by = auth.uid(), decided_at = now()
    where id = s.id;
  end if;
end;
$$;

-- Admins register a part they received (transfer or cash), confirmed at once.
create or replace function public.register_payment_part(p_payment_id uuid, p_amount integer, p_method public.payment_method, p_reference text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  sid uuid;
begin
  select * into p from public.payments where id = p_payment_id for update;
  if not found or not public.has_school_role(p.school_id, array['admin']::public.school_role[]) then raise exception 'payment not found'; end if;
  if p.status <> 'pendiente' then raise exception 'payment not pending'; end if;
  if p_method is null or p_method not in ('transferencia', 'efectivo') then raise exception 'method not enabled'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid amount'; end if;
  if p_amount > p.amount - p.paid_amount then raise exception 'amount exceeds balance'; end if;
  if p_reference is not null and length(btrim(p_reference)) > 120 then raise exception 'reference too long'; end if;
  if exists (select 1 from public.payment_submissions where payment_id = p.id and status = 'pendiente') then
    raise exception 'already submitted';
  end if;
  insert into public.payment_submissions (payment_id, school_id, student_id, method, amount, reference, status, by_school, decided_by, decided_at)
  values (p.id, p.school_id, p.student_id, p_method, p_amount, nullif(btrim(p_reference), ''), 'aprobada', true, auth.uid(), now())
  returning id into sid;
  perform public.audit(p.school_id, 'payment_part', 'payments', p.id, jsonb_build_object('amount', p_amount, 'method', p_method));
  return sid;
end;
$$;
revoke execute on function public.register_payment_part(uuid, integer, public.payment_method, text) from public, anon;
grant execute on function public.register_payment_part(uuid, integer, public.payment_method, text) to authenticated;
