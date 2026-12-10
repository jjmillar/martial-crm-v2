Objective: partial payments (abonos). A payment can be paid in several parts, each one by transfer or in cash, until its balance reaches $0; then it is paid. Payment methods offered are only transfer and cash.
Branch: `pagos-parciales` (one commit per task, PR + Netlify deploy preview; DB push and merge only with the user's OK) · Test runner: `npm run test:db` + `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Abonos.** "quiero que agregues la opcion de pago parcial cuando alguien quiera pagar y paga cierto monto y despues paga otro". A pending payment keeps its amount; each confirmed part (abono) lowers its balance (`paid_amount`, computed by the DB from the approved parts). When the parts reach the amount, the payment becomes paid (paid_at, plan activation, ✓/✓✓ as today). Until then it stays pending with its balance.
- **S2 Student.** In "Pagar" the student pays the whole balance (default) or turns on "Pagar solo una parte" (toggle) and writes the amount (1 … balance). "Ya pagué $X" sends it for review as today; one review at a time per payment.
- **S3 School.** In the payment's detail the admins see the parts (date, method, amount, who) and "Registrar abono" (pop-up in place: amount, transfer/cash, optional note), confirmed directly. "Registrar pago" can also start with a part received. Reviews in Tareas show "Abono $X de $Y".
- **S4 Methods.** "que las opciones de pago sean transferencia y/o efectivo". New payments and parts: only Transferencia or Efectivo ("y/o": one payment can mix both through its parts). Old payments keep their label.
- **S5 Money is right.** Balance = amount − paid parts everywhere money is owed (Inicio, Contabilidad, Mis pagos, the portal, lists). "Recaudado" counts each part on the day it was confirmed, plus what a payment marked paid directly still lacked, on the day it was paid. Refunded payments don't count.
- **S6 Security.** `paid_amount` can only be written by the DB (guard trigger), never by a client; parts only through RPCs (student: own payments; admins: their school); amount ≤ balance; methods only transfer/cash; grants explicit; no anon.
- **S7 House rules.** impeccable craft-floor + screenshots (390/1440, light/dark); pop-ups in place; toggles not checkboxes; no tabs; no eyebrows.

## Tasks

- [x] **T1 DB.** Migration `20261210000001_partial_payments.sql`: `payments.paid_amount` (+ backfill, check ≤ amount, guard), `payment_submissions.by_school`, `submit_payment(p_payment_id, p_method, p_reference, p_amount)`, `decide_payment_submission` (approve = part), `register_payment_part` (admins), trigger approved part → paid_amount / paid. Test first: `scripts/db/partial_payments.check.mjs`.
  - Risk: high (money, RLS) → security check + advisors after push.
- [x] **T2 Student.** `pagar/api.ts` (balance, submit amount, parts) + Checkout "Pagar solo una parte". Unit tests first.
  - UI: impeccable (craft-floor)
- [x] **T3 School.** Payment detail parts + "Registrar abono" pop-up; Registrar pago with a first part; methods only transfer/cash; Aprobaciones label.
  - UI: impeccable (craft-floor)
- [x] **T4 Totals + docs.** Balance in Inicio/Contabilidad/Mis pagos/portal/lists; "Recaudado" by parts; help content; docs/security.md; QA screenshots.

## Log
- 2026-12-10 literal request: "quiero que agregues la opcion de pago parcial cuando alguien quiera pagar y paga cierto monto y desues paga otro. Además que las opciones de pago sean transferencia y/o efectivo."
- T1: partial_payments.check.mjs written first, RED observed (column "paid_amount" does not exist); then 39/39 GREEN. Full test:db 39 files green (payment_gateway, discounts, contract_plan unchanged).
- T2: parts.test.ts written first, RED observed (module ./parts missing); then 10/10 GREEN. Checkout: "¿Cuánto pagas ahora?" with the toggle "Pagar solo una parte", amount validated inline; summary shows the balance; PartsList (bar + parts). Types for the new columns/RPCs added by hand until the post-push regen.
- T3: RegisterPart.test.tsx written first, RED observed (module ./RegisterPart missing); then 5/5 GREEN. Payment detail: parts list + "Registrar abono" pop-up + "Confirmar pago completo (falta $X)"; Registrar pago: methods only Transferencia/Efectivo, state "Abono parcial" with the amount received; Tareas labels parts "Abono" with total and balance. vitest 150/150.
- T4: balance everywhere (Inicio, Contabilidad, Mis pagos, portal, payments list, CSV "Abonado"); "Recaudado" = collectedIn (parts by confirmation day + the rest of payments marked paid directly). Help steps + 2 FAQs; docs/security.md section. Mocked Playwright QA (scratchpad qa-abonos.mjs) 72/72 at 390/1440, light/dark, no console errors. Fixed after the shots: the "Tarjeta (próximamente)" option removed from Pagar (only transfer/cash), no "$0" while the part amount is invalid, dialog spacing like sibling dialogs (sub-form). Pending the user's OK: db push, types regen, advisors, merge.
- 2026-12-10 user OK ("sí, sube la migración y haz el merge"): `db push --include-all` applied 20261210000001 to production (20261209000001 from PR #9 placed temporarily, uncommitted). Types regenerated from production: identical to the hand-added ones (no diff). Advisors: only the expected "authenticated can execute SECURITY DEFINER" for submit_payment/register_payment_part; nothing for anon. Merged to main.
