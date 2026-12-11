Objective: a first-run guided tour for students (and guardians) when their account is created, and a fuller Help section (FAQ + tutorials) in the student's Ajustes, like the one the CRM team has.
Branch: `tutorial-alumno` (one commit per task, PR + Netlify deploy preview; merge only with the user's OK) · Test runner: `npm run test` (Vitest) + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Student first-run tour.** "quiero que agregues ahora un tutorial para el alumno cuando se cree su cuenta."
  - Starts by itself the first time a student (role `alumno`, own record or guardian of a ward) enters the app.
  - Only for accounts created from this release on (`STUDENT_TOUR_SINCE`). Existing students are not interrupted; they can replay it from Ajustes → Ayuda.
  - Waits for the informed consent: while the person still has a consent to sign, the tour does not start (the consent card comes first).
  - One state per user (localStorage `mcrm.tour-alumno:v1:<userId>`). No new DB object.
- **S2 Steps (show, not homework).** Unlike the CEO tour, nothing has to be created. Each step spotlights a real control and the person moves with "Siguiente" / "Atrás":
  1. Intro (centered): welcome to the school.
  2. Inicio → the level card: level, XP, skills.
  3. Inicio → "Marcar asistencia": from 1 hour before, or with the room's QR. It stays "Por aprobar" until the school confirms it.
  4. Pagos y planes: pick a plan, pay, then "Ya pagué".
  5. Ajustes → Mi ficha: contact, emergency contact and health.
  6. End (centered): where the help is (Ajustes → Ayuda).
  - "Saltar" anywhere, and it never comes back by itself.
- **S3 Same look as the CEO tour.** The spotlight and coach card are drawn the same way (motion tokens, `prefers-reduced-motion`). The code is shared, not copied.
- **S4 Student help in Ajustes, like the CRM.** "y tambien en su menu de ajustes, al igual que en el crm agregar el faq, ayuda etc.."
  - Ajustes → Ayuda for the student gets:
    - "Primeros pasos" with "Ver el recorrido guiado";
    - a tutorial for each part: asistencia and QR, nivel/skills/cinturones/logros, pagos y planes, consentimiento informado, perfil and ficha, apoderados, cuenta and seguridad;
    - a wider FAQ.
  - Every text names real buttons and menus (checked in the code).
- **S5 House rules.**
  - impeccable (craft-floor) and screenshots on mobile/desktop, light/dark;
  - no eyebrows, no tabs, toggles only, pop-ups in place;
  - security: no new DB objects, no personal data in storage (only the step).

## Tasks

- [x] **T1 Student tour logic.** Steps, start condition (role, date, consent, saved state) and storage.
  - Files: `src/modules/ayuda/alumnoTour.ts`, `src/modules/ayuda/alumnoTour.test.ts`.
  - Test: `alumnoTour.test.ts`, written first and seen RED.
  - Risk: low.
- [x] **T2 Shared spotlight + StudentTour UI.**
  - Move the spotlight/card positioning out of `GuidedTour` into `spotlight.ts` (its tests stay green).
  - Build `StudentTour` and mount it in `AppLayout`.
  - Add `data-tour` anchors in `StudentPortal` (nivel, asistencia), the plans head on Pagos y planes and the Mi ficha accordion.
  - Test: `StudentTour.test.tsx` covers:
    - it starts for a new student;
    - it does not start with consent pending or for an old account;
    - "Siguiente" moves and navigates;
    - "Saltar" stores `skipped`.
  - Risk: (6) visual, so screenshots are required.
  - UI: impeccable onboard
- [x] **T3 Student help content.** More tutorials and FAQs for `alumno`. "Primeros pasos" replays the student tour from Ayuda.
  - Files: `content.ts`, `content.test.ts`, `Ayuda.tsx`, `Ayuda.test.tsx`.
  - Test: content and Ayuda tests (RED first for the new student entries and the replay).
  - Risk: (6) wrong copy, so check it against the code.
  - UI: impeccable clarify
- [x] **T4 Close.** QA screenshots at 390/1440 px, light and dark, plus docs, PR, deploy preview, and a Telegram notice.
  - Test: the full suite, lint, typecheck and build.
  - Risk: (5) deploy, so it goes to the preview only.

## Log

- 2026-12-03 user: "quiero que agregues ahora un tutorial para el alumno cuando se cree su cuenta. y tambien en su menu de ajustes, al igual que en el crm agregar el faq, ayuda etc.."
- Found: students already have Ajustes → Ayuda (4 tutorials, 5 FAQs, from odd/tasks/tutorial.md) but no first-run tour, and their help is thin. So S4 extends it rather than creating a new section.
- Decision (Claude, a sensible default): the tour only starts by itself for accounts created from this release on, so current students are not interrupted. It waits until the consent is signed.
- T1 completed: alumnoTour.test.ts RED (module missing) → GREEN 7/7.
- T2 completed.
  - Spotlight and card moved to `spotlight.tsx` (`TourFrame`); GuidedTour uses it and its tests stay green.
  - StudentTour.test.tsx RED (component missing) → GREEN 6/6.
  - Found while building: on Windows `StudentTour.tsx` and `studentTour.ts` collide by case, so the logic file is now `alumnoTour.ts`.
  - Visual QA (qa-st-tour.mjs, mocked new student): 4 viewports × every step, plus consent pending and old account, 34/34 PASS. The only console message is Next dev's eval/CSP notice.
  - Fixed in QA: the payments step lit up the page title, and its card covered "Por pagar". It now lights up the plans section.
- T3 completed.
  - content.test.ts and Ayuda.test.tsx: 2 new tests RED → GREEN; ayuda 45/45.
  - Students now have 9 tutorials, the first being "Primeros pasos", which replays their tour. New ones: QR, nivel/skills/logros, consentimiento, cuenta y seguridad. Their FAQ went from 5 to 12 entries.
  - Copy checked against the code: QR window and location text (QrCheckInPage), 7 days to mark (PAST_DAYS), «Registrar torneo» and its review note (Logros), the signature modes (SignaturePad), the theme toggle and «Salir» in the mobile menu.
  - Visual QA (qa-st-ayuda.mjs): student × 4 viewports, 26/26 PASS, 0 console errors. The replay from Ayuda reaches the student tour, and «Empezar» goes to Inicio.
- T4: suite 126/126, tsc clean, eslint 0 errors (the same 7 old warnings), next build OK. Docs updated: docs/ui-standards.md §7 and DESIGN.md. PR opened for the deploy preview; merging waits for the user.
- 2026-12-11 (after the store, PR #11): new step «La tienda de tu escuela» between Pagos and Tu ficha (now 5 steps; lights the shop header `data-tour="st-tienda"`). Tests first: alumnoTour + StudentTour RED 3 → GREEN (ayuda+tienda 62/62; the mocked pathname is now settable). Visual QA on next build (qa-tour-tienda.mjs): 4 viewports × catalog and empty store, Atrás/Siguiente across pages, card never covers the lit header, 28/28 PASS, 0 console errors. UI: impeccable (launcher not installed; craft-floor read, screenshots checked).
