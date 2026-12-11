// Migration 20261211000001: the school's shop. Products with variants and stock; orders only through definer RPCs
// (price and stock are the DB's); every order is a pending payment of kind 'tienda' (so it is income like any other);
// restocks can be registered as an expense (Mercadería). Students see only active products of their schools.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const one = async (sql, p) => (await db.query(sql, p)).rows[0]
const OWNER = await newUser(db, 'owner'), ADM = await newUser(db, 'adm'), USR = await newUser(db, 'profe'), S1 = await newUser(db, 'cami'), S2 = await newUser(db, 'pedro')
const OWNER2 = await newUser(db, 'owner2'), MOM = await newUser(db, 'mama')
await db.query(`insert into public.owners (user_id) values ($1), ($2)`, [OWNER, OWNER2])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
const sc2 = (await as(db, OWNER2, `select (public.create_school('Dojo Dos','dojo-dos')).id`)).rows[0].id
await db.query(`insert into public.school_members (school_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'user')`, [sc, ADM, USR])
const mk = async (school, owner, user, first) => (await as(db, owner, `insert into public.students (school_id, first_name, first_last_name, user_id) values ($1,$2,'X',$3) returning id`, [school, first, user])).rows[0].id
const st1 = await mk(sc, OWNER, S1, 'Camila'), st2 = await mk(sc, OWNER, S2, 'Pedro')
const kid = await mk(sc, OWNER, null, 'Tomás')
await db.query(`insert into public.student_guardians (student_id, school_id, guardian_id) values ($1,$2,$3)`, [kid, sc, MOM])
const other = await mk(sc2, OWNER2, null, 'Lejos')

// ---- Catalog ------------------------------------------------------------------------------------------------------
const product = (user, name, price, extra = {}) => tryAs(db, user,
  `insert into public.shop_products (school_id, name, price, description, active) values ($1,$2,$3,$4,$5) returning id`,
  [extra.school ?? sc, name, price, extra.description ?? null, extra.active ?? true])
const variant = (user, pid, label, stock, school = sc) => tryAs(db, user,
  `insert into public.shop_variants (product_id, school_id, label, stock) values ($1,$2,$3,$4) returning id`, [pid, school, label, stock])

const gi = await product(ADM, 'Gi blanco', 45000, { description: 'Algodón 450 g' })
check('an admin creates a product', gi.ok, gi.err)
const giId = gi.rows[0].id
const giA1 = (await variant(ADM, giId, 'A1', 3)).rows[0].id
const giA2 = (await variant(ADM, giId, 'A2', 1)).rows[0].id
const water = (await product(OWNER, 'Agua', 1000)).rows[0].id
const waterU = (await variant(OWNER, water, '', null)).rows[0].id // null stock = no stock control
const hidden = (await product(ADM, 'Prototipo', 9000, { active: false })).rows[0].id
const hiddenV = (await variant(ADM, hidden, '', 5)).rows[0].id
check('a "usuario" member cannot create products', !(await product(USR, 'X', 1000)).ok)
check('a student cannot create products', !(await product(S1, 'X', 1000)).ok)
check('anon cannot create products', !(await product(null, 'X', 1000)).ok)
check('another school cannot create products here', !(await product(OWNER2, 'X', 1000)).ok)
check('price must be positive', !(await product(ADM, 'Gratis', 0)).ok)
check('stock cannot be negative', !(await variant(ADM, giId, 'A3', -1)).ok)
check('a variant must belong to the product school', !(await variant(OWNER2, giId, 'Z', 1, sc2)).ok)
const vis = async (user) => (await as(db, user, `select name from public.shop_products order by name`)).rows.map((r) => r.name)
check('staff see every product (also inactive)', (await vis(USR)).join() === 'Agua,Gi blanco,Prototipo', await vis(USR))
check('a student sees only active products', (await vis(S1)).join() === 'Agua,Gi blanco', await vis(S1))
check('a guardian sees the catalog of the child school', (await vis(MOM)).join() === 'Agua,Gi blanco', await vis(MOM))
check('another school sees nothing', (await vis(OWNER2)).length === 0)
check('anon sees nothing', (await tryAs(db, null, `select id from public.shop_products`)).rows?.length === 0 || !(await tryAs(db, null, `select id from public.shop_products`)).ok)
check('a student sees only variants of active products', (await as(db, S1, `select count(*)::int n from public.shop_variants`)).rows[0].n === 3)
check('a student cannot edit a price', (await tryAs(db, S1, `update public.shop_products set price=1 where id=$1`, [giId])).affected === 0 || !(await tryAs(db, S1, `update public.shop_products set price=1 where id=$1`, [giId])).ok)
check('a student cannot edit stock', ((await tryAs(db, S1, `update public.shop_variants set stock=99 where id=$1`, [giA1])).affected ?? 0) === 0)
check('…stock unchanged', (await one(`select stock from public.shop_variants where id=$1`, [giA1])).stock === 3)

// ---- Orders ---------------------------------------------------------------------------------------------------------
const order = (user, sid, items) => tryAs(db, user, `select * from public.shop_place_order($1,$2::jsonb)`, [sid, JSON.stringify(items)])
const stock = async (v) => (await one(`select stock from public.shop_variants where id=$1`, [v])).stock

const o1 = await order(S1, st1, [{ variant_id: giA1, qty: 2 }, { variant_id: waterU, qty: 3 }])
check('a student places an order', o1.ok, o1.err)
if (!o1.ok) { report(); throw new Error(o1.err) }
const { order_id: ord1, payment_id: pay1 } = o1.rows[0]
const p1 = await one(`select school_id, student_id, kind, status, amount, concept, paid_amount from public.payments where id=$1`, [pay1])
check('…it is a pending payment of kind tienda for the student', p1.kind === 'tienda' && p1.status === 'pendiente' && p1.student_id === st1 && p1.school_id === sc, p1)
check('…priced by the DB: 2×45000 + 3×1000', p1.amount === 93000, p1.amount)
check('…with a readable concept', /^Tienda: Gi blanco A1 ×2, Agua ×3/.test(p1.concept), p1.concept)
check('…stock reserved (3 → 1), no-stock items untouched', (await stock(giA1)) === 1 && (await stock(waterU)) === null)
const items = (await as(db, S1, `select name, variant_label, unit_price, qty from public.shop_order_items where order_id=$1 order by unit_price desc`, [ord1])).rows
check('…the student sees the lines with their price snapshot', items.length === 2 && items[0].unit_price === 45000 && items[0].variant_label === 'A1', items)
check('another student does not see that order', (await as(db, S2, `select id from public.shop_orders where id=$1`, [ord1])).rows.length === 0)
check('staff see it', (await as(db, USR, `select id from public.shop_orders where id=$1`, [ord1])).rows.length === 1)
check('another school does not', (await as(db, OWNER2, `select id from public.shop_orders`)).rows.length === 0)

const over = await order(S2, st2, [{ variant_id: giA2, qty: 2 }])
check('no overselling (A2 has 1)', !over.ok && /out of stock/.test(over.err), over.err)
check('…and nothing was created or reserved', (await stock(giA2)) === 1 && (await one(`select count(*)::int n from public.payments where student_id=$1`, [st2])).n === 0)
check('a student cannot order for another student', !(await order(S1, st2, [{ variant_id: waterU, qty: 1 }])).ok)
check('a student cannot order inactive products', !(await order(S1, st1, [{ variant_id: hiddenV, qty: 1 }])).ok)
check('quantity 0 or over 20 is refused', !(await order(S1, st1, [{ variant_id: waterU, qty: 0 }])).ok && !(await order(S1, st1, [{ variant_id: waterU, qty: 21 }])).ok)
check('an empty order is refused', !(await order(S1, st1, [])).ok)
check('a variant of another school is refused', !(await order(OWNER2, other, [{ variant_id: waterU, qty: 1 }])).ok)
check('anon cannot order', !(await order(null, st1, [{ variant_id: waterU, qty: 1 }])).ok)
check('a client-sent price is ignored', (await order(S2, st2, [{ variant_id: waterU, qty: 1, unit_price: 1 }])).ok
  && (await one(`select amount from public.payments where student_id=$1 order by created_at desc limit 1`, [st2])).amount === 1000)
const g = await order(MOM, kid, [{ variant_id: waterU, qty: 2 }])
check('a guardian orders for their child', g.ok, g.err)
check('payments.kind cannot be faked as a direct insert of tienda by a student', !(await tryAs(db, S1, `insert into public.payments (school_id, student_id, concept, amount, kind) values ($1,$2,'x',1,'tienda')`, [sc, st1])).ok)

// at most 5 unpaid orders per student
for (let i = 0; i < 3; i++) await order(S2, st2, [{ variant_id: waterU, qty: 1 }])
check('a 5th unpaid order is fine', (await order(S2, st2, [{ variant_id: waterU, qty: 1 }])).ok)
const sixth = await order(S2, st2, [{ variant_id: waterU, qty: 1 }])
check('a 6th unpaid order is refused', !sixth.ok && /too many open orders/.test(sixth.err), sixth.err)

// Staff sale
const sale = await order(USR, st2, [{ variant_id: giA2, qty: 1 }])
check('staff ("usuario") register a sale for a student (no open-order cap)', sale.ok, sale.err)
check('…stock A2 → 0', (await stock(giA2)) === 0)

// ---- Cancel ---------------------------------------------------------------------------------------------------------
const cancel = (user, oid) => tryAs(db, user, `select public.shop_cancel_order($1)`, [oid])
check('another student cannot cancel it', !(await cancel(S2, ord1)).ok)
const c1 = await cancel(S1, ord1)
check('the student cancels an unpaid order', c1.ok, c1.err)
check('…stock comes back (1 → 3)', (await stock(giA1)) === 3)
check('…its payment is voided (fallido), the order cancelled', (await one(`select status from public.payments where id=$1`, [pay1])).status === 'fallido'
  && (await one(`select status from public.shop_orders where id=$1`, [ord1])).status === 'cancelado')
check('cancelling twice is refused', !(await cancel(S1, ord1)).ok)

const o2 = (await order(S1, st1, [{ variant_id: giA1, qty: 1 }])).rows[0]
const s = await tryAs(db, S1, `select public.submit_payment($1,'efectivo',null,10000) id`, [o2.payment_id])
check('the student pays a part of an order (abono)', s.ok, s.err)
check('while a payment is in review the student cannot cancel', !(await cancel(S1, o2.order_id)).ok)
await as(db, ADM, `select public.decide_payment_submission($1,true)`, [s.rows[0].id])
check('with money paid the student cannot cancel', !(await cancel(S1, o2.order_id)).ok)
check('…nor the admin (refund first)', !(await cancel(ADM, o2.order_id)).ok)
await as(db, ADM, `select public.register_payment_part($1,35000,'transferencia',null)`, [o2.payment_id])
check('when the parts complete the payment, the order is paid', (await one(`select status from public.payments where id=$1`, [o2.payment_id])).status === 'pagado')

// ---- Deliver ------------------------------------------------------------------------------------------------------
const deliver = (user, oid, on = true) => tryAs(db, user, `select public.shop_set_delivered($1,$2)`, [oid, on])
check('a student cannot mark delivered', !(await deliver(S1, o2.order_id)).ok)
check('another school cannot', !(await deliver(OWNER2, o2.order_id)).ok)
check('staff mark it delivered', (await deliver(USR, o2.order_id)).ok)
const dl = await one(`select delivered_at is not null d, delivered_by from public.shop_orders where id=$1`, [o2.order_id])
check('…stamped with who and when', dl.d && dl.delivered_by === USR, dl)
const unpaidSale = (await order(ADM, st2, [{ variant_id: giA1, qty: 1 }])).rows[0]
check('staff can deliver before it is paid (pay later)', (await deliver(ADM, unpaidSale.order_id)).ok)
const before = await stock(giA1)
check('an admin cancels a delivered unpaid order (goods kept by the student, stock not returned)', (await cancel(ADM, unpaidSale.order_id)).ok && (await stock(giA1)) === before)
check('a cancelled order cannot be delivered', !(await deliver(ADM, unpaidSale.order_id)).ok)
check('orders and items are not writable directly', !(await tryAs(db, ADM, `insert into public.shop_orders (school_id, student_id, payment_id) values ($1,$2,$3)`, [sc, st1, pay1])).ok
  && ((await tryAs(db, ADM, `update public.shop_order_items set unit_price=1`)).affected ?? 0) === 0)

// ---- Restock → expense -------------------------------------------------------------------------------------------
const restock = (user, v, qty, cost = null, paid = true) => tryAs(db, user, `select public.shop_restock($1,$2,$3,$4) id`, [v, qty, cost, paid])
const r1 = await restock(ADM, giA2, 5, 125000, true)
check('an admin restocks with a cost', r1.ok, r1.err)
check('…stock 0 → 5', (await stock(giA2)) === 5)
const ex = await one(`select category, amount, status, concept from public.expenses where id=$1`, [r1.rows[0].id])
check('…and it is a paid expense of category mercaderia', ex.category === 'mercaderia' && ex.amount === 125000 && ex.status === 'pagado' && /Gi blanco A2 ×5/.test(ex.concept), ex)
const r2 = await restock(ADM, giA2, 2)
check('restock without cost: no expense', r2.ok && r2.rows[0].id === null && (await stock(giA2)) === 7)
const r3 = await restock(OWNER, giA1, 1, 20000, false)
check('restock with a cost still to pay → pending expense', (await one(`select status from public.expenses where id=$1`, [r3.rows[0].id])).status === 'pendiente')
check('a "usuario" cannot restock', !(await restock(USR, giA2, 1)).ok)
check('a student cannot restock', !(await restock(S1, giA2, 1)).ok)
check('restocking no-stock items or 0 units is refused', !(await restock(ADM, waterU, 1)).ok && !(await restock(ADM, giA2, 0)).ok)

// ---- Audit + grants ------------------------------------------------------------------------------------------------
const acts = (await one(`select array_agg(distinct action order by action) a from public.audit_log where school_id=$1 and action like 'shop_%'`, [sc])).a
check('sales, cancellations, deliveries and restocks are audited', ['shop_cancel', 'shop_deliver', 'shop_order', 'shop_restock'].every((x) => acts?.includes(x)), acts)
const anonExec = (await one(`select bool_or(has_function_privilege('anon', p.oid, 'execute')) x from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'shop\\_%'`)).x
check('anon executes no shop function', anonExec === false)
check('a deleted product keeps old order lines (snapshot)', (await tryAs(db, ADM, `delete from public.shop_products where id=$1`, [water])).ok === false
  || (await one(`select count(*)::int n from public.shop_order_items where name='Agua'`)).n > 0)

// ---- Product photos (avatar_access) ------------------------------------------------------------------------------
const path = `${sc}/products/${giId}/a.jpg`
const acc = async (user, write) => (await as(db, user, `select public.avatar_access($1,$2) ok`, [path, write])).rows[0].ok
check('admins upload product photos', await acc(ADM, true))
check('staff ("usuario") cannot upload them', !(await acc(USR, true)))
check('students of the school read them', await acc(S1, false) && await acc(MOM, false))
check('students cannot upload them', !(await acc(S1, true)))
check('another school cannot read them', !(await acc(OWNER2, false)))

report()
