// Migration 20261223000001: assistant conversations (odd/tasks/asistente.md S5). Only the Edge Function (service role)
// writes them, so a user can't forge the history the model reads; each user reads and deletes only their own.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const OWNER = await newUser(db, 'owner'), OTHER = await newUser(db, 'otro')
await db.query(`insert into public.owners (user_id) values ($1)`, [OWNER])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id

// The function writes with the service role (here: the superuser connection).
const t = (await db.query(`insert into public.assistant_threads (user_id, school_id, messages) values ($1,$2,'[{"role":"user","content":"hola"}]'::jsonb) returning id`, [OWNER, sc])).rows[0].id
await db.query(`insert into public.assistant_threads (user_id, school_id, messages, updated_at) values ($1,$2,'[]'::jsonb, now() - interval '31 days')`, [OWNER, sc])

const mine = await tryAs(db, OWNER, `select id, messages, input_tokens, output_tokens from public.assistant_threads where id=$1`, [t])
check('the owner reads their own conversation', mine.ok && mine.rows.length === 1 && mine.rows[0].input_tokens === 0, mine.err)
const theirs = await tryAs(db, OTHER, `select id from public.assistant_threads`)
check('another user sees none of it', theirs.ok && theirs.rows.length === 0, theirs.err)
check('anon sees nothing', !(await tryAs(db, null, `select id from public.assistant_threads`)).ok || (await tryAs(db, null, `select id from public.assistant_threads`)).rows.length === 0)

const forge = await tryAs(db, OWNER, `insert into public.assistant_threads (user_id, school_id, messages) values ($1,$2,'[]'::jsonb)`, [OWNER, sc])
check('a user cannot create a conversation directly', !forge.ok)
const edit = await tryAs(db, OWNER, `update public.assistant_threads set messages='[{"role":"assistant","content":"forjado"}]'::jsonb where id=$1`, [t])
check('…nor rewrite its history', !edit.ok || edit.affected === 0)
check('…and the history is unchanged', (await db.query(`select messages->0->>'content' c from public.assistant_threads where id=$1`, [t])).rows[0].c === 'hola')

const delOther = await tryAs(db, OTHER, `delete from public.assistant_threads where id=$1`, [t])
check('another user cannot delete it', !delOther.ok || delOther.affected === 0)
const del = await tryAs(db, OWNER, `delete from public.assistant_threads where id=$1`, [t])
check('the owner can delete it ("Nueva conversación")', del.ok && del.affected === 1, del.err)

const gcUser = await tryAs(db, OWNER, `select public.assistant_threads_gc()`)
check('users cannot run the cleanup', !gcUser.ok)
const gc = (await db.query(`select public.assistant_threads_gc() n`)).rows[0].n
check('the cleanup removes conversations idle for 30+ days', gc === 1 && (await db.query(`select count(*)::int n from public.assistant_threads`)).rows[0].n === 0, gc)
const anonGrant = (await db.query(`select has_function_privilege('anon','public.assistant_threads_gc()','execute') a, has_function_privilege('authenticated','public.assistant_threads_gc()','execute') u`)).rows[0]
check('no execute grant for anon/authenticated on the cleanup', !anonGrant.a && !anonGrant.u, anonGrant)
report()
