import { describe, expect, it } from 'vitest'
import { addToCart, cartCount, cartLines, cartTotal, maxQty, orderState, setQty, shopStats, stockLabel, toItems, variantName } from './cart'

const gi = { id: 'p1', name: 'Gi blanco', price: 45000, active: true }
const agua = { id: 'p2', name: 'Agua', price: 1000, active: true }
const vA1 = { id: 'v1', product_id: 'p1', label: 'A1', stock: 3, active: true }
const vA2 = { id: 'v2', product_id: 'p1', label: 'A2', stock: 0, active: true }
const vAgua = { id: 'v3', product_id: 'p2', label: '', stock: null, active: true }
const catalog = { products: [gi, agua], variants: [vA1, vA2, vAgua] }

describe('stock', () => {
  it('says how much is left', () => {
    expect(stockLabel(null)).toBeNull()
    expect(stockLabel(0)).toBe('Agotado')
    expect(stockLabel(1)).toBe('Queda 1')
    expect(stockLabel(3)).toBe('Quedan 3')
    expect(stockLabel(12)).toBe('Disponible')
  })
  it('caps quantities at the stock and at 20', () => {
    expect(maxQty(vA1)).toBe(3)
    expect(maxQty(vA2)).toBe(0)
    expect(maxQty(vAgua)).toBe(20)
  })
  it('names a variant with its product', () => {
    expect(variantName(gi, vA1)).toBe('Gi blanco A1')
    expect(variantName(agua, vAgua)).toBe('Agua')
  })
})

describe('cart', () => {
  it('adds, merges and caps lines', () => {
    let c = addToCart({}, vA1, 2)
    c = addToCart(c, vA1, 5)
    expect(c).toEqual({ v1: 3 })
    expect(addToCart(c, vA2, 1)).toEqual({ v1: 3 }) // sold out: nothing added
    c = addToCart(c, vAgua, 25)
    expect(c.v3).toBe(20)
  })
  it('sets or removes a quantity', () => {
    const c = { v1: 2, v3: 1 }
    expect(setQty(c, vA1, 0)).toEqual({ v3: 1 })
    expect(setQty(c, vA1, 9)).toEqual({ v1: 3, v3: 1 })
  })
  it('totals with the catalog prices and counts units', () => {
    const c = { v1: 2, v3: 3 }
    expect(cartTotal(c, catalog)).toBe(93000)
    expect(cartCount(c)).toBe(5)
    expect(cartLines(c, catalog).map((l) => `${l.name} ×${l.qty} ${l.subtotal}`)).toEqual(['Gi blanco A1 ×2 90000', 'Agua ×3 3000'])
  })
  it('drops lines whose product disappeared or went inactive', () => {
    const c = { v1: 1, gone: 2 }
    expect(cartLines(c, catalog).length).toBe(1)
    expect(cartLines({ v1: 1 }, { products: [{ ...gi, active: false }], variants: [vA1] }).length).toBe(0)
  })
  it('turns the cart into RPC items', () => {
    expect(toItems({ v1: 2, v3: 1 })).toEqual([{ variant_id: 'v1', qty: 2 }, { variant_id: 'v3', qty: 1 }])
  })
})

describe('order state', () => {
  const pay = (status: string, amount = 10000, paid_amount = 0) => ({ status, amount, paid_amount })
  it('reads the order and its payment together', () => {
    expect(orderState({ status: 'cancelado', delivered_at: null }, pay('fallido'))).toMatchObject({ key: 'cancelado', label: 'Cancelado' })
    expect(orderState({ status: 'activo', delivered_at: null }, pay('pendiente'))).toMatchObject({ key: 'por_pagar', label: 'Por pagar' })
    expect(orderState({ status: 'activo', delivered_at: null }, pay('pendiente', 10000, 4000))).toMatchObject({ key: 'por_pagar', label: 'Abonado · falta $6.000' })
    expect(orderState({ status: 'activo', delivered_at: null }, pay('pagado'))).toMatchObject({ key: 'por_entregar', label: 'Pagado · por entregar' })
    expect(orderState({ status: 'activo', delivered_at: '2026-12-11T12:00:00Z' }, pay('pagado'))).toMatchObject({ key: 'entregado', label: 'Entregado' })
    expect(orderState({ status: 'activo', delivered_at: '2026-12-11T12:00:00Z' }, pay('pendiente'))).toMatchObject({ key: 'por_pagar', label: 'Entregado · por pagar' })
    expect(orderState({ status: 'activo', delivered_at: null }, pay('reembolsado'))).toMatchObject({ key: 'cancelado', label: 'Reembolsado' })
  })
})

describe('shop stats', () => {
  it('sums the month: sales collected, still owed, to deliver, purchases and result', () => {
    const payments = [
      { id: 'a', kind: 'tienda', amount: 45000, paid_amount: 0, status: 'pagado', paid_at: '2026-12-05T15:00:00Z' },
      { id: 'b', kind: 'tienda', amount: 20000, paid_amount: 5000, status: 'pendiente', paid_at: null },
      { id: 'c', kind: 'plan', amount: 30000, paid_amount: 0, status: 'pagado', paid_at: '2026-12-05T15:00:00Z' },
      { id: 'd', kind: 'tienda', amount: 9000, paid_amount: 0, status: 'pagado', paid_at: '2026-11-05T15:00:00Z' },
    ]
    const parts = [{ payment_id: 'b', amount: 5000, status: 'aprobada', decided_at: '2026-12-06T15:00:00Z' }]
    const orders = [
      { status: 'activo', delivered_at: null, payment_id: 'a' },
      { status: 'activo', delivered_at: null, payment_id: 'b' },
      { status: 'activo', delivered_at: '2026-11-06T15:00:00Z', payment_id: 'd' },
    ]
    const expenses = [
      { category: 'mercaderia', status: 'pagado', amount: 30000, date: '2026-12-02', paid_at: '2026-12-02T15:00:00Z' },
      { category: 'mercaderia', status: 'pendiente', amount: 10000, date: '2026-12-03', paid_at: null },
      { category: 'mercaderia', status: 'anulado', amount: 99999, date: '2026-12-03', paid_at: null },
      { category: 'arriendo', status: 'pagado', amount: 500000, date: '2026-12-01', paid_at: '2026-12-01T15:00:00Z' },
    ]
    expect(shopStats({ month: '2026-12', payments, parts, orders, expenses })).toEqual({
      sales: 50000, salesCount: 2, owed: 15000, owedCount: 1, toDeliver: 2, purchases: 40000, result: 10000,
    })
  })
})
