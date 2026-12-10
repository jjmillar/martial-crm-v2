import { formatCLP, parseCLP } from '../../lib/money'
import { santiagoDate } from '../../lib/dates'

// Partial payments (abonos): a pending payment is paid in parts, each by transfer or in cash. The DB keeps
// payments.paid_amount = the approved parts; once they reach the amount the payment is paid.

type Owed = { amount: number; paid_amount?: number | null; status: string }

/** What is still owed: amount − approved parts while pending; 0 once paid (also marked paid directly) or closed. */
export const balanceOf = (p: Owed) => (p.status === 'pendiente' ? Math.max(0, p.amount - (p.paid_amount ?? 0)) : 0)

/** A part typed by a person: whole pesos between $1 and the balance. */
export function parsePart(input: string, balance: number): { amount?: number; error?: string } {
  const n = parseCLP(input)
  if (n === null) return { error: 'Escribe el monto.' }
  if (Number.isNaN(n)) return { error: 'Usa pesos enteros, por ejemplo $10.000.' }
  if (n <= 0) return { error: 'El monto debe ser mayor a $0.' }
  if (n > balance) return { error: `No puede superar el saldo de ${formatCLP(balance)}.` }
  return { amount: n }
}

type PaidRow = { id: string; amount: number; paid_amount?: number | null; status: string; paid_at: string | null }
type PartRow = { payment_id: string; amount: number; status: string; decided_at: string | null }

/**
 * Money that came in during a month (YYYY-MM, Santiago): each approved part on the day it was confirmed, plus what a
 * payment marked paid directly still lacked, on the day it was paid. Refunded payments don't count.
 */
export function collectedIn(month: string, pays: PaidRow[], parts: PartRow[]): { total: number; count: number } {
  const byId = new Map(pays.map((p) => [p.id, p]))
  const hit = new Set<string>()
  let total = 0
  for (const s of parts) {
    const p = byId.get(s.payment_id)
    if (!p || p.status === 'reembolsado' || s.status !== 'aprobada' || !s.decided_at) continue
    if (santiagoDate(s.decided_at).slice(0, 7) !== month) continue
    total += s.amount
    hit.add(p.id)
  }
  for (const p of pays) {
    if (p.status !== 'pagado' || !p.paid_at || santiagoDate(p.paid_at).slice(0, 7) !== month) continue
    const rest = p.amount - (p.paid_amount ?? 0)
    if (rest > 0) { total += rest; hit.add(p.id) }
  }
  return { total, count: hit.size }
}

const label: Record<string, string> = { transferencia: 'transferencia', efectivo: 'efectivo', tarjeta: 'tarjeta', otro: 'otro' }

/** "Transferencia y efectivo" for a payment paid with both. */
export function methodsOf(parts: { method: string }[]): string | null {
  const ms = [...new Set(parts.map((p) => label[p.method] ?? p.method))]
  if (!ms.length) return null
  const text = ms.length === 1 ? ms[0] : `${ms.slice(0, -1).join(', ')} y ${ms[ms.length - 1]}`
  return text.charAt(0).toUpperCase() + text.slice(1)
}
