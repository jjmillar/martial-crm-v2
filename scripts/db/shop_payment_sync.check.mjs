// Migration 20261211000002: a shop order follows its payment when the school changes the payment in Contabilidad.
// Marking the payment "fallido" cancels the order (stock back if not delivered); a cancelled order's payment cannot be
// reopened (pendiente/pagado), so a student never owes money for an order that no longer exists.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const one = async (sql, p) => (await db.query(sql, p)).rows[0]
const OWNER = await newUser(db, 'owner'), S1 = await newUser(db, 'cami')
await db.query(`insert into public.owners (user_id) values ($1)`, [OWNER])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
const st = (await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, user_id) values ($1,'Camila','X',$2) returning id`, [sc, S1])).rows[0].id
const pid = (await as(db, OWNER, `insert into public.shop_products (school_id, name, price) values ($1,'Gi',45000) returning id`, [sc])).rows[0].id
const vid = (await as(db, OWNER, `insert into public.shop_variants (product_id, school_id, label, stock) values ($1,$2,'A2',3) returning id`, [pid, sc])).rows[0].id
const stock = async () => (await one(`select stock from public.shop_variants where id=$1`, [vid])).stock
const order = async () => (await as(db, S1, `select * from public.shop_place_order($1,$2::jsonb)`, [st, JSON.stringify([{ variant_id: vid, qty: 1 }])])).rows[0]
const setStatus = (payId, s) => tryAs(db, OWNER, `update public.payments set status=$2 where id=$1`, [payId, s])
const ostatus = async (oid) => (await one(`select status from public.shop_orders where id=$1`, [oid])).status

const o1 = await order()
check('ordering reserves stock (3 → 2)', (await stock()) === 2)
const f = await setStatus(o1.payment_id, 'fallido')
check('the admin marks the shop payment fallido in Contabilidad', f.ok, f.err)
check('…the order is cancelled', (await ostatus(o1.order_id)) === 'cancelado')
check('…and the stock comes back (2 → 3)', (await stock()) === 3)
const back = await setStatus(o1.payment_id, 'pendiente')
check('a cancelled order\'s payment cannot go back to pendiente', !back.ok && /order cancelled/.test(back.err), back.err)
check('…nor be marked pagado', !(await setStatus(o1.payment_id, 'pagado')).ok)

const o2 = await order()
await as(db, OWNER, `select public.shop_set_delivered($1,true)`, [o2.order_id])
const before = await stock()
await setStatus(o2.payment_id, 'fallido')
check('fallido on a delivered order cancels it without returning stock', (await ostatus(o2.order_id)) === 'cancelado' && (await stock()) === before)

const o3 = await order()
const c = await tryAs(db, S1, `select public.shop_cancel_order($1)`, [o3.order_id])
check('shop_cancel_order still works (voids the payment, stock back once)', c.ok && (await stock()) === before && (await one(`select status from public.payments where id=$1`, [o3.payment_id])).status === 'fallido', c.err)

const o4 = await order()
await setStatus(o4.payment_id, 'pagado')
check('paying a shop payment directly keeps the order active', (await ostatus(o4.order_id)) === 'activo')
await setStatus(o4.payment_id, 'reembolsado')
check('a refund keeps the order (the admin decides to cancel it)', (await ostatus(o4.order_id)) === 'activo')
check('…and then it can be cancelled', (await tryAs(db, OWNER, `select public.shop_cancel_order($1)`, [o4.order_id])).ok)

const plain = (await as(db, OWNER, `insert into public.payments (school_id, student_id, concept, amount) values ($1,$2,'Mensualidad',30000) returning id`, [sc, st])).rows[0].id
check('other payments are untouched (fallido and back)', (await setStatus(plain, 'fallido')).ok && (await setStatus(plain, 'pendiente')).ok)
report()
