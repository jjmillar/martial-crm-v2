// Migration 20261210000001: partial payments (abonos). A pending payment is paid in parts (transfer or cash); the DB
// keeps paid_amount = approved parts; when they reach the amount the payment is paid. Students report parts (≤ balance),
// admins approve them or register them directly. paid_amount is never written by a client.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const one = async (sql, p) => (await db.query(sql, p)).rows[0]
const OWNER = await newUser(db, 'owner'), ADM = await newUser(db, 'adm'), USR = await newUser(db, 'profe'), S1 = await newUser(db, 'cami'), S2 = await newUser(db, 'pedro')
const OWNER2 = await newUser(db, 'owner2')
await db.query(`insert into public.owners (user_id) values ($1), ($2)`, [OWNER, OWNER2])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
await as(db, OWNER2, `select public.create_school('Dojo Dos','dojo-dos')`)
await db.query(`insert into public.school_members (school_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'user')`, [sc, ADM, USR])
await as(db, OWNER, `update public.schools set transfer_account_number='11111111' where id=$1`, [sc])
const mk = async (user, first) => (await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, user_id) values ($1,$2,'X',$3) returning id`, [sc, first, user])).rows[0].id
const st1 = await mk(S1, 'Camila'), st2 = await mk(S2, 'Pedro')
const pay = async (sid, amount = 30000) => (await as(db, OWNER, `insert into public.payments (school_id, student_id, concept, amount) values ($1,$2,'Mensualidad',$3) returning id`, [sc, sid, amount])).rows[0].id
const submit = (user, pid, amount = null, method = 'transferencia') => tryAs(db, user, `select public.submit_payment($1,$2,'op',$3) id`, [pid, method, amount])
const decide = (user, sid, ok = true) => tryAs(db, user, `select public.decide_payment_submission($1,$2)`, [sid, ok])
const part = (user, pid, amount, method = 'efectivo', ref = null) => tryAs(db, user, `select public.register_payment_part($1,$2,$3,$4) id`, [pid, amount, method, ref])
const state = (pid) => one(`select status, paid_amount, method, paid_at is not null paid from public.payments where id=$1`, [pid])

// ---- Student parts ---------------------------------------------------------------------------------------------
const p1 = await pay(st1)
check('a new payment starts with nothing paid', (await state(p1)).paid_amount === 0)
check('the old 3-argument call still pays the whole balance', (await tryAs(db, S1, `select public.submit_payment($1,'transferencia','op') id`, [p1])).ok)
const whole = await one(`select amount from public.payment_submissions where payment_id=$1`, [p1])
check('…for the full amount', whole.amount === 30000, whole)
await db.query(`delete from public.payment_submissions where payment_id=$1`, [p1])

const s1 = await submit(S1, p1, 10000)
check('the student reports a part', s1.ok, s1.err)
check('a part is pending until approved', (await state(p1)).paid_amount === 0 && (await state(p1)).status === 'pendiente')
check('one review at a time', !(await submit(S1, p1, 5000)).ok)
const d1 = await decide(ADM, s1.rows[0].id)
check('the admin approves the part', d1.ok, d1.err)
let st = await state(p1)
check('approved part → paid_amount 10000, still pending', st.paid_amount === 10000 && st.status === 'pendiente' && !st.paid, st)
const over = await submit(S1, p1, 20001)
check('a part over the balance is refused', !over.ok && /exceeds balance/.test(over.err), over.err)
check('zero or negative parts are refused', !(await submit(S1, p1, 0)).ok && !(await submit(S1, p1, -5)).ok)
const cash = await submit(S1, p1, 5000, 'efectivo')
check('the next part can be cash ("y/o")', cash.ok, cash.err)
await decide(OWNER, cash.rows[0].id)
st = await state(p1)
check('two parts add up (15000), method follows the last part', st.paid_amount === 15000 && st.method === 'efectivo' && st.status === 'pendiente', st)
const rest = await submit(S1, p1) // null amount → the whole balance
check('no amount = the whole balance', rest.ok && (await one(`select amount from public.payment_submissions where id=$1`, [rest.rows[0].id])).amount === 15000, rest.err)
const rej = await decide(ADM, rest.rows[0].id, false)
check('a rejected part does not count', rej.ok && (await state(p1)).paid_amount === 15000)
const last = await submit(S1, p1, 15000)
await decide(ADM, last.rows[0].id)
st = await state(p1)
check('the last part pays it: pagado, paid_at stamped', st.status === 'pagado' && st.paid && st.paid_amount === 30000, st)
check('a paid payment takes no more parts', !(await submit(S1, p1, 1)).ok && !(await part(ADM, p1, 1)).ok)
check('the student parts are not marked as registered by the school', (await one(`select bool_or(by_school) b from public.payment_submissions where payment_id=$1`, [p1])).b === false)
check('tarjeta is still not enabled', !(await submit(S1, await pay(st1), 1000, 'tarjeta')).ok)
check("cannot report a part of someone else's payment", !(await submit(S2, await pay(st1), 1000)).ok)

// ---- Admin registers parts directly ---------------------------------------------------------------------------
const p2 = await pay(st2, 50000)
const a1 = await part(ADM, p2, 20000, 'transferencia', 'llegó el lunes')
check('an admin registers a part directly', a1.ok, a1.err)
const row = await one(`select status, by_school, decided_by, submitted_by, reference from public.payment_submissions where id=$1`, [a1.rows[0].id])
check('…approved, marked as by the school, with its note', row.status === 'aprobada' && row.by_school && row.decided_by === ADM && row.submitted_by === ADM && row.reference === 'llegó el lunes', row)
check('…and counted', (await state(p2)).paid_amount === 20000)
check('a "usuario" member cannot register parts', !(await part(USR, p2, 1000)).ok)
check('a student cannot register parts', !(await part(S2, p2, 1000)).ok)
check('anon cannot', !(await part(null, p2, 1000)).ok)
check('another school cannot', !(await part(OWNER2, p2, 1000)).ok)
check('admin parts: only transfer or cash', !(await part(ADM, p2, 1000, 'tarjeta')).ok && !(await part(ADM, p2, 1000, 'otro')).ok)
check('admin parts: not over the balance', !(await part(ADM, p2, 30001)).ok)
const pend = await submit(S2, p2, 1000)
check('while the student has a part in review, the admin decides it first', !(await part(ADM, p2, 1000)).ok)
await decide(ADM, pend.rows[0].id)
check('the owner registers the rest → paid', (await part(OWNER, p2, 29000)).ok && (await state(p2)).status === 'pagado')

// ---- paid_amount is the DB's ---------------------------------------------------------------------------------
const p3 = await pay(st1, 40000)
await part(ADM, p3, 10000)
const forge = await tryAs(db, ADM, `update public.payments set paid_amount = 40000 where id = $1`, [p3])
check('an admin cannot write paid_amount', !forge.ok && (await state(p3)).paid_amount === 10000, forge.err)
const forgeIns = await tryAs(db, ADM, `insert into public.payments (school_id, student_id, concept, amount, paid_amount) values ($1,$2,'x',1000,1000) returning paid_amount`, [sc, st1])
check('a new payment cannot start with paid_amount', !forgeIns.ok || forgeIns.rows[0].paid_amount === 0, forgeIns.err)
check('the amount cannot go below what was paid', !(await tryAs(db, ADM, `update public.payments set amount = 9000 where id = $1`, [p3])).ok)
check('the amount can still change above it', (await tryAs(db, ADM, `update public.payments set amount = 35000 where id = $1`, [p3])).ok)
check('no direct writes to parts', !(await tryAs(db, ADM, `insert into public.payment_submissions (payment_id, school_id, student_id, method, amount, status) values ($1,$2,$3,'efectivo',25000,'aprobada')`, [p3, sc, st1])).ok)

// Marking a partly paid payment paid directly keeps the parts (the rest is counted at paid_at).
const p4 = await pay(st2, 20000)
await part(ADM, p4, 5000)
const inReview = await submit(S2, p4, 3000)
await as(db, ADM, `update public.payments set status = 'pagado' where id = $1`, [p4])
st = await state(p4)
check('marked paid directly: paid, the review in course is approved and counted', st.status === 'pagado' && st.paid_amount === 8000 && (await one(`select status from public.payment_submissions where id=$1`, [inReview.rows[0].id])).status === 'aprobada', st)

// Plan activation waits for the whole amount.
const plan = (await as(db, OWNER, `insert into public.plans (school_id, name, price, duration_days) values ($1,'Mensual',30000,30) returning id`, [sc])).rows[0].id
const enr = (await as(db, S1, `select public.contract_plan($1,$2) r`, [st1, plan])).rows[0].r
const pe = (await one(`select id from public.payments where enrollment_id = $1`, [enr.enrollment_id ?? enr.id]))?.id
if (pe) {
  await part(ADM, pe, 10000)
  check('a partly paid plan payment does not activate the enrollment yet', (await one(`select status from public.enrollments where id = (select enrollment_id from public.payments where id=$1)`, [pe])).status === 'pendiente')
  await part(ADM, pe, 20000)
  check('the last part activates it', (await one(`select status from public.enrollments where id = (select enrollment_id from public.payments where id=$1)`, [pe])).status === 'activa')
} else check('contract_plan created a payment', false, enr)

// Grants
const g = await one(`select has_function_privilege('anon', 'public.register_payment_part(uuid,integer,public.payment_method,text)', 'execute') a,
  has_function_privilege('authenticated', 'public.register_payment_part(uuid,integer,public.payment_method,text)', 'execute') u,
  has_function_privilege('anon', 'public.submit_payment(uuid,public.payment_method,text,integer)', 'execute') sa`)
check('grants: authenticated only', !g.a && g.u && !g.sa, g)

report()
