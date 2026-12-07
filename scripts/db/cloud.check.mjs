// Migration 20261207000001: the school's cloud (Ajustes → Nube). Only the school's admins and owner see or change it;
// files are registered from the real storage object (size, type), 5 MB max, a quota per school; names and folders are
// the only things that change; deletions are audited. PGlite has no storage schema: a minimal storage.objects stub.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
await db.exec(`create schema storage; create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null, metadata jsonb, unique (bucket_id, name));`)
const one = async (sql, p) => (await db.query(sql, p)).rows[0]
const OWNER = await newUser(db, 'owner'), ADM = await newUser(db, 'adm'), USR = await newUser(db, 'usr'), OWNER2 = await newUser(db, 'owner2')
const ALU = await newUser(db, 'alumna'), OTHER = await newUser(db, 'otra')
await db.query(`insert into public.owners (user_id) values ($1), ($2)`, [OWNER, OWNER2])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
const sc2 = (await as(db, OWNER2, `select (public.create_school('Dojo Dos','dojo-dos')).id`)).rows[0].id
await db.query(`insert into public.school_members (school_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'user')`, [sc, ADM, USR])
await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, user_id) values ($1,'Ana','Uno',$2)`, [sc, ALU])

let n = 0
const put = async (school, size, mime = 'application/pdf', ext = 'pdf') => {
  const path = `${school}/00000000-0000-4000-9000-${String(++n).padStart(12, '0')}.${ext}`
  await db.query(`insert into storage.objects (bucket_id, name, metadata) values ('nube', $1, $2)`, [path, { size, mimetype: mime }])
  return path
}
const reg = (who, school, path, name, folder = null) => tryAs(db, who, `select public.cloud_register_file($1, $2, $3, $4) id`, [school, path, name, folder])
const acc = async (who, path, mode) => (await tryAs(db, who, `select public.cloud_object_access($1, $2) ok`, [path, mode])).rows?.[0]?.ok === true
const MB = 1024 * 1024

// ---- Register ----------------------------------------------------------------------------------------------------
const p1 = await put(sc, 120000)
const r1 = await reg(ADM, sc, p1, '  Reglamento interno.pdf ')
check('an admin registers an uploaded file', r1.ok, r1.err)
const f1 = r1.rows?.[0]?.id
const row1 = await one(`select name, size_bytes, mime, uploaded_by from public.cloud_files where id = $1`, [f1])
check('size and type come from the stored object; the name is trimmed', row1?.size_bytes === 120000 && row1.mime === 'application/pdf' && row1.name === 'Reglamento interno.pdf' && row1.uploaded_by === ADM, row1)
check('the owner registers too', (await reg(OWNER, sc, await put(sc, 1000, 'image/png', 'png'), 'logo.png')).ok)
check('a teacher/staff user cannot', !(await reg(USR, sc, await put(sc, 1000), 'x.pdf')).ok)
check('a student cannot', !(await reg(ALU, sc, await put(sc, 1000), 'x.pdf')).ok)
check('anon cannot', !(await reg(null, sc, await put(sc, 1000), 'x.pdf')).ok)
check('another school cannot register into this one', !(await reg(OWNER2, sc, await put(sc, 1000), 'x.pdf')).ok)
check('a path of another school is refused', !(await reg(ADM, sc, await put(sc2, 1000), 'x.pdf')).ok)
check('a missing object is refused', !(await reg(ADM, sc, `${sc}/00000000-0000-4000-9000-999999999999.pdf`, 'x.pdf')).ok)
check('the same object cannot be registered twice', !(await reg(ADM, sc, p1, 'otra vez.pdf')).ok)
check('more than 5 MB is refused', !(await reg(ADM, sc, await put(sc, 5 * MB + 1), 'grande.pdf')).ok)
check('exactly 5 MB is fine', (await reg(ADM, sc, await put(sc, 5 * MB), 'justo.pdf')).ok)
check('a type outside the allowlist is refused (html)', !(await reg(ADM, sc, await put(sc, 100, 'text/html', 'html'), 'x.html')).ok)
check('svg is refused', !(await reg(ADM, sc, await put(sc, 100, 'image/svg+xml', 'svg'), 'x.svg')).ok)
check('office documents are fine', (await reg(ADM, sc, await put(sc, 100, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'), 'Contrato.docx')).ok)
check('odd paths are refused', !(await reg(ADM, sc, `${sc}/../x.pdf`, 'x.pdf')).ok)
check('empty names are refused', !(await reg(ADM, sc, await put(sc, 100), '   ')).ok)
check('names with slashes are refused', !(await reg(ADM, sc, await put(sc, 100), 'a/b.pdf')).ok)
check('names over 120 characters are refused', !(await reg(ADM, sc, await put(sc, 100), 'a'.repeat(121))).ok)

// ---- Quota -------------------------------------------------------------------------------------------------------
await db.query(`insert into public.cloud_quotas (school_id, quota_bytes) values ($1, $2)`, [sc2, 6 * MB])
check('school 2 registers within its quota', (await reg(OWNER2, sc2, await put(sc2, 4 * MB), 'a.pdf')).ok)
const over = await reg(OWNER2, sc2, await put(sc2, 3 * MB), 'b.pdf')
check('over the quota is refused', !over.ok && /quota/.test(over.err), over.err)
const usage = (await as(db, OWNER2, `select public.cloud_usage($1) u`, [sc2])).rows[0].u
check('usage counts what is really stored (also the refused upload, until removed)', usage.used === 7 * MB + 1000 /* + the refused cross-school upload above */ && usage.quota === 6 * MB && usage.files === 1, usage)
check('the default quota is 200 MB', (await as(db, ADM, `select public.cloud_usage($1) u`, [sc])).rows[0].u.quota === 200 * MB)
check('usage is not for staff, students or anon', !(await tryAs(db, USR, `select public.cloud_usage($1)`, [sc])).ok && !(await tryAs(db, ALU, `select public.cloud_usage($1)`, [sc])).ok && !(await tryAs(db, null, `select public.cloud_usage($1)`, [sc])).ok)
check('admins cannot raise their quota', !(await tryAs(db, OWNER, `insert into public.cloud_quotas (school_id, quota_bytes) values ($1, 999999999999)`, [sc])).ok)
check('nor read the quotas table', ((await tryAs(db, OWNER, `select * from public.cloud_quotas`)).rows?.length ?? 0) === 0)

// ---- Storage access (policies) -----------------------------------------------------------------------------------
const fresh = `${sc}/00000000-0000-4000-9000-000000000999.pdf`
check('admins upload to their school folder', await acc(ADM, fresh, 'upload'))
check('staff, students, anon and other schools cannot upload', !(await acc(USR, fresh, 'upload')) && !(await acc(ALU, fresh, 'upload')) && !(await acc(null, fresh, 'upload')) && !(await acc(OWNER2, fresh, 'upload')))
check('upload paths need a random name with an allowed extension', !(await acc(ADM, `${sc}/hola.pdf`, 'upload')) && !(await acc(ADM, `${sc}/00000000-0000-4000-9000-000000000999.exe`, 'upload')) && !(await acc(ADM, `${sc}/x/00000000-0000-4000-9000-000000000999.pdf`, 'upload')))
check('admins read their files; others do not', (await acc(ADM, p1, 'read')) && (await acc(OWNER, p1, 'read')) && !(await acc(USR, p1, 'read')) && !(await acc(OWNER2, p1, 'read')) && !(await acc(null, p1, 'read')))
check('a registered file cannot be removed from storage directly', !(await acc(ADM, p1, 'delete')))
check('no upload once the school is over its quota', !(await acc(OWNER2, `${sc2}/00000000-0000-4000-9000-000000000998.pdf`, 'upload')))
check('unknown modes are refused', !(await acc(ADM, p1, 'update')))

// ---- Folders, rename, move ---------------------------------------------------------------------------------------
const fo = await tryAs(db, ADM, `select public.cloud_save_folder($1, null, 'Contratos') id`, [sc])
check('an admin creates a folder', fo.ok, fo.err)
const folder = fo.rows?.[0]?.id
check('folder names are unique per school (any case)', !(await tryAs(db, ADM, `select public.cloud_save_folder($1, null, 'contratos ')`, [sc])).ok)
check('the signed consents folder name is reserved', !(await tryAs(db, ADM, `select public.cloud_save_folder($1, null, 'Consentimientos firmados')`, [sc])).ok)
check('staff cannot create folders', !(await tryAs(db, USR, `select public.cloud_save_folder($1, null, 'X')`, [sc])).ok)
check('a folder is renamed', (await tryAs(db, ADM, `select public.cloud_save_folder($1, $2, 'Contratos 2026')`, [sc, folder])).ok && (await one(`select name from public.cloud_folders where id=$1`, [folder])).name === 'Contratos 2026')
check('another school cannot rename it', !(await tryAs(db, OWNER2, `select public.cloud_save_folder($1, $2, 'Mío')`, [sc2, folder])).ok && (await one(`select name from public.cloud_folders where id=$1`, [folder])).name === 'Contratos 2026')
const upd = await tryAs(db, ADM, `select public.cloud_update_file($1, 'Reglamento 2026.pdf', $2)`, [f1, folder])
check('a file is renamed and moved to a folder', upd.ok && (await one(`select name, folder_id from public.cloud_files where id=$1`, [f1])).folder_id === folder, upd.err)
const f2folder = (await as(db, OWNER2, `select public.cloud_save_folder($1, null, 'Suya') id`, [sc2])).rows[0].id
check('a file cannot go to a folder of another school', !(await tryAs(db, ADM, `select public.cloud_update_file($1, 'x.pdf', $2)`, [f1, f2folder])).ok)
check('staff cannot rename files', !(await tryAs(db, USR, `select public.cloud_update_file($1, 'x.pdf', null)`, [f1])).ok)
check('nobody updates the table directly', ((await tryAs(db, ADM, `update public.cloud_files set size_bytes = 1 where id = $1`, [f1])).affected ?? 0) === 0 && (await one(`select size_bytes from public.cloud_files where id=$1`, [f1])).size_bytes === 120000)
check('nobody inserts directly', !(await tryAs(db, ADM, `insert into public.cloud_files (school_id, path, name, mime, size_bytes) values ($1, 'x', 'x', 'application/pdf', 1)`, [sc])).ok)

// ---- Reading -------------------------------------------------------------------------------------------------------
const seen = async (who) => (await tryAs(db, who, `select count(*)::int c from public.cloud_files`)).rows?.[0]?.c ?? 0
check('admins and the owner see the school files', (await seen(ADM)) >= 3 && (await seen(OWNER)) === (await seen(ADM)))
check('staff, students, anon and strangers see none', (await seen(USR)) === 0 && (await seen(ALU)) === 0 && (await seen(null)) === 0 && (await seen(OTHER)) === 0)
check('the other school only sees its own', (await seen(OWNER2)) === 1)
check('folders follow the same rule', (await as(db, USR, `select count(*)::int c from public.cloud_folders`)).rows[0].c === 0 && (await as(db, ADM, `select count(*)::int c from public.cloud_folders`)).rows[0].c === 1)

// ---- Delete --------------------------------------------------------------------------------------------------------
check('deleting a folder keeps its files (they go to "Sin carpeta")', (await tryAs(db, ADM, `select public.cloud_delete_folder($1)`, [folder])).ok && (await one(`select folder_id from public.cloud_files where id=$1`, [f1])).folder_id === null)
check('staff cannot delete files', !(await tryAs(db, USR, `select public.cloud_delete_file($1)`, [f1])).ok)
check('another school cannot delete them', !(await tryAs(db, OWNER2, `select public.cloud_delete_file($1)`, [f1])).ok)
const del = await tryAs(db, ADM, `select public.cloud_delete_file($1) path`, [f1])
check('an admin deletes a file and gets the storage path back', del.ok && del.rows[0].path === p1, del.err)
check('then the storage object may be removed', await acc(ADM, p1, 'delete'))
check('the deletion is audited with the name', (await one(`select count(*)::int c from public.audit_log where action='cloud_file_deleted' and details->>'name'='Reglamento 2026.pdf' and actor=$1`, [ADM])).c === 1)
check('folder deletions are audited too', (await one(`select count(*)::int c from public.audit_log where action='cloud_folder_deleted'`)).c === 1)

// ---- Privileges ------------------------------------------------------------------------------------------------------
for (const f of ['cloud_register_file(uuid,text,text,uuid)', 'cloud_update_file(uuid,text,uuid)', 'cloud_delete_file(uuid)', 'cloud_save_folder(uuid,uuid,text)', 'cloud_delete_folder(uuid)', 'cloud_usage(uuid)', 'cloud_object_access(text,text)']) {
  check(`anon cannot execute ${f.split('(')[0]}`, !(await one(`select has_function_privilege('anon', 'public.${f}', 'execute') x`)).x)
}
check('internal helpers are not callable from the API', !(await one(`select has_function_privilege('authenticated', 'public.cloud_used_bytes(uuid)', 'execute') x`)).x && !(await one(`select has_function_privilege('authenticated', 'public.cloud_quota_bytes(uuid)', 'execute') x`)).x)
report()
