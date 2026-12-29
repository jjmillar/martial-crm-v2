Objective: every tutorial in Ajustes → Tutoriales y preguntas frecuentes matches the app as it is today, and every big feature has one.
Branch: `tutoriales-auditoria` (one commit per task, PR + Netlify deploy preview; merge and function deploy only with the user's OK) · Test runner: `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Request.** "Audita todos los tutoriales para que se ajusten a todo lo nuevo." (2026-12-29)
- **S2 Truthful.** Every **bold** UI name in the help content exists in the app code (guarded by a test); every link opens a real menu and section.
- **S3 Coverage.** Every feature shipped so far has a tutorial for whoever can use it. Audit found these missing for the team: consent documents (Ajustes → Consentimientos informados), Nube, belts and achievements in the student file, Egresos / comisiones / pagos recurrentes, Calendario + the Tareas board, and the assistant (team and students).
- **S4 Fixes.** The student's achievements are in Inicio → Logros, not a "Logros" menu. The team's "Alumnos" tutorial mentions the store and achievements in the portal.
- **S5 Assistant.** The assistant's knowledge is regenerated from the new content (function redeploy only with the user's OK).

## Tasks

- [ ] T1 Tests first (RED): bold names exist in code; new tutorial ids per role; Inicio → Logros.
- [ ] T2 Content (GREEN): new tutorials, fixes, FAQ touch-ups; assistant knowledge regenerated.

## Log
