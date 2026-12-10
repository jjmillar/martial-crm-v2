import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useSchool } from '../../lib/school'
import { todayIso } from '../../lib/dates'
import type { PaymentStatus } from '../../lib/database.types'
import { latestSubmissions, listApprovedParts, submissionsKey } from '../pagar/api'
import { balanceOf, collectedIn } from '../pagar/parts'
import { listPayments, paymentsKey, type PaymentRow } from './api'

export type PayFilter = PaymentStatus | 'todos'

/** The school's payments (shared by the Contabilidad summary and its sections; React Query dedupes). */
export function useSchoolPayments() {
  const { activeSchool, role } = useSchool()
  const schoolId = activeSchool?.id
  const isAdmin = role === 'admin' || role === 'ceo'
  // Admins: make sure due enrollment fees exist before listing (the daily job does the same; this is idempotent).
  const fees = useQuery({
    queryKey: ['enrollment-fees-run', schoolId],
    queryFn: async () => { const { error } = await supabase.rpc('generate_enrollment_fees', { p_school_id: schoolId! }); return !error },
    enabled: Boolean(schoolId) && isAdmin && Boolean(activeSchool?.enrollment_fee),
    staleTime: 10 * 60_000,
  })
  const feesReady = !isAdmin || !activeSchool?.enrollment_fee || fees.isFetched
  const q = useQuery({ queryKey: paymentsKey(schoolId), queryFn: () => listPayments(schoolId!), enabled: Boolean(schoolId) && feesReady })
  // Transfers students reported from the payment gateway, waiting for the CEO.
  const subs = useQuery({ queryKey: submissionsKey(`school:${schoolId}`), queryFn: () => latestSubmissions({ schoolId }), enabled: Boolean(schoolId) })
  // Parts (abonos) confirmed this month, for "Recaudado".
  const month = todayIso().slice(0, 7)
  const parts = useQuery({ queryKey: ['payment-parts-month', schoolId, month], queryFn: () => listApprovedParts(schoolId!, `${month}-01`), enabled: Boolean(schoolId) && isAdmin })
  return { q, subs, parts }
}

/** This month's collected total (parts count on the day they were confirmed) and what is still owed, for the summary. */
export function paymentStats(all: PaymentRow[], parts: Parameters<typeof collectedIn>[2] = []) {
  const got = collectedIn(todayIso().slice(0, 7), all, parts)
  const pending = all.filter((p) => p.status === 'pendiente')
  return {
    collected: got.total,
    collectedCount: got.count,
    pending: pending.reduce((a, p) => a + balanceOf(p), 0),
    pendingCount: pending.length,
  }
}
