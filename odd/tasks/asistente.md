# Asistente con IA (Etapa 1)

Objective: an assistant inside the app that knows how Martial CRM works, answers with the user's own data (always
with that user's permissions) and builds reports. Stage 1 is read-only: it explains, looks things up and builds
reports. Actions with confirmation are Stage 2.
Branch: `asistente` (one commit per task, PR + Netlify deploy preview; DB push, function deploy and merge only with the
user's OK) · Test runner: `npm run test:db` + `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Knows the app.** The system prompt has the Ayuda content (tutorials + FAQs, by audience) and the menu map. It
  answers "¿cómo hago X?" with the real menu and button names and can offer a "Llévame ahí" link (only to routes the
  role can open).
- **S2 Uses the user's data.** Read-only tools, run with the caller's own Supabase session, so RLS decides what they
  see:
  - Staff:
    - `resumen`: active students, new students, recaudado del mes (same rule as Contabilidad: approved abonos on the
      day they were confirmed, plus the remainder of payments marked paid), por cobrar, vencidos.
    - `alumnos`: list or search. Contact details only when asked.
    - `pagos`: by status, period or student.
    - `asistencia`: per student or class in a period.
    - `inactivos`: students with no attendance in N days.
    - `finanzas`: income by kind and expenses by category, plus the result.
    - `horario`.
  - Students: `mi_estado`, `mis_pagos`, `mi_asistencia`, `horario`.
  - Teachers (`user`): only the tools whose data RLS lets them read.
- **S3 Reports with exact numbers.** Tools return a compact JSON to the model and a table to the UI. The table the user
  sees comes straight from the database, never retyped by the model. Tables show 10 rows + "Mostrar más" and can be
  printed or downloaded as CSV.
- **S4 Model.** Claude Haiku 5.5 (`claude-haiku-5-5`), effort `low`. Prompt caching on tools + system. Handle
  `refusal` and `max_tokens` with a friendly message. At most 6 tool rounds per question.
- **S5 Security.**
  - The API key stays only in the Supabase secrets; the function verifies the JWT and runs tools with the caller's
    token.
  - Fixed tool list per role; inputs validated (dates, enums, limits).
  - Never sends RUT, address, birth date, medical notes or emergency contacts to the model.
  - Data from the DB is wrapped as data, never instructions.
  - Rate limit: 30 questions/hour per user, 400/day per school.
  - Conversations live in `assistant_threads` (the user reads/deletes their own; only the function writes, so the
    history can't be tampered with), auto-deleted after 30 days. Token usage is logged per thread.
- **S6 UI.**
  - Floating "Asistente" button (staff and students) opens a pop-up in place with suggested questions, the chat,
    tables, links and "Nueva conversación".
  - Mobile-first; the house rules apply: impeccable craft-floor and screenshots, no tabs, no eyebrows, toggles.
- **S7 Privacy.** The privacy notice says questions and the data needed to answer them are processed by Anthropic
  (no training on API data). The help content gets a FAQ entry.

## Tasks

- [x] **T1 DB.** Migration `assistant_threads` + RLS (own select/delete, no client writes) + `assistant_threads_gc`.
  Test first: `scripts/db/assistant.check.mjs`.
- [x] **T2 Logic (pure, tested).** `supabase/functions/assistant/lib.ts`:
  - Tools per role.
  - Input validation.
  - Period parsing.
  - Money rules (parity test with `src/modules/pagar/parts.ts`).
  - Table shaping (no PII columns).
  - System prompt from `knowledge.ts`, generated from `src/modules/ayuda/content.ts` by
    `scripts/assistant-knowledge.mjs`, with a test that it is in sync.
- [x] **T3 Edge Function** `assistant`: auth, role, rate limit, Claude loop, tools via the caller's client, thread
  save, usage.
- [x] **T4 UI.** `src/modules/asistente`: button + pop-up, chat, tables (10 + Mostrar más, CSV, imprimir), links,
  suggestions per role.
  - UI: impeccable (craft-floor)
- [x] **T5 Docs + QA.** docs/security.md, Ayuda FAQ, privacy text, mocked QA screenshots (390/1440, light/dark,
  empty state, errors).

## Log
- 2026-12-23 literal request: "me gustaría poder agregar un asistente con ia a la pagina, que sepa como funciona todo y
  permita hacer acciones, como que te haga un informe y esas cosas…". Then: "usemos haiku porque los informes y eso
  no seran tan dificiles de obtener. La idea es que igual tenga el acceso a la info del usuario."
- Decisions:
  - Messages API + our own tool loop inside a Supabase Edge Function, not Managed Agents: no sandbox is needed, tools
    must run under the user's RLS session, and the history of students' data stays in our DB.
  - Haiku 5.5 for every role (the user's choice).
  - The API is billed in the Anthropic Console, separate from a claude.ai plan.
- T1: assistant.check.mjs written first, RED observed (relation assistant_threads does not exist); migration 20261223000001 → 11/11 GREEN; full test:db green.
- T2: lib.test.ts written first, RED observed (module ./lib missing); lib.ts + build-knowledge.ts + generated knowledge.ts (npm run assistant:knowledge) → 20/20 GREEN (one test fixed: students also have a "Primeros pasos" tutorial). Strict tsc on the function files clean (the project's tsc/eslint exclude supabase/functions).
- T3: student shapers tested first (RED: not a function → 22/22 GREEN). index.ts + tools.ts: role from the DB (has_school_role / own student record / guardian ward), rate limits, Haiku 5.5 effort low with prompt cache, max 6 tool rounds and 30 questions per conversation, refusal/max_tokens handled, append-only history saved with the service role. Typechecked with tsc against @anthropic-ai/sdk 1.25.0 + supabase-js (no Deno on this machine). Not run against the real API yet: needs ANTHROPIC_API_KEY in the Supabase secrets + deploy (user's OK).
- T4: AssistantDialog/text tests first (RED: modules missing) → 8/8 GREEN. Entry points: sidebar + mobile menu "Asistente", ask bar on Inicio (staff) and the student portal. Mocked screenshots 390/1440 dark/light fixed: textarea height, report width (min-width:0 in the log grid), cells wrap per value, scroll lands at the start of a new answer inside the log only, shorter header hint and placeholders. "Imprimir" dropped: CSV download covers it.
- T5: docs/security.md section, privacy policy lists Anthropic as provider (no training on API data), Ayuda FAQ «¿Qué puede hacer el asistente?» + knowledge regenerated (sync test green). Final: typecheck 0, lint 0 errors (7 pre-existing warnings), vitest 48 files/234, test:db 34/34, build OK.
