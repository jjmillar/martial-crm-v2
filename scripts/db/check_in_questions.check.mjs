// Migration 20261209000001 (odd/tasks/preguntas-clase.md): questions after the check-in, +10 XP once the team approves.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const OWNER = await newUser(db, 'owner'), ADMIN = await newUser(db, 'admin'), PROFE = await newUser(db, 'profe')
const OTHER = await newUser(db, 'otro'), ST = await newUser(db, 'alumna'), PAPA = await newUser(db, 'papa'), ST2 = await newUser(db, 'beto')
await db.query(`insert into public.owners (user_id) values ($1), ($2)`, [OWNER, OTHER])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
const sc2 = (await as(db, OTHER, `select (public.create_school('Dojo Dos','dojo-dos')).id`)).rows[0].id
await as(db, OWNER, `insert into public.school_members (school_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'user')`, [sc, ADMIN, PROFE])
const sid = (await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, user_id) values ($1,'Ana','Uno',$2) returning id`, [sc, ST])).rows[0].id
const kid = (await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name) values ($1,'Kiko','Uno') returning id`, [sc])).rows[0].id
const beto = (await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, user_id) values ($1,'Beto','Dos',$2) returning id`, [sc, ST2])).rows[0].id
await db.query(`insert into public.student_guardians (student_id, guardian_id, school_id) values ($1,$2,$3)`, [kid, PAPA, sc])
const cls = (await as(db, OWNER, `insert into public.classes (school_id, name) values ($1,'BJJ') returning id`, [sc])).rows[0].id
const today = (await db.query(`select (now() at time zone 'America/Santiago')::date d`)).rows[0].d
// Attendance rows inserted as the system (no window trigger without a user): n days ago, confirmed or not.
const att = async (student, daysAgo, confirmed) => {
  await db.query(`select set_config('request.jwt.claims', '{}', false)`)
  const id = (await db.query(`insert into public.attendance (school_id, class_id, student_id, date, self_marked) values ($1,$2,$3,$4::date - $5::int, true) returning id`,
    [sc, cls, student, today, daysAgo])).rows[0].id
  // the confirmation trigger leaves self check-ins pending: confirm afterwards
  if (confirmed) await db.query(`update public.attendance set confirmed_at = now() where id = $1`, [id])
  return id
}

// ---- S1 questions: owner/admins write, team reads, students and other schools don't --------------------------------------
const q = (who, prompt, position = 0) => tryAs(db, who, `insert into public.check_in_questions (school_id, prompt, position) values ($1,$2,$3) returning id`, [sc, prompt, position])
const q1 = await q(ADMIN, '¿Qué técnica aprendiste hoy?', 0)
check('an admin adds a question', q1.ok, q1.err)
const q2 = await q(OWNER, '¿Qué te costó más?', 1)
check('the owner adds a question', q2.ok, q2.err)
check('a teacher cannot add questions', !(await q(PROFE, '¿Te gustó la clase?')).ok)
check('a student cannot add questions', !(await q(ST, '¿Te gustó la clase?')).ok)
check('another school cannot add questions here', !(await q(OTHER, '¿Te gustó la clase?')).ok)
check('too short a question is refused', !(await q(ADMIN, 'ok')).ok)
check('too long a question is refused', !(await q(ADMIN, 'x'.repeat(201))).ok)
const q3 = await q(ADMIN, '¿Qué vas a practicar?', 2)
check('a third question fits', q3.ok, q3.err)
const q4 = await q(ADMIN, '¿Una cuarta?', 3)
check('no more than 3 active questions', !q4.ok && /too many questions/.test(q4.err), q4.err)
const Q1 = q1.rows[0].id, Q2 = q2.rows[0].id, Q3 = q3.rows[0].id
const off = await tryAs(db, ADMIN, `update public.check_in_questions set active = false where id = $1`, [Q3])
check('an admin turns a question off', off.ok && off.affected === 1, off)
check('a teacher reads the questions', (await as(db, PROFE, `select count(*)::int c from public.check_in_questions where school_id=$1`, [sc])).rows[0].c === 3)
check('a student does not read the table', (await as(db, ST, `select count(*)::int c from public.check_in_questions`)).rows[0].c === 0)
check('another school does not read them', (await as(db, OTHER, `select count(*)::int c from public.check_in_questions`)).rows[0].c === 0)
check('a teacher cannot edit a question', (await tryAs(db, PROFE, `update public.check_in_questions set prompt='Hackeada' where id=$1`, [Q1])).affected === 0)
check('the school of a question cannot change', !(await tryAs(db, OTHER, `update public.check_in_questions set school_id=$1 where id=$2`, [sc2, Q1])).ok
  || (await db.query(`select school_id from public.check_in_questions where id=$1`, [Q1])).rows[0].school_id === sc)

// ---- S2 answer: list, validation, ownership, once ---------------------------------------------------------------------
const a0 = await att(sid, 0, false), aOld = await att(sid, 8, true), aKid = await att(kid, 1, false), aBeto = await att(beto, 0, false)
const mine = (await as(db, ST, `select public.my_check_in_questions() r`)).rows[0].r
check('my_check_in_questions lists today\'s class with the active questions in order',
  mine.length === 1 && mine[0].attendance_id === a0 && mine[0].class === 'BJJ' && mine[0].questions.map((x) => x.id).join() === [Q1, Q2].join(), mine)
check('older than 7 days is not listed', !mine.some((m) => m.attendance_id === aOld))
const papa = (await as(db, PAPA, `select public.my_check_in_questions() r`)).rows[0].r
check('a guardian sees their child\'s class', papa.length === 1 && papa[0].attendance_id === aKid && papa[0].student === 'Kiko Uno', papa)
check('anon cannot list', !(await tryAs(db, null, `select public.my_check_in_questions()`)).ok)

const answer = (who, id, list) => tryAs(db, who, `select public.answer_check_in($1, $2::jsonb) id`, [id, JSON.stringify(list)])
const good = [{ question_id: Q1, answer: 'La llave de brazo desde la guardia' }, { question_id: Q2, answer: 'Mantener la postura' }]
check('missing an answer is refused', /answers incomplete/.test((await answer(ST, a0, good.slice(0, 1))).err ?? ''))
check('an empty answer is refused', /answers incomplete/.test((await answer(ST, a0, [good[0], { question_id: Q2, answer: ' ' }])).err ?? ''))
check('too long an answer is refused', /answer too long/.test((await answer(ST, a0, [good[0], { question_id: Q2, answer: 'x'.repeat(501) }])).err ?? ''))
check('someone else\'s class is refused', /not allowed/.test((await answer(ST, aBeto, good)).err ?? ''))
check('another school\'s owner cannot answer', /not allowed/.test((await answer(OTHER, a0, good)).err ?? ''))
check('older than 7 days is refused', /too late/.test((await answer(ST, aOld, good)).err ?? ''))
const sent = await answer(ST, a0, good)
check('the student answers', sent.ok, sent.err)
const row = (await db.query(`select status, answers, student_id, school_id from public.check_in_answers where attendance_id=$1`, [a0])).rows[0]
check('answers are stored pending, with the question text copied', row.status === 'pendiente' && row.student_id === sid && row.school_id === sc
  && row.answers.length === 2 && row.answers[0].q === '¿Qué técnica aprendiste hoy?' && row.answers[0].a === 'La llave de brazo desde la guardia', row)
check('answering twice is refused', /already answered/.test((await answer(ST, a0, good)).err ?? ''))
check('answered classes leave the list', (await as(db, ST, `select public.my_check_in_questions() r`)).rows[0].r.length === 0)
check('a guardian answers for their child', (await answer(PAPA, aKid, good)).ok)
check('no direct insert into answers', !(await tryAs(db, ST, `insert into public.check_in_answers (school_id, attendance_id, student_id, answers) values ($1,$2,$3,'[]')`, [sc, aBeto, beto])).ok)
check('no direct update of answers', ((await tryAs(db, ST, `update public.check_in_answers set status='aprobada'`)).affected ?? 0) === 0
  && (await db.query(`select status from public.check_in_answers where attendance_id=$1`, [a0])).rows[0].status === 'pendiente')
check('a student reads their own answers', (await as(db, ST, `select count(*)::int c from public.check_in_answers`)).rows[0].c === 1)
check('another student does not', (await as(db, ST2, `select count(*)::int c from public.check_in_answers`)).rows[0].c === 0)
check('a teacher reads the school\'s answers', (await as(db, PROFE, `select count(*)::int c from public.check_in_answers`)).rows[0].c === 2)
check('another school does not', (await as(db, OTHER, `select count(*)::int c from public.check_in_answers`)).rows[0].c === 0)

// Questions edited later don't change what was answered; no active question → nothing to answer.
await as(db, ADMIN, `update public.check_in_questions set prompt='¿Pregunta nueva?' where id=$1`, [Q1])
check('editing a question keeps the answered text', (await db.query(`select answers->0->>'q' q from public.check_in_answers where attendance_id=$1`, [a0])).rows[0].q === '¿Qué técnica aprendiste hoy?')

// ---- S3 review + S4 XP -------------------------------------------------------------------------------------------------
const xp = async (s) => (await as(db, ST, `select public.student_progress($1) p`, [s])).rows[0].p
const ansId = (await db.query(`select id from public.check_in_answers where attendance_id=$1`, [a0])).rows[0].id
const review = (who, ids, ok) => tryAs(db, who, `select public.review_check_in_answers($1::uuid[], $2) n`, [ids, ok])
check('a student cannot approve their answers', !(await review(ST, [ansId], true)).ok)
check('another school cannot approve', !(await review(OTHER, [ansId], true)).ok)
check('anon cannot approve', !(await review(null, [ansId], true)).ok)
const before = await xp(sid)
check('before: 1 confirmed class (old) = 10 XP', before.xp === 10 && before.attended === 1, before)
const ok = await review(PROFE, [ansId], true)
check('a teacher approves the answers', ok.ok && ok.rows[0].n === 1, ok.err)
const rv = (await db.query(`select status, reviewed_by, reviewed_at is not null r from public.check_in_answers where id=$1`, [ansId])).rows[0]
check('approval is stamped with who and when', rv.status === 'aprobada' && rv.reviewed_by === PROFE && rv.r, rv)
check('approved answers on a class still to approve give no XP yet', (await xp(sid)).xp === 10)
await as(db, PROFE, `select public.review_attendance(array[$1]::uuid[], true)`, [a0])
const after = await xp(sid)
check('class + answers approved = +20 XP (2 classes → 30 XP), "attended" counts classes only', after.xp === 30 && after.attended === 2, after)
check('reviewing again does nothing', (await review(PROFE, [ansId], false)).rows[0].n === 0)

const kidAns = (await db.query(`select id from public.check_in_answers where attendance_id=$1`, [aKid])).rows[0].id
await as(db, PROFE, `select public.review_attendance(array[$1]::uuid[], true)`, [aKid])
const no = await review(ADMIN, [kidAns], false)
check('an admin rejects answers', no.ok && no.rows[0].n === 1)
check('rejected answers give no XP', (await as(db, PAPA, `select (public.student_progress($1)->>'xp')::int x`, [kid])).rows[0].x === 10)
check('rejection is in the audit log', (await db.query(`select count(*)::int c from public.audit_log where action='check_in_answers_rejected'`)).rows[0].c === 1)

// A rejected attendance takes its answers with it.
const a2 = await att(beto, 2, false)
await answer(ST2, a2, good.map((g) => ({ ...g, question_id: g.question_id })))
await as(db, PROFE, `select public.review_attendance(array[$1]::uuid[], false)`, [a2])
check('rejecting the attendance deletes its answers', (await db.query(`select count(*)::int c from public.check_in_answers where attendance_id=$1`, [a2])).rows[0].c === 0)

// Public profile and milestones count the answers' XP.
await db.query(`update public.schools set landing_enabled = true where id = $1`, [sc])
await as(db, ST, `select public.save_my_public_profile($1,'ana-uno',true,null,null,true,true,true)`, [sid])
const pub = (await as(db, null, `select public.student_public_profile('dojo-uno','ana-uno') p`)).rows[0].p
check('public profile: 30 XP, 2 classes', pub?.stats?.xp === 30 && pub.stats.attended === 2, pub?.stats)
// 44 more approved classes = 460 XP with the answers → "Nivel 5" (it needs 46 classes without answers).
await db.query(`insert into public.attendance (school_id, class_id, student_id, date, confirmed_at)
  select $1, $2, $3, $4::date - 20 - g, now() from generate_series(1, 43) g`, [sc, cls, sid, today])
const ms = (await db.query(`select public.student_milestones($1) m`, [sid])).rows[0].m
check('"Nivel 5" counts answered XP (45 classes + 1 answer = 460 XP)', ms.some((m) => m.key === 'nivel-5'), ms.map((m) => m.key))
check('"clases" milestones still count classes only', !ms.some((m) => m.key === 'clases-50') && ms.some((m) => m.key === 'clases-25'))

// Turning every question off: nothing to answer.
await as(db, ADMIN, `update public.check_in_questions set active=false where school_id=$1`, [sc])
await att(beto, 1, false)
check('no active question → nothing listed', (await as(db, ST2, `select public.my_check_in_questions() r`)).rows[0].r.length === 0)
check('anon cannot call answer_check_in', !(await tryAs(db, null, `select public.answer_check_in(gen_random_uuid(), '[]'::jsonb)`)).ok)
check('student_xp is not callable from the API', !(await tryAs(db, ST, `select public.student_xp($1)`, [sid])).ok)

report()
