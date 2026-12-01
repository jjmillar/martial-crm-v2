Objective: the platform owner (`martialroot`) creates accounts for other platform admins (operators) and sends them an invitation. Nothing public.
Branch: `operadores` (one commit per task, PR + Netlify deploy preview; DB push, function deploy and merge only with the user's OK) · Test runner: `npm run test:db` (PGlite) + `npm run test` (Vitest) + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Only the owner invites.** "en la cuenta de super admin owner del crm, des la posibilidad de crear cuentas para otros admins. Aqui nada de que sea publico o cosas, solo yo creo la cuenta de alguien y se le envía la invitacion." The user chose: the new accounts are platform operators, and only the owner can invite or remove them (invited operators cannot).
  - `platform_operators.is_root` marks the owner. Existing operators (the hand-made `martialroot`) become root.
  - `is_platform_root()` = root operator with an aal2 session.
  - No public sign-up path; no grant lets a user insert into `platform_operators`.
- **S2 Invitation.** The owner enters an email and a username in the console. An Edge Function (`platform-operators`, action `invite`) checks `is_platform_root()` with the caller's token, refuses emails that already have an account or use the reserved domain, creates the Auth user with `inviteUserByEmail` (link to `/bienvenida`) and inserts the operator row (`invited_by`). If the insert fails, the new Auth user is deleted.
- **S3 First sign-in.** The invitee sets a password on `/bienvenida` (no customer terms for operators) and then must enroll two-step verification before seeing anything (existing aal2 rule). They sign in with their email.
- **S4 List and remove.** The owner sees the operators (username, email, invited/active, 2FA on or not) through `platform_operators_list()`. "Quitar" removes a non-root operator through `platform_remove_operator()`; the Edge Function then deletes the Auth user when it has no other role. Access ends at once (the table is checked on every call). The owner cannot remove themselves or another root.
- **S5 Audit.** Every invitation and removal is written to `platform_operator_events` (actor, action, username, email, at). Nobody writes there directly.
- **S6 House rules.** Security first (OWASP A01/A07/A09, explicit grants), impeccable craft-floor + screenshots (390/1440, light/dark), pop-ups in place, no tabs, no eyebrows.

## Tasks

- [x] **T1 DB.** Migration `20261201000001_platform_operator_invites.sql` + `scripts/db/platform_operators.check.mjs` (written first, seen RED).
  - Risk: (3) authorization.
- [x] **T2 Edge Function** `supabase/functions/platform-operators` (invite / remove).
  - Test: Deno code reviewed + mocked QA (no Deno runtime locally).
- [x] **T3 UI.** Root-only section "Administradores de la plataforma" in the console (list, invite pop-up, remove pop-up); `platform.root` in auth; Bienvenida skips terms for operators.
  - Files: `src/modules/plataforma/Operadores.tsx`, `api.ts`, `PlatformShell.tsx`, `src/lib/auth.tsx`, `src/screens/Bienvenida.tsx`.
  - Test: component test written first; Playwright mocked QA.
  - UI: impeccable (craft-floor)
- [x] **T4 Docs.** `docs/security.md` platform section.

## Log
- T1: platform_operators.check.mjs written first, RED observed (column is_root missing); after the migration 23/23 PASS; full test:db green (37 files).
- T2: no Deno runtime locally, so the function was reviewed against invite-member (same client setup) and is exercised through the mocked UI QA; authorization lives in the DB functions covered by T1.
- T3: Operadores.test.tsx written first, RED observed (module missing); then 5/5 GREEN. Mocked Playwright QA (scratchpad qa-ops.mjs) 40/40 PASS at 390/1440 px, light and dark: list states, owner without remove, validation, server error, invite, remove; an invited operator does not see the section. Fixed after looking at the shots: long emails wrapped on phones, spacing under the pop-up intro. Full suite 96 tests, tsc clean, eslint 0 errors.
- T4: docs/security.md platform section updated.
- 2026-12-01: with the user's OK: migration pushed, types regenerated, function deployed (unauthenticated call → 401), merged to main.
