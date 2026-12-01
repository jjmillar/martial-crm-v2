// Invited platform operators (odd/tasks/operadores.md): only the owner (root operator, aal2) lists and removes
// operators; invited operators run the console but never manage the team; nothing can be written directly.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const AAL2 = { aal: 'aal2' }
const ROOT = await newUser(db, 'root'), OP = await newUser(db, 'ayudante'), OWNER = await newUser(db, 'owner')
// The hand-made operator existed before this migration's backfill in prod; here the service role adds both.
await db.query(`insert into public.platform_operators (user_id, username, is_root) values ($1, 'martialroot', true)`, [ROOT])
await db.query(`insert into public.platform_operators (user_id, username, invited_by) values ($1, 'ayudante', $2)`, [OP, ROOT])
await db.query(`insert into public.owners (user_id) values ($1)`, [OWNER])
await db.query(`insert into auth.mfa_factors (user_id) values ($1)`, [ROOT])
await db.query(`update auth.users set last_sign_in_at = now() where id = $1`, [ROOT])

// Root check
const isRoot = (id, extra = AAL2) => as(db, id, `select public.is_platform_root() r`, [], extra).then((r) => r.rows[0].r)
check('root with aal2 is root', (await isRoot(ROOT)) === true)
check('root without aal2 is not root', (await isRoot(ROOT, {})) === false)
check('an invited operator is not root', (await isRoot(OP)) === false)
check('an invited operator still runs the console', (await as(db, OP, `select public.is_platform_operator() o`, [], AAL2)).rows[0].o === true)
check('an owner is not root', (await isRoot(OWNER)) === false)
const who = (await as(db, ROOT, `select public.platform_whoami() w`, [], AAL2)).rows[0].w
check('whoami tells the owner they are root', who.root === true && (await as(db, OP, `select public.platform_whoami() w`, [], AAL2)).rows[0].w.root === false, who)

// List
const list = await tryAs(db, ROOT, `select * from public.platform_operators_list()`, [], AAL2)
const me = list.rows?.find((r) => r.user_id === ROOT), op = list.rows?.find((r) => r.user_id === OP)
check('root lists operators with email, invitation and 2FA state', list.ok && list.rows.length === 2
  && me.is_root && me.mfa === true && me.pending === false
  && op.email === 'ayudante@test.cl' && op.pending === true && op.mfa === false && op.invited_by === 'martialroot', list.err ?? list.rows)
check('root without aal2 cannot list', !(await tryAs(db, ROOT, `select * from public.platform_operators_list()`)).ok)
check('an invited operator cannot list the team', !(await tryAs(db, OP, `select * from public.platform_operators_list()`, [], AAL2)).ok)
check('an owner cannot list operators', !(await tryAs(db, OWNER, `select * from public.platform_operators_list()`, [], AAL2)).ok)
check('anon cannot list operators', !(await tryAs(db, null, `select * from public.platform_operators_list()`)).ok)

// Direct writes are closed
check('nobody inserts operators directly', !(await tryAs(db, ROOT, `insert into public.platform_operators (user_id, username) values ($1,'colado')`, [OWNER], AAL2)).ok)
check('an operator cannot make themselves root', (await tryAs(db, OP, `update public.platform_operators set is_root = true where user_id = $1`, [OP], AAL2)).affected !== 1
  && (await db.query(`select is_root from public.platform_operators where user_id=$1`, [OP])).rows[0].is_root === false)
check('nobody writes the audit log directly', !(await tryAs(db, ROOT, `insert into public.platform_operator_events (actor, action, username) values ($1,'invitado','x')`, [ROOT], AAL2)).ok)
check('the audit log is not readable directly', !(await tryAs(db, OP, `select * from public.platform_operator_events`, [], AAL2)).ok
  || (await as(db, OP, `select count(*)::int c from public.platform_operator_events`, [], AAL2)).rows[0].c === 0)

// Remove
const rm = (by, target, extra = AAL2) => tryAs(db, by, `select public.platform_remove_operator($1) r`, [target], extra)
check('an invited operator cannot remove anyone', !(await rm(OP, ROOT)).ok && !(await rm(OP, OP)).ok)
check('root without aal2 cannot remove', !(await rm(ROOT, OP, {})).ok)
check('root cannot remove themselves', !(await rm(ROOT, ROOT)).ok)
check('removing someone who is not an operator fails', !(await rm(ROOT, OWNER)).ok)
const out = await rm(ROOT, OP)
check('root removes an invited operator; the account had no other role, so it can be deleted', out.ok && out.rows[0].r.username === 'ayudante' && out.rows[0].r.delete_account === true, out.err ?? out.rows)
check('the removed operator loses the console at once', (await as(db, OP, `select public.is_platform_operator() o`, [], AAL2)).rows[0].o === false)
const ev = (await db.query(`select action, username, actor from public.platform_operator_events order by id`)).rows
check('the removal is in the audit log', ev.some((e) => e.action === 'quitado' && e.username === 'ayudante' && e.actor === ROOT), ev)

// An operator who also owns schools keeps that account when removed
const BOTH = await newUser(db, 'ambos')
await db.query(`insert into public.platform_operators (user_id, username, invited_by) values ($1,'ambos',$2)`, [BOTH, ROOT])
await db.query(`insert into public.owners (user_id) values ($1)`, [BOTH])
const out2 = await rm(ROOT, BOTH)
check('an operator with another role is removed but the account is kept', out2.ok && out2.rows[0].r.delete_account === false, out2.err ?? out2.rows)
report()
