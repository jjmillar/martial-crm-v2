-- Tienda: the school sells products (gis, rashguards, bebidas…) from the CRM and students buy them from their portal.
-- * Catalog: products (price, photo, active) with one or more variants (talla/color/sabor), each with its stock
--   (null = no stock control). Admins write; staff read everything; students read only active products of their schools.
-- * Orders: only through shop_place_order (definer). The DB prices every line, reserves stock under row locks (no
--   overselling) and creates a pending payment of kind 'tienda': from there it is a normal payment (transfer/cash,
--   abonos, review in Tareas, "Recaudado"). Cancelling an undelivered order returns the stock and voids the payment
--   (fallido); orders with money paid must be refunded first.
-- * Restock: admins add units; with a cost, the purchase is registered as an expense (category 'mercaderia').
-- * Product photos live in the private avatars bucket under <school>/products/<product>/… (see avatar_access below).
-- Security: no direct writes to orders/items; explicit grants; nothing for anon; sales, cancellations, deliveries and
-- restocks go to the audit log.

alter type public.payment_kind add value if not exists 'tienda';
alter type public.expense_category add value if not exists 'mercaderia';

-- Catalog ----------------------------------------------------------------------------------------------------------
create table public.shop_products (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  description text check (description is null or length(description) <= 400),
  price integer not null check (price > 0 and price <= 100000000),
  photo_path text check (photo_path is null or length(photo_path) <= 300),
  active boolean not null default true,
  sort integer not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, school_id)
);
create index shop_products_school_idx on public.shop_products (school_id, active, sort, name);
create trigger shop_products_created_by before insert on public.shop_products
  for each row execute function public.set_created_by();
create trigger shop_products_set_updated_at before update on public.shop_products
  for each row execute function public.set_updated_at();
create trigger shop_products_school_fixed before update on public.shop_products
  for each row execute function public.prevent_school_change();

create table public.shop_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  school_id uuid not null references public.schools (id) on delete cascade,
  label text not null default '' check (length(label) <= 40),
  stock integer check (stock is null or (stock >= 0 and stock <= 1000000)),
  active boolean not null default true,
  sort smallint not null default 0,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  unique (product_id, label),
  foreign key (product_id, school_id) references public.shop_products (id, school_id) on delete cascade
);
create index shop_variants_product_idx on public.shop_variants (product_id, sort);
create trigger shop_variants_school_fixed before update on public.shop_variants
  for each row execute function public.prevent_school_change();

-- Orders -------------------------------------------------------------------------------------------------------------
create type public.shop_order_status as enum ('activo', 'cancelado');

create table public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  payment_id uuid not null unique,
  status public.shop_order_status not null default 'activo',
  delivered_at timestamptz,
  delivered_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete restrict,
  foreign key (payment_id, school_id) references public.payments (id, school_id) on delete restrict
);
create index shop_orders_school_idx on public.shop_orders (school_id, created_at desc);
create index shop_orders_student_idx on public.shop_orders (student_id, created_at desc);

-- Lines keep a snapshot (name, variant, price): the catalog can change or be deleted without touching past sales.
create table public.shop_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  school_id uuid not null references public.schools (id) on delete cascade,
  product_id uuid,
  variant_id uuid,
  name text not null,
  variant_label text not null default '',
  unit_price integer not null check (unit_price > 0),
  qty integer not null check (qty between 1 and 20),
  foreign key (order_id, school_id) references public.shop_orders (id, school_id) on delete cascade,
  foreign key (product_id, school_id) references public.shop_products (id, school_id) on delete set null (product_id),
  foreign key (variant_id, school_id) references public.shop_variants (id, school_id) on delete set null (variant_id)
);
create index shop_order_items_order_idx on public.shop_order_items (order_id);
create index shop_order_items_variant_idx on public.shop_order_items (variant_id) where variant_id is not null;

-- RLS ------------------------------------------------------------------------------------------------------------------
alter table public.shop_products enable row level security;
alter table public.shop_variants enable row level security;
alter table public.shop_orders enable row level security;
alter table public.shop_order_items enable row level security;
revoke all on public.shop_products, public.shop_variants, public.shop_orders, public.shop_order_items from anon;
revoke insert, update, delete, truncate on public.shop_orders, public.shop_order_items from authenticated;
grant select on public.shop_orders, public.shop_order_items to authenticated;

create policy shop_products_select on public.shop_products for select to authenticated
  using (public.is_school_member(school_id) or (active and public.is_student_user(school_id)));
create policy shop_products_insert on public.shop_products for insert to authenticated
  with check (public.has_school_role(school_id, array['admin']::public.school_role[]));
create policy shop_products_update on public.shop_products for update to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]))
  with check (public.has_school_role(school_id, array['admin']::public.school_role[]));
create policy shop_products_delete on public.shop_products for delete to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]));

create policy shop_variants_select on public.shop_variants for select to authenticated
  using (public.is_school_member(school_id) or (active and public.is_student_user(school_id)
    and exists (select 1 from public.shop_products p where p.id = product_id and p.active)));
create policy shop_variants_insert on public.shop_variants for insert to authenticated
  with check (public.has_school_role(school_id, array['admin']::public.school_role[]));
create policy shop_variants_update on public.shop_variants for update to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]))
  with check (public.has_school_role(school_id, array['admin']::public.school_role[]));
create policy shop_variants_delete on public.shop_variants for delete to authenticated
  using (public.has_school_role(school_id, array['admin']::public.school_role[]));

create policy shop_orders_select on public.shop_orders for select to authenticated
  using (public.is_school_member(school_id) or student_id in (select public.my_student_ids()));
create policy shop_order_items_select on public.shop_order_items for select to authenticated
  using (public.is_school_member(school_id)
    or order_id in (select o.id from public.shop_orders o where o.student_id in (select public.my_student_ids())));

-- Place an order --------------------------------------------------------------------------------------------------
-- p_items: [{"variant_id": uuid, "qty": 1..20}, …] (1..20 lines; repeated variants add up). Students order for their own
-- records (or their children); staff of the school for any of its students. Students: ≤ 5 unpaid orders, rate limited.
create or replace function public.shop_place_order(p_student_id uuid, p_items jsonb)
returns table (order_id uuid, payment_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  st public.students;
  staff boolean;
  v record;
  r record;
  info jsonb := '{}'::jsonb;
  total bigint := 0;
  lines text[] := '{}';
  concept text;
  oid uuid;
  pid uuid;
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  select * into st from public.students s where s.id = p_student_id;
  if not found then raise exception 'student not found'; end if;
  staff := public.is_school_member(st.school_id);
  if not staff and (p_student_id is null or p_student_id not in (select public.my_student_ids())) then
    raise exception 'student not found';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'invalid items';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object') then raise exception 'invalid items'; end if;
  if exists (select 1 from jsonb_to_recordset(p_items) x(variant_id uuid, qty integer)
             where x.variant_id is null or x.qty is null or x.qty < 1 or x.qty > 20) then
    raise exception 'invalid quantity';
  end if;
  if not staff then
    if (select count(*) from public.shop_orders o join public.payments p on p.id = o.payment_id
        where o.student_id = p_student_id and o.status = 'activo' and p.status = 'pendiente') >= 5 then
      raise exception 'too many open orders';
    end if;
    if not public.rate_limit_hit('shop_order', auth.uid()::text, 20, 3600) then raise exception 'rate limited'; end if;
  end if;

  -- Lock the variants in a fixed order (no deadlocks), check and reserve stock.
  for v in
    select x.variant_id, sum(x.qty)::integer qty from jsonb_to_recordset(p_items) x(variant_id uuid, qty integer)
    group by x.variant_id order by x.variant_id
  loop
    if v.qty > 20 then raise exception 'invalid quantity'; end if;
    select va.id, va.label, va.stock, va.active, pr.name, pr.price, pr.active pactive, pr.id product_id into r
    from public.shop_variants va join public.shop_products pr on pr.id = va.product_id
    where va.id = v.variant_id and va.school_id = st.school_id
    for update of va;
    if not found or not r.active or not r.pactive then raise exception 'product not available'; end if;
    if r.stock is not null and r.stock < v.qty then raise exception 'out of stock'; end if;
    if r.stock is not null then update public.shop_variants set stock = stock - v.qty where id = r.id; end if;
    total := total + r.price::bigint * v.qty;
    info := info || jsonb_build_object(r.id::text, jsonb_build_object('name', r.name, 'label', r.label, 'price', r.price, 'product', r.product_id));
  end loop;
  if total > 100000000 then raise exception 'order too large'; end if;

  -- Lines in the order the buyer listed them.
  for v in
    select x.variant_id, sum(x.qty)::integer qty, min(x.ord) o
    from (select (e.item ->> 'variant_id')::uuid variant_id, (e.item ->> 'qty')::integer qty, e.ord
          from jsonb_array_elements(p_items) with ordinality e(item, ord)) x
    group by x.variant_id order by o
  loop
    lines := array_append(lines, (info -> v.variant_id::text ->> 'name')
      || case when (info -> v.variant_id::text ->> 'label') <> '' then ' ' || (info -> v.variant_id::text ->> 'label') else '' end
      || ' ×' || v.qty);
  end loop;
  concept := 'Tienda: ' || array_to_string(lines, ', ');
  if length(concept) > 120 then concept := left(concept, 119) || '…'; end if;

  insert into public.payments (school_id, student_id, concept, amount, kind, status)
  values (st.school_id, st.id, concept, total::integer, 'tienda', 'pendiente')
  returning id into pid;
  insert into public.shop_orders (school_id, student_id, payment_id) values (st.school_id, st.id, pid) returning id into oid;
  insert into public.shop_order_items (order_id, school_id, product_id, variant_id, name, variant_label, unit_price, qty)
  select oid, st.school_id, (info -> g.variant_id::text ->> 'product')::uuid, g.variant_id,
         info -> g.variant_id::text ->> 'name', info -> g.variant_id::text ->> 'label',
         (info -> g.variant_id::text ->> 'price')::integer, g.qty
  from (select x.variant_id, sum(x.qty)::integer qty, min(x.ord) o
        from (select (e.item ->> 'variant_id')::uuid variant_id, (e.item ->> 'qty')::integer qty, e.ord
          from jsonb_array_elements(p_items) with ordinality e(item, ord)) x
        group by x.variant_id) g
  order by g.o;
  perform public.audit(st.school_id, 'shop_order', 'shop_orders', oid,
    jsonb_build_object('student_id', st.id, 'amount', total, 'by_staff', staff));
  order_id := oid;
  payment_id := pid;
  return next;
end;
$$;
revoke execute on function public.shop_place_order(uuid, jsonb) from public, anon;
grant execute on function public.shop_place_order(uuid, jsonb) to authenticated;

-- Cancel an order: students their own (nothing paid, nothing in review, not delivered); admins any order without money
-- paid (a refunded payment counts as nothing paid). Undelivered → stock back. A pending payment is voided (fallido).
create or replace function public.shop_cancel_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.shop_orders;
  p public.payments;
  admin boolean;
begin
  select * into o from public.shop_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  admin := public.has_school_role(o.school_id, array['admin']::public.school_role[]);
  if not admin and o.student_id not in (select public.my_student_ids()) then raise exception 'order not found'; end if;
  if o.status = 'cancelado' then raise exception 'already cancelled'; end if;
  select * into p from public.payments where id = o.payment_id for update;
  if p.status <> 'reembolsado' and (p.status = 'pagado' or p.paid_amount > 0) then raise exception 'order has payments'; end if;
  if exists (select 1 from public.payment_submissions where payment_id = p.id and status = 'pendiente') then
    raise exception 'payment in review';
  end if;
  if not admin and o.delivered_at is not null then raise exception 'already delivered'; end if;
  if o.delivered_at is null then
    update public.shop_variants va set stock = va.stock + i.qty
    from (select variant_id, sum(qty)::integer qty from public.shop_order_items where order_id = o.id and variant_id is not null group by variant_id) i
    where va.id = i.variant_id and va.stock is not null;
  end if;
  update public.shop_orders set status = 'cancelado', cancelled_at = now(), cancelled_by = auth.uid() where id = o.id;
  if p.status = 'pendiente' then update public.payments set status = 'fallido' where id = p.id; end if;
  perform public.audit(o.school_id, 'shop_cancel', 'shop_orders', o.id, jsonb_build_object('amount', p.amount, 'by_admin', admin));
end;
$$;
revoke execute on function public.shop_cancel_order(uuid) from public, anon;
grant execute on function public.shop_cancel_order(uuid) to authenticated;

-- Staff mark an order delivered (or undo it). Paid or not: schools also hand things over and collect later.
create or replace function public.shop_set_delivered(p_order_id uuid, p_delivered boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.shop_orders;
begin
  select * into o from public.shop_orders where id = p_order_id for update;
  if not found or not public.is_school_member(o.school_id) then raise exception 'order not found'; end if;
  if o.status = 'cancelado' then raise exception 'order cancelled'; end if;
  update public.shop_orders
  set delivered_at = case when coalesce(p_delivered, true) then coalesce(o.delivered_at, now()) end,
      delivered_by = case when coalesce(p_delivered, true) then coalesce(o.delivered_by, auth.uid()) end
  where id = o.id;
  perform public.audit(o.school_id, 'shop_deliver', 'shop_orders', o.id, jsonb_build_object('delivered', coalesce(p_delivered, true)));
end;
$$;
revoke execute on function public.shop_set_delivered(uuid, boolean) from public, anon;
grant execute on function public.shop_set_delivered(uuid, boolean) to authenticated;

-- Admins add stock. With a cost, the purchase becomes an expense (Mercadería), paid now or pending. Returns its id.
create or replace function public.shop_restock(p_variant_id uuid, p_qty integer, p_cost integer default null, p_paid boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  eid uuid;
begin
  select va.id, va.school_id, va.label, va.stock, pr.name into r
  from public.shop_variants va join public.shop_products pr on pr.id = va.product_id
  where va.id = p_variant_id for update of va;
  if not found or not public.has_school_role(r.school_id, array['admin']::public.school_role[]) then
    raise exception 'product not found';
  end if;
  if r.stock is null then raise exception 'no stock control'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 10000 then raise exception 'invalid quantity'; end if;
  if p_cost is not null and (p_cost < 1 or p_cost > 100000000) then raise exception 'invalid cost'; end if;
  update public.shop_variants set stock = least(stock + p_qty, 1000000) where id = r.id;
  if p_cost is not null then
    insert into public.expenses (school_id, category, concept, amount, status)
    values (r.school_id, 'mercaderia',
            left('Compra: ' || r.name || case when r.label <> '' then ' ' || r.label else '' end || ' ×' || p_qty, 120),
            p_cost, case when coalesce(p_paid, true) then 'pagado' else 'pendiente' end::public.expense_status)
    returning id into eid;
  end if;
  perform public.audit(r.school_id, 'shop_restock', 'shop_variants', r.id, jsonb_build_object('qty', p_qty, 'cost', p_cost, 'expense_id', eid));
  return eid;
end;
$$;
revoke execute on function public.shop_restock(uuid, integer, integer, boolean) from public, anon;
grant execute on function public.shop_restock(uuid, integer, integer, boolean) to authenticated;

-- Product photos: <school>/products/<product>/<file> in the avatars bucket. Read: staff and students of the school;
-- write: admins. Everything else as before.
create or replace function public.avatar_access(p_name text, p_write boolean)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  parts text[] := string_to_array(p_name, '/');
  sid uuid;
  oid uuid;
  st public.students;
  te public.teachers;
begin
  if auth.uid() is null or p_name is null or p_name ~ '\.\.' or coalesce(array_length(parts, 1), 0) not in (3, 4) then
    return false;
  end if;
  -- users/<uid>/<file>
  if parts[1] = 'users' and array_length(parts, 1) = 3 then
    if parts[2] !~ '^[0-9a-f-]{36}$' then return false; end if;
    oid := parts[2]::uuid;
    if oid = auth.uid() then return true; end if;
    if p_write then return false; end if;
    return public.is_ceo() or exists (
      select 1 from public.school_members a join public.school_members b on a.school_id = b.school_id
      where a.user_id = auth.uid() and b.user_id = oid);
  end if;
  -- <school>/<students|teachers|products>/<id>/<file>
  if array_length(parts, 1) <> 4 or parts[1] !~ '^[0-9a-f-]{36}$' or parts[3] !~ '^[0-9a-f-]{36}$' then return false; end if;
  sid := parts[1]::uuid;
  oid := parts[3]::uuid;
  if parts[2] = 'students' then
    select * into st from public.students where id = oid and school_id = sid;
    if not found then return false; end if;
    return public.is_school_member(sid) or oid in (select public.my_student_ids());
  elsif parts[2] = 'teachers' then
    select * into te from public.teachers where id = oid and school_id = sid;
    if not found then return false; end if;
    return case when p_write then public.has_school_role(sid, array['admin']::public.school_role[]) else public.is_school_member(sid) end;
  elsif parts[2] = 'products' then
    if not exists (select 1 from public.shop_products where id = oid and school_id = sid) then return false; end if;
    return case when p_write then public.has_school_role(sid, array['admin']::public.school_role[])
                else public.is_school_member(sid) or public.is_student_user(sid) end;
  end if;
  return false;
end;
$$;
revoke execute on function public.avatar_access(text, boolean) from public, anon;
grant execute on function public.avatar_access(text, boolean) to authenticated;
