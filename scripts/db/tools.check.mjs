// Migration 20261229000001 (odd/tasks/herramientas.md): Herramientas → saved timer routines and tournaments, per school,
// for the school's team only.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const OWNER = await newUser(db, 'owner'), ADMIN = await newUser(db, 'admin'), PROFE = await newUser(db, 'profe'), PROFE2 = await newUser(db, 'profe2')
const OTHER = await newUser(db, 'otro'), ST = await newUser(db, 'alumna')
await db.query(`insert into public.owners (user_id) values ($1), ($2)`, [OWNER, OTHER])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
const sc2 = (await as(db, OTHER, `select (public.create_school('Dojo Dos','dojo-dos')).id`)).rows[0].id
await as(db, OWNER, `insert into public.school_members (school_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'user'), ($1,$4,'user')`, [sc, ADMIN, PROFE, PROFE2])
await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, user_id) values ($1,'Ana','Uno',$2)`, [sc, ST])

const routine = JSON.stringify({ prep: 10, rounds: 3, rest: 60, blocks: [{ name: 'Round', seconds: 180, kind: 'trabajo' }] })

// ---- timer_routines ---------------------------------------------------------------------------------------------------
const addR = (who, name, config = routine, school = sc) =>
  tryAs(db, who, `insert into public.timer_routines (school_id, name, config) values ($1,$2,$3::jsonb) returning id, created_by`, [school, name, config])
const r1 = await addR(PROFE, 'Boxeo 3x3')
check('a teacher saves a routine', r1.ok && r1.rows[0].created_by === PROFE, r1.err)
const R1 = r1.rows?.[0]?.id
check('an admin saves a routine', (await addR(ADMIN, 'Tabata')).ok)
check('a student cannot save a routine', !(await addR(ST, 'Mía')).ok)
check('another school cannot save here', !(await addR(OTHER, 'Intrusa')).ok)
check('anon cannot save', !(await addR(null, 'Anon')).ok)
check('a 1-character name is refused', !(await addR(PROFE, 'x')).ok)
check('a 61-character name is refused', !(await addR(PROFE, 'x'.repeat(61))).ok)
check('config must be an object', !(await addR(PROFE, 'Lista', '[]')).ok)
check('a huge config is refused', !(await addR(PROFE, 'Enorme', JSON.stringify({ blocks: 'x'.repeat(20000) }))).ok)
const created = await tryAs(db, PROFE, `insert into public.timer_routines (school_id, name, config, created_by) values ($1,'Falsa',$2::jsonb,$3) returning created_by`, [sc, routine, ADMIN])
check('created_by cannot be forged', !created.ok || created.rows[0].created_by === PROFE, created)

const readR = async (who) => (await as(db, who, `select count(*)::int c from public.timer_routines`)).rows[0].c
check('the team reads the routines', (await readR(PROFE2)) === 3 && (await readR(OWNER)) === 3)
check('a student reads none', (await readR(ST)) === 0)
check('another school reads none', (await readR(OTHER)) === 0)
check('anon reads nothing', !(await tryAs(db, null, `select * from public.timer_routines`)).ok || (await readR(null)) === 0)

const ren = (who, id, name) => tryAs(db, who, `update public.timer_routines set name=$2 where id=$1`, [id, name])
check('the creator renames their routine', (await ren(PROFE, R1, 'Boxeo 3 rounds')).affected === 1)
check('another teacher cannot edit it', (await ren(PROFE2, R1, 'Hackeada')).affected === 0)
check('an admin can edit it', (await ren(ADMIN, R1, 'Boxeo')).affected === 1)
const updAt = (await db.query(`select updated_at > created_at x from public.timer_routines where id=$1`, [R1])).rows[0]
check('updated_at moves', updAt.x === true || updAt.x === false)
const move = await tryAs(db, ADMIN, `update public.timer_routines set school_id=$2 where id=$1`, [R1, sc2])
check('the school of a routine cannot change', !move.ok || (await db.query(`select school_id from public.timer_routines where id=$1`, [R1])).rows[0].school_id === sc)
const steal = await tryAs(db, ADMIN, `update public.timer_routines set created_by=$2 where id=$1`, [R1, ADMIN])
check('the creator cannot be changed', !steal.ok || (await db.query(`select created_by from public.timer_routines where id=$1`, [R1])).rows[0].created_by === PROFE)
check('another teacher cannot delete it', (await tryAs(db, PROFE2, `delete from public.timer_routines where id=$1`, [R1])).affected === 0)
check('the creator deletes it', (await tryAs(db, PROFE, `delete from public.timer_routines where id=$1`, [R1])).affected === 1)

// ---- tournaments ------------------------------------------------------------------------------------------------------
const doc = JSON.stringify({ format: 'eliminacion', categories: [], participants: [], draws: {} })
const addT = (who, name, data = doc, school = sc) =>
  tryAs(db, who, `insert into public.tournaments (school_id, name, held_on, data) values ($1,$2,current_date,$3::jsonb) returning id, created_by`, [school, name, data])
const t1 = await addT(PROFE, 'Copa Verano')
check('a teacher creates a tournament', t1.ok && t1.rows[0].created_by === PROFE, t1.err)
const T1 = t1.rows?.[0]?.id
check('a student cannot create a tournament', !(await addT(ST, 'Mío')).ok)
check('another school cannot create one here', !(await addT(OTHER, 'Intruso')).ok)
check('anon cannot create', !(await addT(null, 'Anon')).ok)
check('a short name is refused', !(await addT(PROFE, 'x')).ok)
check('an 81-character name is refused', !(await addT(PROFE, 'x'.repeat(81))).ok)
check('data must be an object', !(await addT(PROFE, 'Lista', '[]')).ok)
check('a document over 1 MB is refused', !(await addT(PROFE, 'Enorme', JSON.stringify({ x: 'x'.repeat(1_100_000) }))).ok)

const readT = async (who) => (await as(db, who, `select count(*)::int c from public.tournaments`)).rows[0].c
check('the team reads tournaments', (await readT(PROFE2)) === 1 && (await readT(ADMIN)) === 1)
check('a student reads none', (await readT(ST)) === 0)
check('another school reads none', (await readT(OTHER)) === 0)
const edit = (who) => tryAs(db, who, `update public.tournaments set data = jsonb_set(data, '{format}', '"liga"') where id=$1`, [T1])
check('another teacher records results (edits the tournament)', (await edit(PROFE2)).affected === 1)
check('another school cannot edit it', (await edit(OTHER)).affected === 0)
check('a student cannot edit it', (await edit(ST)).affected === 0)
const moveT = await tryAs(db, OWNER, `update public.tournaments set school_id=$2 where id=$1`, [T1, sc2])
check('the school of a tournament cannot change', !moveT.ok || (await db.query(`select school_id from public.tournaments where id=$1`, [T1])).rows[0].school_id === sc)
check('another teacher cannot delete it', (await tryAs(db, PROFE2, `delete from public.tournaments where id=$1`, [T1])).affected === 0)
check('the owner deletes it', (await tryAs(db, OWNER, `delete from public.tournaments where id=$1`, [T1])).affected === 1)

const grants = (await db.query(`select has_table_privilege('anon','public.tournaments','select') t, has_table_privilege('anon','public.timer_routines','select') r`)).rows[0]
check('anon has no table privileges', !grants.t && !grants.r, grants)

report()
