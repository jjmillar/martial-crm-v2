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

- [ ] **T1 DB.** Migration `20261211000001_shop.sql`: payment_kind `tienda`, expense_category `mercaderia`, `shop_products`, `shop_variants`, `shop_orders`, `shop_order_items` + RLS, `shop_place_order`, `shop_cancel_order`, `shop_set_delivered`, `shop_restock`, product photos in `avatar_access`. Test first: `scripts/db/shop.check.mjs`.
  - Risk: high (money, stock, RLS) → security check + advisors after push.
- [ ] **T2 Logic + API.** `src/modules/tienda/cart.ts` (cart lines, totals, stock limits, order state) + `api.ts`. Unit tests first.
- [ ] **T3 Staff UI.** Tienda page: summary, Pedidos, Nueva venta, Productos (form with photo/variants), Reponer stock.
  - UI: impeccable (craft-floor)
- [ ] **T4 Student UI.** Tienda for students: catalog, cart, Comprar → Pagar pop-up, Mis pedidos.
  - UI: impeccable (craft-floor)
- [ ] **T5 Money + docs.** kind label "Tienda" everywhere, Mercadería in Egresos, help content, docs/security.md, mocked QA screenshots.

## Log
- 2026-12-11 literal request: "quiero agregar un apartado de "tienda". La idea es crear una tienda par avender en el crm y que el catalogo para comprar les salg en la pagina de los alumnos. Y que porsupuesto, esté correctamente conectado con los ingresos y egresos de la escuela y todo."
- Decisions taken (defaults, to confirm with the user): sales always to a student (payments need one); no cost price per product (margin = sales − stock purchases registered as Mercadería); stock reserved when ordering.
