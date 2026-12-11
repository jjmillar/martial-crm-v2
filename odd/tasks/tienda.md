# Tienda

Objective: the school sells products (gis, rashguards, cinturones, bebidas…) from the CRM, and students see the catalog in their portal and buy from it. Every sale is a normal payment (transfer and/or cash, abonos, review in Tareas), so it counts in "Recaudado" and Contabilidad like any income; stock purchases are expenses (Egresos → "Mercadería").
Branch: `tienda` (one commit per task, PR + Netlify deploy preview; DB push and merge only with the user's OK) · Test runner: `npm run test:db` + `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Catalog.** "crear una tienda para vender en el crm". Admins create products: photo, name, description, price, active, and one or more variants (talla/color/sabor) each with its own stock (or "sin control de stock"). Students only see active products with stock state (Quedan N / Agotado); never costs.
- **S2 Student buys.** "que el catalogo para comprar les salga en la pagina de los alumnos". New menu "Tienda" for students (and guardians, for their children): catalog, cart, "Comprar $X" → an order + a pending payment of kind "tienda"; the usual "Pagar" pop-up opens (transfer/cash, abonos). "Mis pedidos": state (Por pagar / Pagado / Entregado / Cancelado), Pagar, Cancelar while nothing is paid.
- **S3 School sells.** "Tienda" menu for staff: month summary, Pedidos (por entregar / por pagar / todos; Entregar, Cancelar), "Nueva venta" pop-up (student + items, optionally paid now in cash/transfer), Productos (Nuevo, Editar, Reponer stock). Pop-ups in place.
- **S4 Stock.** Ordering reserves stock atomically (no overselling); cancelling an undelivered order returns it. Price is the DB's (never the client's). Limits: ≤ 20 lines, ≤ 20 units per line; a student has at most 5 unpaid orders.
- **S5 Money is right.** "que esté correctamente conectado con los ingresos y egresos de la escuela". Sales = payments (kind `tienda`): Recaudado, Por cobrar, Historial, Mis pagos, CSV, Tareas all include them as they are. "Reponer stock" can register the purchase as an expense (category Mercadería, paid or pending). The Tienda summary shows ventas del mes, por cobrar, compras de mercadería and the result (ventas − compras).
- **S6 Security.** Products/variants: admins write, staff read, students read only active ones of their schools. Orders only through definer RPCs (student: own records/wards; staff: their school), price and stock computed in the DB, rate limit; every new function with explicit grants, nothing for anon; audit of sales, cancellations, deliveries and restocks. Product photos in the private avatars bucket (`<school>/products/<id>/…`), read by members and students of the school, written by admins.
- **S7 House rules.** impeccable craft-floor + screenshots (390/1440, light/dark, empty states); pop-ups in place; toggles not checkboxes; no tabs; no eyebrows.

## Tasks

- [x] **T1 DB.** Migration `20261211000001_shop.sql`: payment_kind `tienda`, expense_category `mercaderia`, `shop_products`, `shop_variants`, `shop_orders`, `shop_order_items` + RLS, `shop_place_order`, `shop_cancel_order`, `shop_set_delivered`, `shop_restock`, product photos in `avatar_access`. Test first: `scripts/db/shop.check.mjs`.
  - Risk: high (money, stock, RLS) → security check + advisors after push.
- [x] **T2 Logic + API.** `src/modules/tienda/cart.ts` (cart lines, totals, stock limits, order state) + `api.ts`. Unit tests first.
- [x] **T3 Staff UI.** Tienda page: summary, Pedidos, Nueva venta, Productos (form with photo/variants), Reponer stock.
  - UI: impeccable (craft-floor)
- [x] **T4 Student UI.** Tienda for students: catalog, cart, Comprar → Pagar pop-up, Mis pedidos.
  - UI: impeccable (craft-floor)
- [x] **T5 Money + docs.** kind label "Tienda" everywhere, Mercadería in Egresos, help content, docs/security.md, mocked QA screenshots.

## Log
- 2026-12-11 literal request: "quiero agregar un apartado de "tienda". La idea es crear una tienda par avender en el crm y que el catalogo para comprar les salg en la pagina de los alumnos. Y que porsupuesto, esté correctamente conectado con los ingresos y egresos de la escuela y todo."
- Decisions taken (defaults, to confirm with the user): sales always to a student (payments need one); no cost price per product (margin = sales − stock purchases registered as Mercadería); stock reserved when ordering.
- T1: shop.check.mjs written first, RED observed (relation shop_products does not exist); then 75/75 GREEN after fixing two SQL errors (WITH ORDINALITY + column list; array append precedence). Full test:db 41 files green.
- T2: cart.test.ts written first, RED observed (module ./cart missing); then 10/10 GREEN.
- T3+T4 (one commit: the route renders both views): staff page and student shop. StudentShop.test.tsx was written after the component (not RED-first), 6/6 GREEN. Mocked Playwright QA (scratchpad qa-tienda.mjs) 66/66 at 390/1440, light/dark, empty states, no console errors. Fixed after looking at the shots: result shown as "−$65.000" (was "$-65.000"); the Entregado switch moves at once (optimistic, reverts on error); product photo flush with the card (card padding won); mobile rows of Mis pedidos and Productos no longer squeezed; Reponer stock hint no longer swaps with the toggle. The Next dev "1 Issue" badge also shows on /login, so it predates this work.
- T5: kind label "Tienda", category "Mercadería (tienda)", deleting a shop payment explains to cancel the order instead; help tutorials (school + student) and 2 FAQs; docs/security.md section. vitest 166/166, typecheck clean, lint 0 errors (same 7 old warnings), build OK. Pending the user's OK: db push, types regen, advisors, merge.
- 2026-12-11 user OK ("sube todos los pr pendientes y has una auditoría"): merged with #9 and #7 on an integration branch (conflicts only in ayuda/content.ts and docs/security.md: both sides kept). Combined: test:db 41 files green, vitest 198/198, typecheck clean, lint 0 errors, build OK. Production types before the push = main's types (no drift). `db push` applied 20261211000001; types regenerated from production (relationships now typed); advisors: only the expected "authenticated can execute SECURITY DEFINER" for the 4 shop_* functions, nothing for anon.
- 2026-12-11 audit after merging #7/#9/#11: found that "Marcar fallido" on a shop payment in Contabilidad left the order active-looking-cancelled without returning stock, and "Volver a pendiente" could reopen the payment of a cancelled order. shop_payment_sync.check.mjs written first, RED observed (5/12); migration 20261211000002_shop_payment_sync.sql → 12/12 GREEN; shop 75/75 and partial_payments 39/39 unchanged. Contabilidad explains the refusal.
