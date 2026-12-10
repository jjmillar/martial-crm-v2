import { describe, expect, it } from 'vitest'
import { balanceOf, collectedIn, methodsOf, parsePart } from './parts'

describe('balanceOf', () => {
  it('is the amount minus the parts while pending', () => {
    expect(balanceOf({ amount: 30000, paid_amount: 10000, status: 'pendiente' })).toBe(20000)
    expect(balanceOf({ amount: 30000, paid_amount: 0, status: 'pendiente' })).toBe(30000)
  })
  it('is 0 once paid (also when marked paid directly) or refunded', () => {
    expect(balanceOf({ amount: 30000, paid_amount: 10000, status: 'pagado' })).toBe(0)
    expect(balanceOf({ amount: 30000, paid_amount: 0, status: 'reembolsado' })).toBe(0)
  })
  it('tolerates rows without paid_amount', () => {
    expect(balanceOf({ amount: 5000, status: 'pendiente' })).toBe(5000)
  })
})

describe('parsePart', () => {
  it('accepts pesos between 1 and the balance', () => {
    expect(parsePart('$10.000', 30000)).toEqual({ amount: 10000 })
    expect(parsePart('30000', 30000)).toEqual({ amount: 30000 })
  })
  it('explains what is wrong', () => {
    expect(parsePart('', 30000).error).toMatch(/monto/i)
    expect(parsePart('abc', 30000).error).toMatch(/pesos/i)
    expect(parsePart('0', 30000).error).toMatch(/mayor a \$0/i)
    expect(parsePart('30.001', 30000).error).toBe('No puede superar el saldo de $30.000.')
  })
})

describe('collectedIn', () => {
  const month = '2026-12'
  it('counts each approved part on the day it was confirmed', () => {
    const pays = [{ id: 'a', amount: 30000, paid_amount: 15000, status: 'pendiente', paid_at: null }]
    const parts = [
      { payment_id: 'a', amount: 10000, status: 'aprobada', decided_at: '2026-11-28T15:00:00Z' },
      { payment_id: 'a', amount: 5000, status: 'aprobada', decided_at: '2026-12-02T15:00:00Z' },
      { payment_id: 'a', amount: 9000, status: 'pendiente', decided_at: null },
    ]
    expect(collectedIn(month, pays, parts)).toEqual({ total: 5000, count: 1 })
  })
  it('adds what a payment marked paid directly still lacked, on its paid day', () => {
    const pays = [
      { id: 'a', amount: 30000, paid_amount: 10000, status: 'pagado', paid_at: '2026-12-05T12:00:00Z' },
      { id: 'b', amount: 20000, paid_amount: 0, status: 'pagado', paid_at: '2026-12-06T12:00:00Z' },
      { id: 'c', amount: 20000, paid_amount: 20000, status: 'pagado', paid_at: '2026-12-06T12:00:00Z' },
    ]
    const parts = [
      { payment_id: 'a', amount: 10000, status: 'aprobada', decided_at: '2026-11-20T12:00:00Z' },
      { payment_id: 'c', amount: 20000, status: 'aprobada', decided_at: '2026-12-06T12:00:00Z' },
    ]
    expect(collectedIn(month, pays, parts)).toEqual({ total: 20000 + 20000 + 20000, count: 3 })
  })
  it('skips refunded payments and unknown parts', () => {
    const pays = [{ id: 'a', amount: 30000, paid_amount: 30000, status: 'reembolsado', paid_at: '2026-12-05T12:00:00Z' }]
    const parts = [
      { payment_id: 'a', amount: 30000, status: 'aprobada', decided_at: '2026-12-05T12:00:00Z' },
      { payment_id: 'zz', amount: 1000, status: 'aprobada', decided_at: '2026-12-05T12:00:00Z' },
    ]
    expect(collectedIn(month, pays, parts)).toEqual({ total: 0, count: 0 })
  })
  it('uses Santiago time for the month', () => {
    const pays = [{ id: 'a', amount: 1000, paid_amount: 0, status: 'pagado', paid_at: '2026-12-01T02:00:00Z' }] // Nov 30 in Santiago
    expect(collectedIn(month, pays, []).total).toBe(0)
  })
})

describe('methodsOf', () => {
  it('names the methods of the parts', () => {
    expect(methodsOf([{ method: 'transferencia' }, { method: 'efectivo' }, { method: 'transferencia' }])).toBe('Transferencia y efectivo')
    expect(methodsOf([{ method: 'efectivo' }])).toBe('Efectivo')
    expect(methodsOf([])).toBe(null)
  })
})
