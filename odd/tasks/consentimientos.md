Objective: informed consent signed (simple electronic signature) for the trial class and when a student account is created, with guardians signing for minors and the school's logo on every sheet.
Branch: `consentimientos` (one commit per task, PR + Netlify deploy preview; DB push, function deploy and merge only with the user's OK) · Test runner: `npm run test:db` + `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Where it is signed.** "quiero agregar la firma de consentimientos informados para la agendar la clase de prueba y cuando se creen una cuenta de alumno en la ecuela".
  - Trial class on the landing (`book_trial`): no booking without the signed consent.
  - Student sign-up on the landing (`account-signup`, kind alumno): no account without it.
  - Guardian asking for a child (Mis hijos, `request_child`): a minor needs it in the same step.
  - Students who have none (created by the school, older accounts, adult children): a notice in the portal to sign it (`sign_student_consent`). The school sees the status in the student's file and can print a sheet to sign on paper.
- **S2 Standard content, Chilean law.** "Busca informacion sobre la ley chilena, ley del deporte, ley de artes marciales y usa consentimientos informados estandar". Sections: identification; the activity and its risks; health declaration (optional notes, sensitive data); rules and safety; emergencies and emergency contact; responsibility (honest: it does not waive the school's legal duties, Ley 19.496 art. 16); minors (Código Civil representation, Ley 21.430 interés superior/autonomía progresiva, Ley 21.605 protocol against abuse); personal data (Ley 21.719); image use (separate, optional, revocable); validity and revocation; simple electronic signature (Ley 19.799). Versioned: `CONSENT_VERSION` = `public.current_consent_version()`.
- **S3 Minors.** "Que incluya el tema de menores de edad, para que firmen los apoderados cuando le creen la cuenta a su hijo." Under 18 (age from the birth date, computed in the DB) the signer must be the mother, father or legal representative; an adult signs as "titular". Enforced in the DB (`consents_signer_matches_age`).
- **S4 Signed, with the logo.** "La idea es que lo firmen, tambien usa el logo de la escuela qe se haya subido a la plataforma para añadirlo en las hojas del consentimiento informado." A drawn signature (canvas → PNG), full name and RUT of the signer, date, IP and browser. The sheet shows the school's logo (fallback: initials) and name, and prints/saves as PDF.
- **S5 Security.** Rows only through security-definer functions; never edited or deleted; health notes readable only by the school's admins and the signer/student (not teachers); explicit grants; rate limits (booking trigger, 10 signatures/h per account).
- **S6 House rules.** impeccable craft-floor + screenshots (390/1440, light/dark); pop-ups in place; toggles not checkboxes; no tabs; no eyebrows.

## Tasks

- [x] **T1 DB.** Migration `20261202000001_consents.sql` + `scripts/db/consents.check.mjs` (written first, RED seen); old checks updated for the new `book_trial` / `request_child` arguments.
- [x] **T2 Consent document + signing UI.** `src/legal/consent.tsx` (versioned text), `ConsentSheet` (logo, text, data, signature, print), `SignaturePad`, `ConsentForm` (signer, relation, emergency contact, health notes, image toggle, accept toggle, signature). Unit tests first.
  - UI: impeccable (craft-floor)
- [x] **T3 Trial booking.** `TrialBooking.tsx`: birth date of who takes the class + consent pop-up before booking.
- [x] **T4 Student sign-up.** `SignupForm.tsx` + `account-signup` (consent required for kind alumno; rollback on failure).
- [x] **T5 Mis hijos.** `MisHijos.tsx` / `guardian.ts`: the guardian signs for a minor child.
- [x] **T6 Portal + school view.** Pending notice in the portal (own + children); consent status, view and print in the student's file; consent of a trial booking in Asistencia.
- [x] **T7 Docs.** `docs/security.md`, legal notes; the user is told this is a standard text to be reviewed by a lawyer.

## Log
- T1: consents.check.mjs written first, RED observed (current_consent_version missing); then 39/39 PASS. trials_tasks and guardians checks now pass a consent. security.check caught an unneeded anon grant on current_consent_version → removed. Full test:db green.
- T2: consent.test.tsx written first, RED observed (ConsentForm missing); then 6/6 GREEN. Constants split into consentModel.ts so no new lint warnings.
- T3: TrialBooking.test.tsx written first, RED observed (no 'Nombre de quien toma la clase' field); then GREEN.
- T4: SignupForm.test.tsx written AFTER the code (no RED observed): it covers that a student can't sign up without the consent and that it is sent with guardian_consent derived from the guardian's signature. account-signup has no Deno runtime here: reviewed; it deletes the new user if record_signup_consent fails.
- T5: guardian.test.ts written after the code (no RED): request carries the consent; DB errors explained. The adult-child case shows a note and signs later from the portal.
- T6: views written without a dedicated unit test (covered by the mocked Playwright QA below); DB types for consents hand-added until the real regen after db push. Full suite 106 tests, tsc clean, eslint 0 errors.
- QA (scratchpad qa-consent.mjs, mocked Supabase, 390/1440 px, light and dark): 52 PASS — trial booking signed by a mother for a 10-year-old (sends a PNG signature), sign-up signed by an adult, portal notice + signing, student file with the signed sheet (signature + IP). The automated "print hides the page" check fails under emulated print media (the open dialog stays in the top layer of the emulation); the real print output was checked as a PDF instead: three pages with only the sheet, the logo, the text and the signature block. Fixed after looking at the shots: portal notice stretched in the bento (flex-direction), icon circle invisible in light.
- T7: docs/security.md section added.
- 2026-12-02 user feedback: the consents are what students sign (guardian for minors), of the liability-release kind, and each school must manage them in Ajustes (edit, add, delete, choose who signs, including the trial class). The DGMN/academy-permit note was off-topic. Rework (migration not pushed yet, so rewritten): `consent_documents` per school with audiences prueba/alumno/menor, defaults seeded for new and existing schools, `consent_signatures` + `consent_items` (text snapshots), "sign again" = version + 1. consents.check.mjs rewritten for the new model: 53/53 PASS; old checks updated; security.check now lists `school_consent_documents` as a public RPC. UI: ConsentDocsSettings (Ajustes → Consentimientos informados) + tests written after the code (no RED), consent.test.tsx rewritten. Full suite 111 tests, tsc clean, eslint 0 errors. Mocked QA 64 PASS (trial, sign-up, portal, student file, settings; 390/1440, light/dark); print checked as PDF again (logo, the four documents with Aceptado / No aceptado, signature, evidence).
- 2026-12-02: with the user's OK: migration pushed (2 schools seeded, 8 documents), types regenerated, account-signup deployed, merged to main.
