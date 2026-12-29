# Seguridad de Código Marcial

Referencias: **OWASP Top 10 2025**, **OWASP ASVS 5.0** (nivel 2 como objetivo), OWASP Secure Headers,
y las guías de seguridad de Supabase y Next.js. Revisión completa: 2026-11-17.

La seguridad es el **primer criterio** de cualquier cambio: un cambio que no cumple esta lista no se publica,
aunque la funcionalidad esté lista.

## Checklist obligatorio para cada cambio

1. **Datos y permisos (A01 Broken Access Control).**
   - Toda tabla nueva tiene RLS activado y políticas por escuela (`is_school_member`, `has_school_role`, `is_ceo`, `is_school_owner`, `my_student_ids`).
   - Las escrituras sensibles pasan por funciones `security definer` que verifican quién llama y fijan `set search_path = ''`.
   - **Funciones nuevas:** por defecto nadie las puede ejecutar (ni `anon` ni `PUBLIC`). Cada una se concede explícitamente: `grant execute … to authenticated` o, solo si es pública, `to anon`.
   - **Funciones de trigger e internas:** nunca se conceden.
   - **Prueba de base de datos obligatoria** (`scripts/db/*.check.mjs`). Debe demostrar:
     - que otro usuario, otra escuela y `anon` no pueden leer ni escribir;
     - que el rol correcto sí puede.
2. **Datos personales.**
   - Las páginas públicas (landing, perfil público) solo devuelven los campos elegidos.
   - Nunca se exponen RUT, dirección, fecha de nacimiento, correo ni teléfono de alumnos.
   - Ningún dato de pacientes, clientes ni clínicas va a servicios externos.
3. **Entradas (A05 Injection).**
   - Validar en el cliente (mensajes claros) **y** en la base de datos (checks y RPC), con largo máximo en todo texto.
   - Nada de `dangerouslySetInnerHTML` con datos de usuarios.
   - Correos: todo texto con `escapeHtml`.
4. **Autenticación (A07).**
   - Contraseña de 8 caracteres como mínimo.
   - Verificación en dos pasos (TOTP) disponible para todos y recomendada al CEO. Se exige en la base de datos: si la cuenta tiene un factor, sin sesión `aal2` no ve datos (`mfa_ok()`).
   - Las sesiones las maneja Supabase Auth, con rotación de refresh tokens.
5. **Abuso.**
   - Todo punto de entrada anónimo tiene límite de intentos:
     - `rate_limit_hit` en la base de datos;
     - límite por IP en las Edge Functions;
     - límites propios de Supabase Auth.
6. **Dinero y datos bancarios.**
   - Solo el CEO cambia los datos bancarios. Los pagos los aprueban los administradores de la escuela (y el dueño).
   - Cada cambio queda en `audit_log` (A09 Logging), que no se puede editar ni borrar desde la app.
7. **Secretos (A04 Cryptographic Failures).**
   - Nunca en el repo ni en el cliente: solo la clave `anon` es pública.
   - Las claves de servicio viven en `~/.secrets` y en las variables de Netlify o Supabase.
8. **Configuración (A02 Security Misconfiguration).**
   - Los encabezados de seguridad van en `next.config.ts`.
   - CORS de las Edge Functions limitado a los orígenes propios (`_shared/cors.ts`).
   - Los buckets públicos solo aceptan imágenes rasterizadas (sin SVG).
9. **Dependencias (A03 Software Supply Chain).**
   - `npm audit --omit=dev` sin vulnerabilidades altas antes de publicar.
   - Versiones fijadas en `package-lock.json`.
10. **Verificación.**
    - Después de cada migración, `npx supabase db advisors --linked --type security` sin hallazgos nuevos.
    - Prueba manual a 390 px del flujo con un usuario sin permisos.

## Qué está implementado

| Área | Medida | Dónde |
|---|---|---|
| Control de acceso | RLS en todas las tablas; helpers por escuela y rol | migraciones `2026111*` |
| Mínimo privilegio | `anon` solo ejecuta `school_landing`, `student_public_profile`, `book_trial`; triggers e internas no expuestas; default sin EXECUTE | `20261117000002_security_hardening.sql` |
| MFA | TOTP (Ajustes → Verificación en dos pasos), pantalla de código al ingresar, `mfa_ok()` en los helpers de RLS | `MfaGate.tsx`, `Seguridad.tsx` |
| Datos bancarios | Solo el CEO los cambia (trigger) y cada cambio se audita | `schools_transfer_guard` |
| Auditoría | `audit_log`: datos bancarios, estados y montos de pago, pagos eliminados, roles, alumnos eliminados. Lo lee solo el CEO o dueño | Ajustes → Registro de actividad |
| Límites de intentos | Reservas de prueba: 10 por hora por IP. Registros: 5 por hora por IP | `rate_limit_hit`, `account-signup` |
| Encabezados | CSP (sin `unsafe-eval`, `frame-ancestors 'none'`), HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP | `next.config.ts` |
| CORS | Lista de orígenes permitidos en vez de `*` | `supabase/functions/_shared/cors.ts` |
| Archivos | Logos sin SVG; comprobantes en un bucket privado por escuela | migraciones `*_storage.sql` |
| Términos y privacidad (Ley 21.719) | Toda cuenta nueva acepta la versión vigente; queda `terms_acceptances` (usuario, versión, fecha, contexto y consentimiento del apoderado para menores de 14). Sin IP ni navegador. Solo lectura de la propia fila; se borra con la cuenta. La Edge Function rechaza registros sin aceptación | `20261124000005_terms_acceptance.sql`, `account-signup`, `src/legal` |
| Dependencias | `zod` ≥ 4.6.7 (GHSA-mrhx-c7xc-m3w5) | `package.json` |

## Pendiente (decisión o plan del dueño)

- **Protección contra contraseñas filtradas (HaveIBeenPwned):** requiere el plan Pro de Supabase.
- **Dominio de correo propio verificado en Resend:** sin él, los correos salen desde `onboarding@resend.dev`.
- **Exigir MFA a todos los CEO** (hoy es opcional y recomendado): se puede activar cuando todos lo tengan configurado.

## Platform operator ("el CRM del CRM", 2026-11-18)
- One operator account (`platform_operators`), signs in with a username; Auth maps it to `<usuario>@plataforma.martialcrm.invalid` (reserved domain, never receives mail). No password reset by email: recovery only through the service role.
- Two-step verification is mandatory: `is_platform_operator()` requires an `aal2` session, so every `platform_*` function and the `platform_plans` policies refuse a password-only session.
- Least privilege: the operator is not a school member and reads no school data. It sees per-customer aggregates (`platform_customers()`: name, email, schools, active student count, subscription) and changes subscriptions only through `platform_update_subscription()`, which records every change in `subscription_events`.
- `platform_admins` (the old "sees every school" CEO) is empty; `is_ceo()` no longer matches anyone.
- **Invited operators (2026-12-01):** the owner's operator is root (`platform_operators.is_root`). Only root, with an aal2 session (`is_platform_root()`), lists operators (`platform_operators_list()`), invites them (Edge Function `platform-operators`, which checks `is_platform_root()` with the caller's token before using the service role) and removes them (`platform_remove_operator()`: never self, never root). There is no public path: nobody can insert into `platform_operators` (writes only through the service role).
  - An invitation needs an email with no account yet (customer, staff or student), so an operator never shares a session with school data. If saving the operator fails, the new Auth user is deleted.
  - Invited operators sign in with their email, set a password on `/bienvenida` (no customer terms) and must enroll TOTP before any platform call works. Their password can be reset by email, but the console still needs the second factor.
  - Removal ends access at once (the table is checked on every call) and deletes the Auth user when it has no other role. Invitations and removals are logged in `platform_operator_events` (no client access).
- A suspended/cancelled subscription closes the customer's schools for owner, team and students in the RLS helpers (`school_blocked()`), and `is_owner()` turns false so they cannot create schools around the block. Data is kept.

## Guardians / apoderados (2026-11-19)
- `student_guardians` links a login (the guardian) to a child's student record (no login of its own). `my_student_ids()` = own record + children, so every existing "own data" policy (attendance, payments, enrollments, profiles, submissions) extends to the children without new policies.
- Children are requested with `request_child()` (only students of that school; max 5 pending; RUT checked) and created only when the school's CEO/admin approves (`decide_child_request()`, audited).
- Acting for a child goes through functions that take the student id and check it against `my_student_ids()`: `check_in_for` (stamps `attendance.marked_by`), `undo_check_in_for`, `update_my_student`, `save_my_public_profile`, `student_progress`. The child's public profile starts unpublished.
- Hand-over: `create_student_claim()` (guardian only) returns a 12-character one-time code valid 7 days; only its SHA-256 is stored. The sign-up page claims it through the `account-signup` Edge Function (service role, 10 attempts/hour per IP, code validated before any account is created); a signed-in user can claim with `claim_student()`. Claiming links the record to the new login, ends the guardian link and is audited; attendance/XP/payments stay. The student-account guard trigger lets exactly that record through via a transaction-local marker.

## Discount codes (2026-11-21)
- `discount_codes` is readable and writable only by the school's admins/CEO (RLS). Students never read it, so codes can't be listed or enumerated.
- Redeeming goes only through `redeem_discount(payment, code)` (the payment's student, their guardian, or a school member) and `redeem_discount_enrollment(enrollment, code)` (school members). Both are rate limited to 10 tries per hour per user (`rate_limit_hit`), and errors are returned rather than raised, so failed tries still count.
- The checks run in the database with the code row locked: active, validity dates, uses left, one use per student, plan restriction, and the payment must be pending with no transfer in review.
- The discount is snapshotted on the payment (`discount_amount`, `discount_code`) and, for permanent codes, on the enrollment (`discount_percent`/`discount_fixed`). Editing a code later never changes past payments.
- Guard triggers block any direct write to the discount columns, by anyone, including admins. Only the RPCs can write them, using a transaction-local marker (`mcrm.discount`).
- New plan payments of a discounted enrollment get the discount from a trigger. A 100 % discount leaves a $0 payment already marked paid.
- Removing a discount (`remove_discount`, `remove_enrollment_discount`) is for admins only and frees the use. Creating, editing, deleting, redeeming and removing are all in `audit_log`.
- Codes that were already used can't be deleted (FK restrict). Admins deactivate them instead.

## Martial arts, belts and achievements (2026-11-24)
- `art_templates` / `belt_templates` are the platform's original catalog: readable by signed-in users only, written only by migrations (no write grants).
- `add_school_art()` (admins/owner only) copies an art and its belts into the school's own `school_arts` / `school_belts`. Schools edit only their copy; RLS: members and the school's students read, admins write.
- `student_arts`: the team writes (teachers promote), the student and guardian read their own. Composite FKs keep the student, art and belt in the same school/art; the degree can't exceed the belt's maximum (trigger). Arts or belts in use can't be deleted.
- `achievements`: the team reads and manages them. Students and guardians only read their own, submit tournaments through `submit_achievement()` (rate limited to 10/hour per user, at most 5 pending) and withdraw pending ones with `withdraw_achievement()`. Graduations are written by an internal trigger. Milestones are computed by `student_milestones()`, an internal function with no grants, exposed through `student_achievements()`, which checks access.
- The public profile only shows approved achievements, and only when the student turns on "Logros" (`show_achievements`). Same rule as before: no RUT, contact, address or birth date.
- Since `20261126000002` the school's arts are also the disciplines of teachers, classes and plans (the old `specialties` catalog is no longer used). `teacher_arts`: members read, admins insert/delete (no update grant); `set_teacher_arts()` is security invoker (RLS applies), executable by `authenticated` only; composite FKs keep teacher, art, class and plan in the same school. `school_landing()` / `trial_availability()` only expose the art's name.

## Classes without attendance (2026-11-24)
- `class_sessions.not_held` ("no se realizó") is written only through `set_session_not_held()`. Any member of the school can call it, but not students, other schools or anon. It refuses future sessions, and every change is recorded in `audit_log`.

## Payment confirmation (2026-11-24)
- Students and guardians report a pending payment as paid ("Ya pagué") only through `submit_payment()`: transfer or cash. It checks that the payment is theirs and still pending, allows one open report per payment, and caps the reference at 120 characters. Transfer reports need the school's transfer data.
- `decide_payment_submission()` is open to the school's admins and owner, the same roles that can already mark payments paid under `payments_update`. "Usuario" members and students can't approve.
- Students and guardians contract or renew a plan only through `contract_plan()` (20 calls/hour per user): the student must be theirs (`my_student_ids()`), the plan active, non-trial and of the student's school. The price comes from the plan (or the enrollment's snapshot for a renewal), never from the caller. It creates an enrollment `pendiente` plus a pending plan payment; renewal opens only when 7 days or less remain. Students still cannot write `enrollments` or `payments` directly.
- The enrollment activates only when its payment becomes `pagado` (trigger `payments_activate_enrollment`, not executable by any role), so a student cannot activate a plan without the school confirming the payment. `withdraw_plan_contract()` drops only the caller's unpaid, unreported contract or renewal.
- When a payment becomes paid, `payments_close_submission()` (an internal trigger, with no grants) closes the student's pending report as approved. Status changes are already recorded in `audit_log` by `payments_audit`.

## Check-in by QR (2026-11-25)
- Each school has one code in `school_check_in_codes` (32 hex characters from `gen_random_uuid()`, 122 random bits). Only the school's CEO/admins/owner can read it (RLS). There are no write policies: `rotate_check_in_code()` (same roles) creates or replaces it, and every change goes to `audit_log`. Rotating makes the printed QR useless right away (a printed code can be photographed and shared).
- Scanning goes only through `qr_check_in(token, student)` (signed-in users, 30 calls/hour per user; anon has no grant). It checks the code, then uses only students of that school the caller can act for (`my_student_ids()`: their own record and children, MFA respected). A guardian with several people gets the list back and must choose; another student's id is refused.
- The class and date are never taken from the caller. The function finds today's class (Chile time) whose window, 1 hour before the start until the end, contains `now()`, using held sessions or the weekly schedule. The attendance is confirmed on the spot and marked `by_qr`, with the student as `marked_by`/`confirmed_by`. Scanning again doesn't duplicate it.
- The "only once the class has started" rule (`attendance_window`) still applies to every other path. Only `qr_check_in` opens the extra hour, through a transaction-local marker (`mcrm.qr_check_in`) that is cleared right after its insert.
- Location (2026-11-25, `20261125000002`): the school's coordinates (`schools.geo_lat/geo_lng/geo_address`) come from its own address, geocoded in the admin's browser through OpenStreetMap Nominatim (only the school's address is sent). They are written under the existing admin-only `schools` update policy, and cleared by a trigger when the address changes. The phone sends its position once per scan. `qr_check_in` confirms only within 150 m (`distance_m`, an internal function with no grants). Farther away, or without a location, the check-in becomes a pending request (`confirmed_at` null) that the team approves in Tareas or Asistencia. Only the rounded distance is stored (`attendance.qr_distance_m`), never the student's coordinates (Ley 21.719, data minimisation; the privacy policy says so). Coordinates can be faked: this stops casual misuse and sends doubtful cases to a human.
- Headers: `Permissions-Policy` now allows `geolocation=(self)` (still no camera, microphone, payment or usb). `connect-src` adds `https://nominatim.openstreetmap.org`.
- Manual fix (2026-11-25): when the geocoded point is wrong, the school's CEO/admins can move it on a map (Leaflet + OpenStreetMap tiles, `img-src` adds `https://tile.openstreetmap.org`). The point is saved with the current address under the same admin-only update policy, so the automatic lookup doesn't replace it; changing the address clears it as before.

- Since `20261126000003` the app check-in opens 1 hour before the class too (`class_open()`, used by the `attendance_window` trigger; executable by `authenticated` only). Self check-ins still wait for the team's approval. `xp_level()` / `xp_to_reach()` are pure math (no data access), granted to `authenticated`; `student_progress`, `student_public_profile` and `student_milestones` keep their previous grants.

## Paying the subscription (2026-11-26, `20261126000001`)
- The CEO pays Código Marcial like students pay their school: bank transfer to the platform's account, "Ya transferí", and the operator confirms it. Each period is a charge in `platform_invoices`. The customer can read only their own (RLS); nobody writes there directly. Every change goes through security-definer functions that check the caller:
  - **Customer:** `my_subscription`, `subscription_checkout`, `subscription_apply_code`, `subscription_report_transfer`. The caller must be an owner (`billing_owner_ok`: `owners` row plus `mfa_ok`). A suspended customer still passes, so they can pay to get back in.
  - **Operator:** `platform_invoices_list`, `platform_decide_invoice`, `platform_discount_uses`. They require `is_platform_operator()`, that is aal2.
- The plan, price and period come from `platform_plans`, never from the client. The amount is computed in the database. Only active paid plans can be bought.
- Approving a charge (`platform_finalize_invoice`, an internal function with no grants) sets the subscription active on that plan until the charge's period end and logs it in `subscription_events`. Rejecting it sends the charge back to "por pagar" with a reason.
- The platform's transfer data (`platform_settings`, one row) is readable and editable only by the operator under aal2. Customers see it only inside `my_subscription()`.
- The operator's discount codes (`platform_discount_codes`) work like the schools' codes:
  - Customers can't read the table, so codes can't be enumerated. They only try a code through `subscription_apply_code`, rate limited to 10 tries per hour per customer.
  - Each code can be used once per customer, with optional uses, dates and plan.
  - A "permanent" code is snapshotted on the subscription.
  - Redemptions (`platform_redemptions`) are visible only to the operator.
- New grants are explicit. `revoke … from public, anon` applies to every new function; the internal ones have no grants at all.

## Egresos (2026-11-27, migration 20261127000001)
- `expenses`, `expense_rules`, `teacher_pay`: RLS **admin-only, also for reading** (commissions and salaries are confidential; a `user` member sees nothing). Composite FKs keep teachers and rules inside the same school.
- Generated expenses: `rule_id`, `period`, `classes` and `auto` are set only by `sync_expenses` (the guard trigger resets them on API writes); they can be cancelled (`anulado`) but not deleted (delete policy requires `rule_id is null`), so the generator never recreates them.
- `sync_expenses(uuid)` / `expense_rules_month(uuid)`: security definer, check `has_school_role(admin)`, granted to `authenticated` only. `sync_all_expenses()` (nightly cron) and `teacher_classes_between()` are internal (revoked from every API role). Trigger functions revoked.
- Audit log: expense paid, cancelled, back to pending, amount changed after paid, deleted.
- Period paid (`period_from`/`period_to`, migration 20261127000003): both or neither, end ≥ start; a generated expense always covers its month (set by the guard).
- Tests: `scripts/db/expenses.check.mjs` (46 checks).

## Fotos de perfil (2026-11-27, migrations 20261127000004 / 20261127000005)
- Bucket `avatars` **privado** (2 MB, JPEG/PNG/WebP). Se muestran con URLs firmadas de 1 h; nunca enlaces públicos (muchos alumnos son menores).
- La app recorta y re-codifica cada foto (512 px JPEG) antes de subirla: se pierden los metadatos EXIF (cámara, GPS).
- Rutas por dueño, con nombre aleatorio: `<escuela>/students/<alumno>/…`, `<escuela>/teachers/<profesor>/…`, `users/<usuario>/…`. Restricciones CHECK impiden apuntar a la foto de otro o a un enlace externo.
- `avatar_access(path, write)` (security definer, solo `authenticated`) decide lectura/escritura en las políticas de storage: alumno → miembros de la escuela, el alumno y sus apoderados; profesor → miembros leen, admins escriben; cuenta → el usuario escribe, quienes comparten escuela leen.
- `set_my_student_photo(uuid, text)`: el alumno o su apoderado cambian la foto de su ficha (solo sus propios registros).
- `Permissions-Policy`: `camera=(self)` (antes `camera=()`) para tomar la foto con la webcam; solo páginas propias.
- Tests: `scripts/db/avatars.check.mjs` (28 checks).

## Lista de precios pública (2026-11-27, migration 20261127000006)
- `public_plans()`: security definer, ejecutable por `anon`. Devuelve solo planes activos de pago y solo columnas de una lista de precios (sin clientes ni conteos). La tabla `platform_plans` sigue cerrada para `anon`.
- `security.check.mjs` mantiene la lista blanca de RPC anónimas: book_trial, public_plans, school_landing, student_public_profile.

## Informed consents (2026-12-02)
- Each school edits its own documents (`consent_documents`: admins write, the school's team and students read, the landing reads active ones through `school_consent_documents(slug)`). Audiences: `prueba` (trial class), `alumno` (any student account), `menor` (also when the participant is under 18). New schools get four defaults (risk assumption + liability release, health declaration, guardian authorization, optional image release). Raising `version` (only by one) asks everyone to sign again.
- Signatures are append-only evidence: `consent_signatures` (signer name/RUT/relation, emergency contact, optional health notes, drawn signature PNG ≤ 300 KB, `signed_at`, IP via `request_ip()`, user agent — simple electronic signature, Ley 19.799) + `consent_items` (a snapshot of each document's title/body/version and whether it was accepted). Written only through `record_consent()` (internal, no grants) from `book_trial`, `record_signup_consent` (service role only), `request_child` and `sign_student_consent`; no client insert, update or delete.
- The database checks that every document sent is an active one of that school for that case at its current version, that every required one is accepted, and the age rule: under 18 the signer must be the mother, father or legal representative; an adult signs as titular (`consent_signatures_signer_matches_age`).
- Health notes are sensitive data (Ley 21.719): RLS lets only the school's admins/owner, the signer and the student (or guardian) read signatures; teachers (`user` role) do not.
- Abuse limits: trial bookings keep their IP rate limit; `sign_student_consent` allows 10 signatures per hour per account.

## Nube de la escuela (2026-12-07, migrations 20261207000001 / 20261207000002)
- Quién: solo admins y dueño de la escuela (y el CEO de plataforma) vía `has_school_role(…, admin)`. Profesores (`user`), alumnos, apoderados, `anon` y otras escuelas no ven ni cambian nada (RLS en `cloud_files`/`cloud_folders` y políticas de storage).
- Bucket `nube` **privado**: 5 MB por archivo, lista blanca de tipos (PDF, JPG/PNG/WebP, Word/Excel/PowerPoint antiguos y nuevos, OpenDocument, TXT, CSV; nunca HTML, SVG ni ejecutables). Sin política de update: no se sobrescriben objetos. Se abren con URLs firmadas de 60 s; las descargas van con `Content-Disposition: attachment` y el nombre visible.
- Ruta `<escuela>/<uuid>.<ext>` (nombre aleatorio, nunca el del usuario); `cloud_path_ok()` la valida. `cloud_object_access(path, mode)` decide `read`/`upload`/`delete`: subir solo bajo la cuota; borrar del bucket solo objetos sin fila (después de `cloud_delete_file`, o subidas rechazadas).
- Filas escritas solo por RPCs security definer: `cloud_register_file` lee el tamaño y tipo **reales** desde `storage.objects` (no los del cliente) y rechaza > 5 MB, tipos fuera de la lista y cuota excedida; `cloud_update_file` (nombre y carpeta, nada más), `cloud_delete_file` / `cloud_delete_folder` (auditados en `audit_log`), `cloud_save_folder` (único por escuela, nombres reservados, máx. 100), `cloud_usage`. Nombres: 1–120 (carpetas 1–60), sin `/`, `\` ni caracteres de control.
- Cuota por escuela: 200 MB por defecto; la sube solo la plataforma en `cloud_quotas` (sin grants para `authenticated`). Se cuenta desde `storage.objects` (incluye subidas aún sin registrar). Referencia: Supabase Free trae 1 GB de archivos y Pro 100 GB (+≈USD 0,021/GB).
- En el navegador, antes de subir: extensión en la lista blanca, tipo deducido de la extensión y primeros bytes que coinciden (OWASP File Upload).
- Consentimientos firmados: no se copian al bucket. La carpeta fija se arma desde `consent_signatures` (RLS existente: solo admins/dueño de la escuela, el firmante y el alumno) y cada PDF se genera en el navegador (`src/modules/nube/pdf.ts`, sin dependencias). No hay forma de renombrarlos, moverlos ni borrarlos.
- Tests: `scripts/db/cloud.check.mjs` (63 checks).

## Partial payments / abonos (2026-12-10, migration 20261210000001)
- `payments.paid_amount` = sum of the approved parts (`payment_submissions` with status `aprobada`). Only the DB writes it: `payments_paid_amount_guard` forces 0 on insert and refuses any change outside the parts trigger (`pg_trigger_depth() < 2`); check `0 ≤ paid_amount ≤ amount` (an admin cannot lower the amount below what was paid).
- `submit_payment(p_payment_id, p_method, p_reference, p_amount)` (security definer, `authenticated` only; replaces the 3-argument version): only the student's own payments (`my_student_ids()`), only pending, only transfer/cash, `0 < amount ≤ balance`, one review at a time.
- `register_payment_part(...)` (security definer, `authenticated` only): only the school's admins/owner (`has_school_role admin`), pending payments, transfer/cash, `0 < amount ≤ balance`, not while a student report is in review; audited as `payment_part`; row marked `by_school`.
- `decide_payment_submission` approves a part (re-checks the balance); the `payment_submissions_apply` trigger (security definer, no grants) updates `paid_amount` and pays the payment when the parts reach its amount, so paid_at, plan activation and the ✓/✓✓ logic stay in the existing triggers.
- Clients still cannot insert/update `payment_submissions` (no write policies). Check: `scripts/db/partial_payments.check.mjs`.

## Check-in questions (2026-12-09, migration 20261209000001)
- `check_in_questions`: read by the school's team (`is_school_member`), written only by owner/admins (`has_school_role(admin)` on insert/update/delete); school fixed after insert; at most 3 active per school (trigger with an advisory lock). Students never read the table: they get the active questions only through `my_check_in_questions()`.
- `check_in_answers`: no insert/update/delete for `authenticated` (revoked, and no RLS write policy). Read: the school's team, and the student or their guardian (`my_student_ids()`). One row per attendance (unique), deleted with it (a rejected attendance takes its answers along).
- `answer_check_in(attendance, answers)`: the attendance must belong to one of the caller's students; up to 7 days after the class; every active question answered (2–500 chars, trimmed); the questions' text is copied into the row so later edits don't rewrite what was answered.
- `review_check_in_answers(ids, approve)`: only the answers' school team; pending only; stamps who/when; rejections go to `audit_log` (`check_in_answers_rejected`).
- XP: `student_xp()` (internal, no grant) = 10 × confirmed classes + 10 × approved answers on confirmed classes; used by `student_progress`, `student_public_profile` and the "Nivel N" milestones. Nothing new for `anon`.

## Tienda (2026-12-11, migration 20261211000001)
- Catalog `shop_products` / `shop_variants`: admins/owner write (`has_school_role admin`); staff read all; students and guardians read only active products of their schools (`is_student_user`). No cost price is stored (purchase costs live in Egresos, admin-only).
- Orders `shop_orders` / `shop_order_items`: no client writes (insert/update/delete revoked). Read: staff of the school, or the student/guardian (`my_student_ids()`). Lines keep a snapshot (name, variant, unit price).
- `shop_place_order(p_student_id, p_items)` (security definer, `authenticated` only): students only for their own records/wards, staff for students of their school; ≤ 20 lines, 1–20 units; the DB prices every line (client prices are ignored) and reserves stock under row locks taken in a fixed order (no overselling, no deadlocks); creates a pending `payments` row of kind `tienda` (then submit/approve/parts/Recaudado work as for any payment). Students: ≤ 5 unpaid orders and `rate_limit_hit('shop_order', uid, 20/h)`.
- `shop_cancel_order` (students: own, nothing paid, nothing in review, not delivered; admins: no money paid unless refunded) returns undelivered stock and voids the pending payment (`fallido`). `shop_set_delivered` (staff of the school). `shop_restock` (admins; optional cost → `expenses` category `mercaderia`, paid or pending). All audited (`shop_order`, `shop_cancel`, `shop_deliver`, `shop_restock`).
- A payment linked to an order cannot be deleted (FK restrict): the order is cancelled instead.
- `payments_shop_sync` (migration 20261211000002, security definer trigger, no grants): marking a shop payment `fallido` from Contabilidad cancels its order (undelivered stock back, audited `shop_cancel`); a cancelled order's payment cannot be reopened (`pendiente`/`pagado`). Check: `scripts/db/shop_payment_sync.check.mjs`.
- Product photos: private `avatars` bucket at `<school>/products/<product>/…`; `avatar_access` lets staff and students of the school read and only admins write. Check: `scripts/db/shop.check.mjs`.

## Asistente con IA (2026-12-23, migration 20261223000001)
- Edge Function `assistant` (Claude Haiku 5.5 via the Messages API, own tool loop). The API key lives only in the Supabase secret `ANTHROPIC_API_KEY`; without it the function answers 503.
- Read-only in this stage: every tool is a SELECT run with the **caller's** Supabase client (their JWT), so RLS decides what the assistant can see. The role is resolved server-side (`has_school_role` / own student record / guardian ward), never taken from the request. Tools per role: staff (admin/ceo) money + students + attendance; teachers (`user`) no money; students only their own records (or a ward's, checked against `student_guardians`).
- Tool input is validated against a whitelist (unknown tools/fields rejected, enums, lengths, dates, `ir_a` routes per role). LIKE patterns are escaped.
- Data minimisation: tools never select RUT, address, birth date, medical notes or emergency contacts; email/phone only when explicitly asked (`con_contacto`, staff). The model gets ≤ 50 rows per tool; the UI tables come from the DB, not from model text. Answers are rendered as text (light markdown parsed to React nodes, never HTML). CSV export prefixes formula-like cells with `'`.
- Abuse limits: 2000 chars per message, `rate_limit_hit` 30/hour per user and 400/day per school, ≤ 6 tool rounds per question, ≤ 30 questions per conversation.
- `assistant_threads`: RLS, users read/delete only their own threads; inserts/updates only by the service role from the function (after checking user and school). `assistant_threads_gc()` (security definer, service_role only) deletes threads idle > 30 days. Check: `scripts/db/assistant.check.mjs`.
- Anthropic processes the question and the rows the tools return (API data is not used for training; standard 30-day retention). Disclosed in the privacy policy and in the Ayuda FAQ.

## Herramientas: temporizador y torneos (2026-12-29, migration 20261229000001)
- Tables `timer_routines` and `tournaments`, per school, for the school's team only: RLS select/insert with `is_school_member` (MFA and blocked-school checks included); students, other schools and `anon` read nothing (`revoke all … from anon`).
- Routines: update/delete by their creator or an owner/admin. Tournaments: update by the whole team (results are recorded at the mat), delete by the creator or an owner/admin.
- `tools_fixed_creator()` (trigger, not executable by any client role): `created_by` is always the caller on insert and never changes; `prevent_school_change` keeps the school fixed.
- Size and shape checks in the database: names 2–60 / 2–80 characters, `config`/`data` must be JSON objects, ≤ 16 KB per routine and ≤ 1 MB per tournament.
- A tournament keeps a snapshot of the students added to it (name, age, belt, weight, gender): the same audience that already reads the student's record. Guests exist only inside their tournament.
- Draws use `crypto.getRandomValues` (Fisher–Yates) on the client; no new RPCs or Edge Functions.
