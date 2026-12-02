// Informed consents (odd/tasks/consentimientos.md): each school edits its own documents and chooses who signs each
// (trial class, student account, minors). Students sign them (a parent or legal representative for a minor) on
// the trial booking (anon), at sign-up (service role), when a guardian asks for a child, and from the portal.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const asService = async (sql, params = []) => { await db.query(`select set_config('request.jwt.claims', '{}', false)`); return db.query(sql, params) }
const OWNER = await newUser(db, 'dueno'), ADM = await newUser(db, 'adm'), PROF = await newUser(db, 'profe'), OTHER = await newUser(db, 'otro')
const MOM = await newUser(db, 'mama'), ADULT = await newUser(db, 'adulto'), TEEN = await newUser(db, 'teen')
await asService(`select public.register_owner($1), public.register_owner($2)`, [OWNER, OTHER])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
const sc2 = (await as(db, OTHER, `select (public.create_school('Dojo Dos','dojo-dos')).id`)).rows[0].id
await db.query(`insert into public.school_members (school_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'user')`, [sc, ADM, PROF])

// --- Documents: defaults, editing, who signs what ----------------------------------------------------------------
const docs = async (school = sc) => (await db.query(`select id, title, audiences::text[] audiences, required, version, active from public.consent_documents where school_id=$1 order by position`, [school])).rows
let D = await docs()
check('a new school gets the default documents', D.length === 4 && D[0].title.startsWith('Consentimiento informado') && D.some((d) => d.audiences.includes('menor')) && D.some((d) => !d.required), D.map((d) => [d.title, d.audiences, d.required]))
check('the defaults mention liability release and assumption of risk', /libero y eximo/.test((await db.query(`select body from public.consent_documents where id=$1`, [D[0].id])).rows[0].body))
const add = await tryAs(db, ADM, `insert into public.consent_documents (school_id, title, body, audiences) values ($1,'Reglamento interno','Respeto el reglamento interno de la escuela en todo momento.', array['prueba']::public.consent_audience[]) returning id`, [sc])
check('an admin adds a document', add.ok, add.err)
check('a teacher cannot add documents', !(await tryAs(db, PROF, `insert into public.consent_documents (school_id, title, body, audiences) values ($1,'X doc','Texto suficientemente largo para pasar.', array['prueba']::public.consent_audience[])`, [sc])).ok)
check('another school cannot edit them', (await tryAs(db, OTHER, `update public.consent_documents set title='Hackeado' where school_id=$1`, [sc])).affected !== 1 && (await db.query(`select count(*)::int c from public.consent_documents where title='Hackeado'`)).rows[0].c === 0)
check('a teacher reads the texts', (await as(db, PROF, `select count(*)::int c from public.consent_documents where school_id=$1`, [sc])).rows[0].c === 5)
await as(db, OWNER, `update public.schools set landing_enabled=false where id=$1`, [sc])
check('anon does not read the texts of an unpublished landing', (await as(db, null, `select count(*)::int c from public.school_consent_documents('dojo-uno')`)).rows[0].c === 0)
const reglamento = add.rows[0].id
check('the version only goes up by one', !(await tryAs(db, ADM, `update public.consent_documents set version=5 where id=$1`, [reglamento])).ok)
check('deleting is allowed for admins', (await tryAs(db, ADM, `delete from public.consent_documents where id=$1`, [reglamento])).affected === 1)
D = await docs()

const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const forAud = (aud) => D.filter((d) => d.active && d.audiences.some((a) => aud.includes(a)))
const pick = (aud, extra = {}) => forAud(aud).map((d) => ({ id: d.id, version: d.version, accepted: d.required ? true : false, ...(extra[d.title] ?? {}) }))
const adultC = (aud, extra = {}) => ({ signer_name: 'Pedro Pérez Soto', signer_rut: '11111111-1', signer_relation: 'titular',
  emergency_name: 'Ana Soto', emergency_phone: '+56 9 1234 5678', health_notes: null, signature: SIG, documents: pick(aud), ...extra })
const guardianC = (aud, extra = {}) => adultC(aud, { signer_name: 'María Soto Rojas', signer_rut: '12345678-5', signer_relation: 'madre', ...extra })

// --- Trial class (anon) -----------------------------------------------------------------------------------------
const t = (await db.query(`select ((now() at time zone 'America/Santiago')::date + 1) d, extract(isodow from (now() at time zone 'America/Santiago')::date + 1)::int w`)).rows[0]
const day = t.d.toISOString().slice(0, 10)
const cls = (await as(db, OWNER, `insert into public.classes (school_id, name) values ($1,'BJJ') returning id`, [sc])).rows[0].id
const blk = (await as(db, OWNER, `insert into public.class_schedules (school_id, class_id, weekday, start_time, end_time) values ($1,$2,$3,'19:00','20:00') returning id`, [sc, cls, t.w])).rows[0].id
await as(db, OWNER, `update public.schools set landing_enabled=true, trial_enabled=true, trial_min_hours=0 where id=$1`, [sc])
check('the landing lists the active documents', (await as(db, null, `select count(*)::int c from public.school_consent_documents('dojo-uno')`)).rows[0].c === 4)
const book = (name, phone, consent) => tryAs(db, null, `select public.book_trial('dojo-uno',$1,$2::date,$3,$4,null,null,$5::jsonb) id`, [blk, day, name, phone, consent === undefined ? null : JSON.stringify(consent)])
const kid = new Date(); kid.setFullYear(kid.getFullYear() - 10)
const kidBirth = kid.toISOString().slice(0, 10)

check('a trial cannot be booked without signing', !(await book('Pedro Pérez', '+56911111111')).ok)
const noReq = adultC(['prueba'], { participant_birth: '1990-05-01' }); noReq.documents = noReq.documents.map((d) => ({ ...d, accepted: false }))
check('a required document must be accepted', !(await book('Pedro Pérez', '+56911111111', noReq)).ok)
const old = adultC(['prueba'], { participant_birth: '1990-05-01' }); old.documents[0].version = 99
check('an outdated document version is refused', !(await book('Pedro Pérez', '+56911111111', old)).ok)
const missing = adultC(['prueba'], { participant_birth: '1990-05-01' }); missing.documents = missing.documents.slice(1)
check('a missing required document is refused', !(await book('Pedro Pérez', '+56911111111', missing)).ok)
const foreign = adultC(['prueba'], { participant_birth: '1990-05-01' }); foreign.documents.push({ id: (await docs(sc2))[0].id, version: 1, accepted: true })
check('a document of another school is refused', !(await book('Pedro Pérez', '+56911111111', foreign)).ok)
check('a signature that is not a PNG image is refused', !(await book('Pedro Pérez', '+56911111111', adultC(['prueba'], { participant_birth: '1990-05-01', signature: 'javascript:alert(1)' }))).ok)
check('an invalid signer RUT is refused', !(await book('Pedro Pérez', '+56911111111', adultC(['prueba'], { participant_birth: '1990-05-01', signer_rut: '11111111-2' }))).ok)
const minorSelf = await book('Tomás Soto', '+56922222222', adultC(['prueba', 'menor'], { participant_birth: kidBirth }))
check('a minor cannot sign for themselves', !minorSelf.ok && /guardian/.test(minorSelf.err), minorSelf.err)
check('a minor also needs the guardian document', !(await book('Tomás Soto', '+56922222222', guardianC(['prueba'], { participant_birth: kidBirth }))).ok)
check('an adult signs as themselves', !(await book('Pedro Pérez', '+56911111111', guardianC(['prueba'], { participant_birth: '1990-05-01' }))).ok)
const okAdult = await book('Pedro Pérez', '+56911111111', adultC(['prueba'], { participant_birth: '1990-05-01', health_notes: 'Asma leve' }))
check('an adult books the trial signing the trial documents', okAdult.ok, okAdult.err)
const okKid = await book('Tomás Soto', '+56922222222', guardianC(['prueba', 'menor'], { participant_birth: kidBirth }))
check('a guardian signs the trial documents for a child', okKid.ok, okKid.err)
const sig = (await db.query(`select * from public.consent_signatures where trial_booking_id=$1`, [okKid.rows?.[0]?.id])).rows[0]
const items = (await db.query(`select title, body, version, accepted from public.consent_items where signature_id=$1`, [sig?.id])).rows
check('the signature stores who, for whom and the evidence', sig && sig.kind === 'prueba' && sig.minor && sig.participant_name === 'Tomás Soto' && sig.signer_relation === 'madre' && sig.signature === SIG, sig)
check('each accepted document is kept as the exact text signed', items.length === 3 && items.every((i) => i.accepted && i.body.length > 50) && items.some((i) => i.title.startsWith('Autorización del apoderado')), items.map((i) => i.title))

// A school with nothing to sign for trial classes: booking works without a signature
await as(db, OWNER, `update public.consent_documents set active=false where school_id=$1 and audiences && array['prueba']::public.consent_audience[]`, [sc])
const luisa = await book('Luisa Vera', '+56933333333', { participant_birth: '1990-05-01' })
check('no trial documents: an adult books without signing', luisa.ok && (await db.query(`select count(*)::int c from public.consent_signatures where trial_booking_id=$1`, [luisa.rows[0].id])).rows[0].c === 0, luisa.err)
check('…but the birth date is still needed (a minor would sign the guardian document)', !(await book('Luisa Vera', '+56944444444')).ok)
await as(db, OWNER, `update public.consent_documents set active=true where school_id=$1`, [sc])

// --- Who reads the signatures --------------------------------------------------------------------------------
const seen = async (who) => (await as(db, who, `select count(*)::int c from public.consent_signatures`)).rows[0].c
check('the owner and the admins read the school signatures', (await seen(OWNER)) === 2 && (await seen(ADM)) === 2)
check('a teacher does not read them (health data)', (await seen(PROF)) === 0 && (await as(db, PROF, `select count(*)::int c from public.consent_items`)).rows[0].c === 0)
check('another school does not read them', (await seen(OTHER)) === 0)
check('nobody inserts signatures directly', !(await tryAs(db, OWNER, `insert into public.consent_signatures (school_id, kind, participant_name, participant_birth, minor, signer_name, signer_rut, signer_relation, emergency_name, emergency_phone, signature) values ($1,'alumno','X','1990-01-01',false,'XYZ','11111111-1','titular','XX','+56911111111',$2)`, [sc, SIG])).ok)
check('nobody edits a signature', (await tryAs(db, OWNER, `update public.consent_signatures set signer_name='Otro' where school_id=$1`, [sc])).affected !== 2
  && (await db.query(`select count(*)::int c from public.consent_signatures where signer_name='Otro'`)).rows[0].c === 0)
check('nobody deletes a signature', (await tryAs(db, OWNER, `delete from public.consent_signatures where school_id=$1`, [sc])).affected !== 2
  && (await db.query(`select count(*)::int c from public.consent_signatures where school_id=$1`, [sc])).rows[0].c === 2)

// --- Student sign-up (service role, before approval) ------------------------------------------------------------
const reqId = (await asService(`select public.register_account_request($1,$2,'alumno','Luis','Rojas','22222222-2','luis@test.cl',null,null,'Díaz','1995-02-03','Calle 1') id`, [sc, ADULT])).rows[0].id
check('only the service role records the sign-up consent', !(await tryAs(db, ADULT, `select public.record_signup_consent($1,$2::jsonb)`, [reqId, JSON.stringify(adultC(['alumno']))])).ok)
const su = await asService(`select public.record_signup_consent($1,$2::jsonb) id`, [reqId, JSON.stringify(adultC(['alumno'], { signer_name: 'Luis Rojas Díaz', signer_rut: '22222222-2' }))]).then((r) => r.rows[0].id, (e) => e.message)
const suRow = (await db.query(`select * from public.consent_signatures where id=$1`, [su])).rows[0]
check('the sign-up signature waits for approval', suRow?.kind === 'alumno' && suRow.student_id === null && suRow.signer_user_id === ADULT && suRow.minor === false, suRow ?? su)
check('the image document was optional and left unaccepted', (await db.query(`select accepted from public.consent_items where signature_id=$1 and not required`, [su])).rows[0]?.accepted === false)
const sid = (await as(db, OWNER, `select public.decide_account_request($1, true) sid`, [reqId])).rows[0].sid
check('approving the account links the signature to the new student', (await db.query(`select student_id from public.consent_signatures where id=$1`, [su])).rows[0].student_id === sid)
check('the student reads their own signature', (await as(db, ADULT, `select count(*)::int c from public.consent_signatures`)).rows[0].c === 1)
const teen = new Date(); teen.setFullYear(teen.getFullYear() - 16)
const teenReq = (await asService(`select public.register_account_request($1,$2,'alumno','Sofía','Lara','33333333-3','sofia@test.cl',null,null,'Paz',$3::date,'Calle 2') id`, [sc, TEEN, teen.toISOString().slice(0, 10)])).rows[0].id
check('a 16-year-old cannot sign their own sign-up', await asService(`select public.record_signup_consent($1,$2::jsonb)`, [teenReq, JSON.stringify(adultC(['alumno', 'menor']))]).then(() => false, () => true))
check('their parent signs it', await asService(`select public.record_signup_consent($1,$2::jsonb)`, [teenReq, JSON.stringify(guardianC(['alumno', 'menor'], { signer_relation: 'padre' }))]).then(() => true, (e) => e.message))

// --- Child request (guardian) -----------------------------------------------------------------------------------
await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, rut, user_id, birth_date) values ($1,'María','Soto','12345678-5',$2,'1985-01-01')`, [sc, MOM])
const childReq = (consent) => tryAs(db, MOM, `select public.request_child($1,'Tomás',null,'Soto','Pérez','44444444-4','tomas@mail.cl',$2::date,'Calle 1 123',$3::jsonb) id`, [sc, kidBirth, consent === undefined ? null : JSON.stringify(consent)])
check('asking for a minor child needs the guardian signature', !(await childReq()).ok)
const cr = await childReq(guardianC(['alumno', 'menor']))
check('the guardian signs when asking for the child', cr.ok, cr.err)
const childSid = (await as(db, ADM, `select public.decide_child_request($1, true) sid`, [cr.rows[0].id])).rows[0].sid
check('approving the child links the signature', (await db.query(`select count(*)::int c from public.consent_signatures where student_id=$1`, [childSid])).rows[0].c === 1)

// --- Portal: pending, signing, and "sign again" ------------------------------------------------------------------
const momStatus = async () => (await as(db, MOM, `select * from public.my_consent_status()`)).rows
let ms = await momStatus()
check('the guardian has documents pending for herself, none for the child', ms.find((r) => r.own)?.missing === 2 && ms.find((r) => r.student_id === childSid)?.missing === 0, ms)
const momId = ms.find((r) => r.own).student_id
check('a stranger cannot sign for another student', !(await tryAs(db, ADULT, `select public.sign_student_consent($1,$2::jsonb)`, [momId, JSON.stringify(adultC(['alumno']))])).ok)
const late = await tryAs(db, MOM, `select public.sign_student_consent($1,$2::jsonb)`, [momId, JSON.stringify(adultC(['alumno'], { signer_name: 'María Soto', signer_rut: '12345678-5' }))])
check('she signs from the portal', late.ok, late.err)
check('then nothing is pending', (await momStatus()).find((r) => r.own).missing === 0)
await as(db, OWNER, `update public.consent_documents set version = version + 1 where id=$1`, [D[0].id])
D = await docs()
ms = await momStatus()
check('when the school asks to sign a document again, everyone has it pending', ms.find((r) => r.own).missing === 1 && ms.find((r) => r.student_id === childSid).missing === 1, ms)
await as(db, OWNER, `update public.consent_documents set title = 'Consentimiento y exoneración' where id=$1`, [D[0].id])
check('a fix that does not ask to sign again keeps the version', (await docs())[0].version === D[0].version)
const kidAgain = await tryAs(db, MOM, `select public.sign_student_consent($1,$2::jsonb)`, [childSid, JSON.stringify(guardianC(['alumno', 'menor']))])
check('the guardian signs again for the child', kidAgain.ok, kidAgain.err)
check('signed items keep the text at signing time even if the document is deleted later', (await as(db, OWNER, `delete from public.consent_documents where id=$1`, [D[3].id])).affectedRows === 1
  && (await db.query(`select count(*)::int c from public.consent_items where document_id is null and title like 'Autorización de uso%'`)).rows[0].c >= 1)

// --- Grants -----------------------------------------------------------------------------------------------------
check('anon cannot call the portal functions', !(await tryAs(db, null, `select * from public.my_consent_status()`)).ok && !(await tryAs(db, null, `select public.sign_student_consent($1,$2::jsonb)`, [momId, '{}'])).ok)
check('nobody calls the internal recorder', !(await tryAs(db, OWNER, `select public.record_consent($1,'alumno','X',null,'1990-01-01'::date,'{}'::jsonb,null,null,null,null,null)`, [sc])).ok)
check('nobody calls the seeding directly', !(await tryAs(db, OWNER, `select public.seed_consent_documents($1)`, [sc])).ok)
report()
