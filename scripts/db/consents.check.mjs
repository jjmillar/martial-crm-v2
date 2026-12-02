// Informed consents (odd/tasks/consentimientos.md): signed for the trial class (anon, landing), at student sign-up
// (service role), when a guardian asks for a child, and later from the portal. Minors (< 18) are always signed by
// a parent or legal representative; only the school's admins and the signer/student read them.
import { boot, newUser, as, tryAs, check, report } from './harness.mjs'

const db = await boot(process.cwd())
const asService = async (sql, params = []) => { await db.query(`select set_config('request.jwt.claims', '{}', false)`); return db.query(sql, params) }
const OWNER = await newUser(db, 'dueno'), ADM = await newUser(db, 'adm'), PROF = await newUser(db, 'profe'), OTHER = await newUser(db, 'otro')
const MOM = await newUser(db, 'mama'), ADULT = await newUser(db, 'adulto'), TEEN = await newUser(db, 'teen')
await asService(`select public.register_owner($1), public.register_owner($2)`, [OWNER, OTHER])
const sc = (await as(db, OWNER, `select (public.create_school('Dojo Uno','dojo-uno')).id`)).rows[0].id
await as(db, OTHER, `select (public.create_school('Dojo Dos','dojo-dos')).id`)
await db.query(`insert into public.school_members (school_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'user')`, [sc, ADM, PROF])

const V = (await db.query(`select public.current_consent_version() v`)).rows[0].v
check('there is a current consent version', typeof V === 'string' && V.length >= 8, V)
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const adultC = (extra = {}) => ({ version: V, accepted: true, signer_name: 'Pedro Pérez Soto', signer_rut: '11111111-1', signer_relation: 'titular',
  emergency_name: 'Ana Soto', emergency_phone: '+56 9 1234 5678', health_notes: null, image_ok: false, signature: SIG, ...extra })
const guardianC = (extra = {}) => adultC({ signer_name: 'María Soto Rojas', signer_rut: '12345678-5', signer_relation: 'madre', ...extra })

// --- Trial class (anon) -----------------------------------------------------------------------------------------
const t = (await db.query(`select ((now() at time zone 'America/Santiago')::date + 1) d, extract(isodow from (now() at time zone 'America/Santiago')::date + 1)::int w`)).rows[0]
const day = t.d.toISOString().slice(0, 10)
const cls = (await as(db, OWNER, `insert into public.classes (school_id, name) values ($1,'BJJ') returning id`, [sc])).rows[0].id
const blk = (await as(db, OWNER, `insert into public.class_schedules (school_id, class_id, weekday, start_time, end_time) values ($1,$2,$3,'19:00','20:00') returning id`, [sc, cls, t.w])).rows[0].id
await as(db, OWNER, `update public.schools set landing_enabled=true, trial_enabled=true, trial_min_hours=0 where id=$1`, [sc])
const book = (name, phone, consent) => tryAs(db, null, `select public.book_trial('dojo-uno',$1,$2::date,$3,$4,null,null,$5::jsonb) id`, [blk, day, name, phone, consent === undefined ? null : JSON.stringify(consent)])

check('a trial cannot be booked without the consent', !(await book('Pedro Pérez', '+56911111111')).ok)
check('the consent must be accepted', !(await book('Pedro Pérez', '+56911111111', adultC({ accepted: false, participant_birth: '1990-05-01' }))).ok)
check('an old consent version is refused', !(await book('Pedro Pérez', '+56911111111', adultC({ version: '2000-01-01', participant_birth: '1990-05-01' }))).ok)
check('a signature that is not a PNG image is refused', !(await book('Pedro Pérez', '+56911111111', adultC({ signature: 'javascript:alert(1)', participant_birth: '1990-05-01' }))).ok)
check('the emergency contact is required', !(await book('Pedro Pérez', '+56911111111', adultC({ emergency_phone: '12', participant_birth: '1990-05-01' }))).ok)
check('an invalid signer RUT is refused', !(await book('Pedro Pérez', '+56911111111', adultC({ signer_rut: '11111111-2', participant_birth: '1990-05-01' }))).ok)
const kid = new Date(); kid.setFullYear(kid.getFullYear() - 10)
const kidBirth = kid.toISOString().slice(0, 10)
const minorSelf = await book('Tomás Soto', '+56922222222', adultC({ participant_birth: kidBirth }))
check('a minor cannot sign for themselves', !minorSelf.ok && /guardian/.test(minorSelf.err), minorSelf.err)
const adultByMom = await book('Pedro Pérez', '+56911111111', guardianC({ participant_birth: '1990-05-01' }))
check('an adult signs as themselves', !adultByMom.ok, adultByMom.err)
const okAdult = await book('Pedro Pérez', '+56911111111', adultC({ participant_birth: '1990-05-01', health_notes: 'Asma leve' }))
check('an adult books the trial signing the consent', okAdult.ok, okAdult.err)
const okKid = await book('Tomás Soto', '+56922222222', guardianC({ participant_birth: kidBirth, image_ok: true }))
check('a guardian signs the trial consent for a child', okKid.ok, okKid.err)
const trialC = (await db.query(`select * from public.consents where trial_booking_id=$1`, [okKid.rows?.[0]?.id])).rows[0]
check('the trial consent stores who, for whom and the evidence', trialC && trialC.kind === 'prueba' && trialC.minor === true && trialC.participant_name === 'Tomás Soto'
  && trialC.signer_relation === 'madre' && trialC.school_id === sc && trialC.version === V && trialC.image_ok === true && trialC.signature === SIG, trialC)

// --- Who reads them ---------------------------------------------------------------------------------------------
const seen = async (who) => (await as(db, who, `select count(*)::int c from public.consents`)).rows[0].c
check('the owner and the admins read the school consents', (await seen(OWNER)) === 2 && (await seen(ADM)) === 2)
check('a teacher (user role) does not read them (health data)', (await seen(PROF)) === 0)
check('another school does not read them', (await seen(OTHER)) === 0)
check('anon reads nothing', !(await tryAs(db, null, `select count(*) from public.consents`)).ok || (await as(db, null, `select count(*)::int c from public.consents`)).rows[0].c === 0)
check('nobody inserts directly', !(await tryAs(db, OWNER, `insert into public.consents (school_id, kind, version, participant_name, minor, signer_name, signer_rut, signer_relation, emergency_name, emergency_phone, signature) values ($1,'alumno',$2,'X',false,'X','11111111-1','titular','X','+56911111111',$3)`, [sc, V, SIG])).ok)
check('nobody edits a signed consent', (await tryAs(db, OWNER, `update public.consents set signer_name='Otro' where school_id=$1`, [sc])).affected !== 2
  && (await db.query(`select count(*)::int c from public.consents where signer_name='Otro'`)).rows[0].c === 0)
check('nobody deletes a signed consent', (await tryAs(db, OWNER, `delete from public.consents where school_id=$1`, [sc])).affected !== 2
  && (await db.query(`select count(*)::int c from public.consents where school_id=$1`, [sc])).rows[0].c === 2)

// --- Student sign-up (service role, before approval) ------------------------------------------------------------
const reqId = (await asService(`select public.register_account_request($1,$2,'alumno','Luis','Rojas','22222222-2','luis@test.cl',null,null,'Díaz','1995-02-03','Calle 1') id`, [sc, ADULT])).rows[0].id
const anonSign = await tryAs(db, ADULT, `select public.record_signup_consent($1,$2::jsonb)`, [reqId, JSON.stringify(adultC())])
check('only the service role records the sign-up consent', !anonSign.ok)
const su = await asService(`select public.record_signup_consent($1,$2::jsonb) id`, [reqId, JSON.stringify(adultC({ signer_name: 'Luis Rojas Díaz', signer_rut: '22222222-2' }))]).then((r) => r.rows[0].id, (e) => e.message)
const suRow = (await db.query(`select * from public.consents where id=$1`, [su])).rows[0]
check('the sign-up consent waits for approval with the applicant data', suRow?.kind === 'alumno' && suRow.student_id === null && suRow.participant_rut === '22222222-2' && suRow.signer_user_id === ADULT && suRow.minor === false, suRow ?? su)
check('the applicant reads their own consent', (await as(db, ADULT, `select count(*)::int c from public.consents`)).rows[0].c === 1)
const sid = (await as(db, OWNER, `select public.decide_account_request($1, true) sid`, [reqId])).rows[0].sid
check('approving the account links the consent to the new student', (await db.query(`select student_id from public.consents where id=$1`, [su])).rows[0].student_id === sid)

// Teen (16) signing up: the guardian signs on the device
const teen = new Date(); teen.setFullYear(teen.getFullYear() - 16)
const teenReq = (await asService(`select public.register_account_request($1,$2,'alumno','Sofía','Lara','33333333-3','sofia@test.cl',null,null,'Paz',$3::date,'Calle 2') id`, [sc, TEEN, teen.toISOString().slice(0, 10)])).rows[0].id
const teenSelf = await asService(`select public.record_signup_consent($1,$2::jsonb)`, [teenReq, JSON.stringify(adultC({ signer_name: 'Sofía Lara Paz', signer_rut: '33333333-3' }))]).then(() => true, () => false)
check('a 16-year-old cannot sign their own consent at sign-up', teenSelf === false)
const teenOk = await asService(`select public.record_signup_consent($1,$2::jsonb)`, [teenReq, JSON.stringify(guardianC({ signer_relation: 'padre', signer_name: 'Jorge Lara' }))]).then(() => true, (e) => e.message)
check('their parent signs it at sign-up', teenOk === true, teenOk)

// --- Child request (guardian, authenticated) --------------------------------------------------------------------
// MOM is a student of the school (guardians are students too)
await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, rut, user_id) values ($1,'María','Soto','12345678-5',$2)`, [sc, MOM])
const childReq = (consent) => tryAs(db, MOM, `select public.request_child($1,'Tomás',null,'Soto','Pérez','44444444-4','tomas@mail.cl',$2::date,'Calle 1 123',$3::jsonb) id`, [sc, kidBirth, consent === undefined ? null : JSON.stringify(consent)])
check('asking for a child needs the guardian signature', !(await childReq()).ok)
check('the child cannot appear as the signer', !(await childReq(adultC({ signer_name: 'Tomás Soto' }))).ok)
const cr = await childReq(guardianC())
check('the guardian signs when asking for the child', cr.ok, cr.err)
const crC = (await db.query(`select * from public.consents where child_request_id=$1`, [cr.rows?.[0]?.id])).rows[0]
check('the child consent records the guardian account', crC?.signer_user_id === MOM && crC.minor && crC.participant_rut === '44444444-4', crC)
const childSid = (await as(db, ADM, `select public.decide_child_request($1, true) sid`, [cr.rows[0].id])).rows[0].sid
check('approving the child links the consent to the new student', (await db.query(`select student_id from public.consents where id=$1`, [crC.id])).rows[0].student_id === childSid)

// --- Portal: pending consents and signing later -----------------------------------------------------------------
const legacy = (await as(db, OWNER, `insert into public.students (school_id, first_name, first_last_name, rut, birth_date, user_id) values ($1,'Carla','Mena','55555555-5','1988-08-08',$2) returning id`, [sc, OTHER])).rows[0].id
const status = await as(db, OTHER, `select * from public.my_consent_status()`)
check('a student without a consent sees it pending', status.rows.length === 1 && status.rows[0].student_id === legacy && status.rows[0].signed_at === null && status.rows[0].minor === false, status.rows)
const momStatus = (await as(db, MOM, `select * from public.my_consent_status()`)).rows
check('a guardian sees their own record and the child, with the child signed', momStatus.length === 2 && momStatus.find((r) => r.student_id === childSid)?.signed_at !== null, momStatus)
check('a stranger cannot sign for another student', !(await tryAs(db, ADULT, `select public.sign_student_consent($1,$2::jsonb)`, [legacy, JSON.stringify(adultC())])).ok)
const late = await tryAs(db, OTHER, `select public.sign_student_consent($1,$2::jsonb) id`, [legacy, JSON.stringify(adultC({ signer_name: 'Carla Mena', signer_rut: '55555555-5' }))])
check('the student signs the pending consent from the portal', late.ok, late.err)
check('then it is no longer pending', (await as(db, OTHER, `select signed_at from public.my_consent_status()`)).rows[0].signed_at !== null)
const momSelf = await tryAs(db, MOM, `select public.sign_student_consent($1,$2::jsonb) id`, [childSid, JSON.stringify(guardianC())])
check('a guardian can sign again for the child (newer consent)', momSelf.ok, momSelf.err)
check('sign_student_consent without a birth date asks for it', !(await tryAs(db, ADM, `select public.sign_student_consent($1,$2::jsonb)`, [legacy, JSON.stringify(adultC())])).ok)

// --- Grants -----------------------------------------------------------------------------------------------------
check('anon cannot call the portal functions', !(await tryAs(db, null, `select * from public.my_consent_status()`)).ok && !(await tryAs(db, null, `select public.sign_student_consent($1,$2::jsonb)`, [legacy, '{}'])).ok)
check('nobody calls the internal recorder', !(await tryAs(db, OWNER, `select public.record_consent($1,'alumno','X',null,'1990-01-01'::date,'{}'::jsonb,null,null,null,null,null)`, [sc])).ok)
report()
