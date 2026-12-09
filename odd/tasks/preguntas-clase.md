Objective: when a student marks their attendance they can answer a couple of questions about the class, set by the school; answering earns +10 XP once a teacher reads and approves the answers.
Branch: `preguntas-clase` (one commit per task, PR + Netlify deploy preview; DB push and merge only with the user's OK) · Test runner: `npm run test:db` + `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Questions (school).** "que pueden ser configurables para el CEO de la escuela". Ajustes → Escuela → "Preguntas de la clase" (accordion), for the school's owner/admins (same as every other school setting). Up to 3 active questions per school (3–200 characters each), in order; each one can be edited, turned off (toggle) or deleted. With no active question nothing changes for students.
- **S2 Answer (student).** "cuando un alumno marque la asistencia de la clase, que tambien pueda responder un par de preguntas". After "Marcar" in the portal (Inicio and Asistencia) and after the QR check-in, a pop-up in place shows the school's active questions; answering is optional ("Ahora no"). A class marked in the last 7 days without answers shows "Responder · +10 XP" so they can do it later. To send, every question needs an answer (2–500 characters). Answers are sent once and can't be edited; the questions' text is copied with them (later edits don't change what was answered). Guardians answer for the child they are viewing.
- **S3 Review (team).** "y que dan otros 10xp si se responden y el profe las lee y aprueba". Tareas → Aprobaciones gets "Respuestas" items (student, class, date, each question and answer) with Aprobar / Rechazar, for the whole team (teachers included), like attendance.
- **S4 XP.** +10 XP per class whose answers were approved and whose attendance is confirmed (a rejected attendance takes its answers with it). XP = 10 × approved classes + 10 × approved answers; "clases" counts only attendance. Level, the "Nivel N" milestones and the public profile use the new total; skills stay attendance-only. The student sees "Respuestas por revisar" / "+10 XP" / "Respuestas no aprobadas" on each class.
- **S5 Security.** Questions: read by the school's team, written only by owner/admins (RLS). Answers: no direct writes (RPC only); a student reads only their own (and their wards'), the team reads their school's. `answer_check_in` checks the attendance belongs to one of the caller's students, the 7-day window, the length limits and one answer set per attendance. `review_check_in_answers` only for the school's team; rejections go to the audit log. Explicit grants on every new function; nothing for `anon`.
- **S6 House rules.** impeccable craft-floor + screenshots (390/1440, light/dark); pop-ups in place; toggles not checkboxes; no tabs; no eyebrows.

## Tasks

- [x] **T1 DB.** Migration `20261209000001_check_in_questions.sql`: tables `check_in_questions`, `check_in_answers`; RPCs `my_check_in_questions()`, `answer_check_in()`, `review_check_in_answers()`; `student_xp()` and the new XP in `student_progress`, `student_public_profile`, `student_milestones`. Test first: `scripts/db/check_in_questions.check.mjs`.
  - Files: supabase/migrations/20261209000001_check_in_questions.sql, scripts/db/check_in_questions.check.mjs
  - Risk: high (XP everywhere, new RPCs) → security.check + advisors after push.
- [x] **T2 Student.** `src/modules/preguntas/api.ts` (api + validation, unit tests first), `CheckInQuestions.tsx` (AnswerForm, AnswerDialog pop-up, AnswerLine); wired in TodayCheckIn, the history and the QR page (inline under the result).
  - UI: impeccable (craft-floor)
  - Files: src/modules/preguntas/*, src/modules/portal/StudentPortal.tsx, src/modules/portal/api.ts, src/modules/asistencia/QrCheckInPage.tsx, app/layout.tsx, src/lib/database.generated.ts (hand-added until the push regenerates it)
- [ ] **T3 School + team.** Ajustes → "Preguntas de la clase" (`src/modules/ajustes/PreguntasClase.tsx`) and the "Respuestas" items in Tareas → Aprobaciones. Component tests first. Mocked Playwright QA at 390/1440, light/dark.
  - UI: impeccable (craft-floor)
  - Files: src/modules/ajustes/*, src/modules/tareas/Aprobaciones.tsx
- [ ] **T4 Docs.** Ayuda (tutorial + FAQ), docs/security.md, regen types after push, release log.

## Log
- 2026-12-09 literal request: "quiero agregar que cuando un alumno marque la asistencia d la clase, que tambien pueda responder un par de preguntas, que pueden ser configurables para el CEO de la escuela, y que dan otros 10xp si se responden y el profe las lee y aprueba".
- Decisions taken without asking (reported to the user): "CEO de la escuela" = the school's owner and admins (who already manage Ajustes); up to 3 questions; +10 XP once per class, not per question; any team member reviews (the request says "el profe"); answers can be sent up to 7 days after the class, the same window as marking.
- T1: check_in_questions.check.mjs written first, RED observed (table missing). Two test-harness fixes (system inserts must clear the JWT claims; self check-ins stay pending until updated), then 56/56 PASS. Full `test:db` green (38 files, security.check included): no anon access, `student_xp` internal only.
- T2: api.test.ts first, RED observed (module missing), then 6/6 GREEN. CheckInQuestions.test.tsx written right after the component (not RED-first): 6/6. Moved the module to `src/modules/preguntas/` (team and Ajustes use it too). Global CSS goes in app/layout.tsx (Next). Visual QA done together with T3.
