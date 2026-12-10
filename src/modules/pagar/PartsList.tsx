import { useQuery } from '@tanstack/react-query'
import { formatCLP } from '../../lib/money'
import { formatDate, santiagoDate } from '../../lib/dates'
import { listParts, partsKey } from './api'
import { methodsOf } from './parts'

const how: Record<string, string> = { transferencia: 'Transferencia', efectivo: 'Efectivo', tarjeta: 'Tarjeta', otro: 'Otro' }

/**
 * The parts (abonos) of one payment: how much is paid of the total and each part (date, method, who, state). Shown to
 * the student in "Pagar" and to the school in the payment's detail. `staff` adds who registered it.
 */
export function PartsList({ paymentId, amount, paid, staff = false }: { paymentId: string; amount: number; paid: number; staff?: boolean }) {
  const q = useQuery({ queryKey: partsKey(paymentId), queryFn: () => listParts(paymentId) })
  const parts = (q.data ?? []).filter((s) => s.status !== 'rechazada' || !staff)
  const approved = parts.filter((s) => s.status === 'aprobada')
  const pct = amount > 0 ? Math.min(100, Math.round((paid / amount) * 100)) : 100
  const mix = methodsOf(approved)
  return (
    <section className="card parts" aria-labelledby={`parts-${paymentId}`}>
      <div className="parts__head">
        <h2 id={`parts-${paymentId}`}>Abonos</h2>
        <span className="parts__sum"><b>{formatCLP(paid)}</b> de {formatCLP(amount)}</span>
      </div>
      <div className="parts__bar" role="progressbar" aria-label="Pagado" aria-valuemin={0} aria-valuemax={amount} aria-valuenow={paid} aria-valuetext={`${formatCLP(paid)} de ${formatCLP(amount)}`}>
        <span style={{ inlineSize: `${pct}%` }} />
      </div>
      <p className="hint">{paid >= amount ? 'Pagado completo' : `Falta ${formatCLP(amount - paid)}`}{mix ? ` · ${mix}` : ''}</p>
      {q.isLoading ? <p className="hint">Cargando…</p> : parts.length > 0 && (
        <ul className="parts__list">
          {parts.map((s) => (
            <li key={s.id} className="parts__row">
              <span className="parts__main">
                <strong>{how[s.method] ?? s.method}</strong>
                <span className="hint">
                  {[formatDate(santiagoDate(s.decided_at ?? s.created_at)), staff ? (s.by_school ? 'Registrado por la escuela' : 'Avisado por el alumno') : s.by_school ? 'Registrado por tu escuela' : null, s.reference]
                    .filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="parts__side">
                <b className="pay-amount">{formatCLP(s.amount)}</b>
                {s.status === 'pendiente' && <span className="tag tag--review">Por confirmar</span>}
                {s.status === 'rechazada' && <span className="tag tag--pay-fallido">Rechazado</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
