import { formatCLP } from '../../lib/money'
import { collectedIn } from '../pagar/parts'

// Tienda: catalog helpers, the cart (variant id → units) and the order state. Prices and stock are always checked
// again by the DB when ordering (shop_place_order); here they only guide the person.

export const MAX_PER_LINE = 20

type Product = { id: string; name: string; price: number; active: boolean }
type Variant = { id: string; product_id: string; label: string; stock: number | null; active: boolean }
export type Catalog = { products: Product[]; variants: Variant[] }
export type Cart = Record<string, number>

/** null (no stock control) → nothing to say. */
export function stockLabel(stock: number | null): string | null {
  if (stock === null) return null
  if (stock <= 0) return 'Agotado'
  if (stock === 1) return 'Queda 1'
  if (stock <= 5) return `Quedan ${stock}`
  return 'Disponible'
}

export const maxQty = (v: Pick<Variant, 'stock'>) => (v.stock === null ? MAX_PER_LINE : Math.max(0, Math.min(MAX_PER_LINE, v.stock)))

export const variantName = (p: Pick<Product, 'name'>, v: Pick<Variant, 'label'>) => (v.label ? `${p.name} ${v.label}` : p.name)

export function addToCart(cart: Cart, v: Pick<Variant, 'id' | 'stock'>, qty = 1): Cart {
  return setQty(cart, v, (cart[v.id] ?? 0) + qty)
}

export function setQty(cart: Cart, v: Pick<Variant, 'id' | 'stock'>, qty: number): Cart {
  const n = Math.min(Math.max(0, Math.floor(qty)), maxQty(v))
  const next = { ...cart }
  if (n > 0) next[v.id] = n
  else delete next[v.id]
  return next
}

export type CartLine = { variantId: string; productId: string; name: string; price: number; qty: number; subtotal: number; max: number }

/** Lines still sellable (product and variant exist and are active), in the cart order. */
export function cartLines(cart: Cart, catalog: Catalog): CartLine[] {
  const products = new Map(catalog.products.map((p) => [p.id, p]))
  const variants = new Map(catalog.variants.map((v) => [v.id, v]))
  return Object.entries(cart).flatMap(([id, qty]) => {
    const v = variants.get(id)
    const p = v ? products.get(v.product_id) : undefined
    if (!v || !p || !v.active || !p.active || qty <= 0) return []
    return [{ variantId: id, productId: p.id, name: variantName(p, v), price: p.price, qty, subtotal: p.price * qty, max: maxQty(v) }]
  })
}

export const cartTotal = (cart: Cart, catalog: Catalog) => cartLines(cart, catalog).reduce((a, l) => a + l.subtotal, 0)
export const cartCount = (cart: Cart) => Object.values(cart).reduce((a, n) => a + n, 0)
export const toItems = (cart: Cart) => Object.entries(cart).filter(([, n]) => n > 0).map(([variant_id, qty]) => ({ variant_id, qty }))

// Orders -------------------------------------------------------------------------------------------------------------
type OrderLike = { status: string; delivered_at: string | null }
type PayLike = { status: string; amount: number; paid_amount?: number | null }
export type OrderKey = 'por_pagar' | 'por_entregar' | 'entregado' | 'cancelado'

/** What happens with an order, read together with its payment. */
export function orderState(o: OrderLike, p: PayLike | null | undefined): { key: OrderKey; label: string; tone: 'warn' | 'ok' | 'muted' | 'info' } {
  if (o.status === 'cancelado' || !p || p.status === 'fallido') return { key: 'cancelado', label: 'Cancelado', tone: 'muted' }
  if (p.status === 'reembolsado') return { key: 'cancelado', label: 'Reembolsado', tone: 'muted' }
  if (p.status === 'pagado') return o.delivered_at ? { key: 'entregado', label: 'Entregado', tone: 'ok' } : { key: 'por_entregar', label: 'Pagado · por entregar', tone: 'info' }
  if (o.delivered_at) return { key: 'por_pagar', label: 'Entregado · por pagar', tone: 'warn' }
  const paid = p.paid_amount ?? 0
  return { key: 'por_pagar', label: paid > 0 ? `Abonado · falta ${formatCLP(p.amount - paid)}` : 'Por pagar', tone: 'warn' }
}

type StatPay = { id: string; kind: string; amount: number; paid_amount?: number | null; status: string; paid_at: string | null }
type StatPart = { payment_id: string; amount: number; status: string; decided_at: string | null }
type StatOrder = { status: string; delivered_at: string | null; payment_id: string }
type StatExpense = { category: string; status: string; amount: number; date: string; paid_at: string | null }

/**
 * The shop's month (YYYY-MM, Santiago): sales = money that came in for shop payments (parts by the day they were
 * confirmed, like "Recaudado"); owed = what shop payments still lack; purchases = Mercadería expenses dated in the month
 * (paid or pending, not cancelled); result = sales − purchases.
 */
export function shopStats({ month, payments, parts, orders, expenses }: { month: string; payments: StatPay[]; parts: StatPart[]; orders: StatOrder[]; expenses: StatExpense[] }) {
  const shop = payments.filter((p) => p.kind === 'tienda')
  const ids = new Set(shop.map((p) => p.id))
  const { total: sales, count: salesCount } = collectedIn(month, shop, parts.filter((s) => ids.has(s.payment_id)))
  let owed = 0, owedCount = 0
  for (const p of shop) {
    if (p.status !== 'pendiente') continue
    owed += Math.max(0, p.amount - (p.paid_amount ?? 0)); owedCount++
  }
  const byId = new Map(shop.map((p) => [p.id, p]))
  const toDeliver = orders.filter((o) => {
    const p = byId.get(o.payment_id)
    return o.status === 'activo' && !o.delivered_at && p && (p.status === 'pendiente' || p.status === 'pagado')
  }).length
  const purchases = expenses
    .filter((e) => e.category === 'mercaderia' && e.status !== 'anulado' && e.date.slice(0, 7) === month)
    .reduce((a, e) => a + e.amount, 0)
  return { sales, salesCount, owed, owedCount, toDeliver, purchases, result: sales - purchases }
}

/** 'Gi blanco A1 ×2, Agua ×3' */
export const itemsText = (o: { items: { name: string; variant_label: string; qty: number }[] }) =>
  o.items.map((i) => `${i.name}${i.variant_label ? ` ${i.variant_label}` : ''} ×${i.qty}`).join(', ')
