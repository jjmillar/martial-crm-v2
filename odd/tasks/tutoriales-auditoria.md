Objective: every tutorial in Ajustes → Tutoriales y preguntas frecuentes matches the app as it is today, and every big feature has one.
Branch: `tutoriales-auditoria` (one commit per task, PR + Netlify deploy preview; merge and function deploy only with the user's OK) · Test runner: `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Request.** "Audita todos los tutoriales para que se ajusten a todo lo nuevo." (2026-12-29)
- **S2 Truthful.** Every **bold** UI name in the help content exists in the app code (guarded by a test); every link opens a real menu and section.
- **S3 Coverage.** Every feature shipped so far has a tutorial for whoever can use it. Audit found these missing for the team: consent documents (Ajustes → Consentimientos informados), Nube, belts and achievements in the student file, Egresos / comisiones / pagos recurrentes, Calendario + the Tareas board, and the assistant (team and students).
- **S4 Fixes.** The student's achievements are in Inicio → Logros, not a "Logros" menu. The team's "Alumnos" tutorial mentions the store and achievements in the portal.
- **S5 Assistant.** The assistant's knowledge is regenerated from the new content (function redeploy only with the user's OK).

## Tasks

- [x] T1 Tests first (RED): bold names exist in code; new tutorial ids per role; Inicio → Logros.
- [x] T2 Content (GREEN): new tutorials, fixes, FAQ touch-ups; assistant knowledge regenerated.

## Log
- T1: coverage test RED (missing consentimientos, nube, egresos, logros, calendario, asistente, alumno-asistente; "Logros" for students without Inicio). Name guard written at the same time: it already passed (all 102 bold names exist in the code), so it stays as a guard.
- T2: 7 new tutorials (6 team + 1 student), Inicio → Logros fix, Alumnos portal line (logros + tienda), Usuario role mentions Herramientas (tutorial + FAQ). Each new step checked against the code (labels, defaults seeded by seed_consent_documents, Nube edit dialog, Tareas page order, automatic commissions). Assistant knowledge regenerated (equipo 15127 chars, alumno 8618). vitest 293/293, tsc clean, eslint clean. Pending with the user's OK: merge, redeploy of the `assistant` function.
