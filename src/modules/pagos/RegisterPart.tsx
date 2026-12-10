import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { formatCLP } from '../../lib/money'
import { Icon } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import { registerPart, type PayMethod } from '../pagar/api'
import { parsePart } from '../pagar/parts'

const METHODS: { id: PayMethod; label: string }[] = [
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'efectivo', label: 'Efectivo' },
]

/**
 * "Registrar abono": the school received part of a payment (transfer or cash) and records it, confirmed at once.
 * Opens in place over the payment (docs/ui-standards.md §6). Starts with the whole balance.
 */
export function RegisterPartDialog({ open, paymentId, balance, onClose, onDone }: {
  open: boolean; paymentId: string; balance: number; onClose: () => void; onDone: (message: string) => void
}) {
  return (
    <Modal open={open} onClose={onClose} labelledBy="rp-title">
      {open && <Form key={`${paymentId}-${balance}`} paymentId={paymentId} balance={balance} onClose={onClose} onDone={onDone} />}
    </Modal>
  )
}

function Form({ paymentId, balance, onClose, onDone }: { paymentId: string; balance: number; onClose: () => void; onDone: (m: string) => void }) {
  const [text, setText] = useState(formatCLP(balance))
  const [method, setMethod] = useState<PayMethod>('transferencia')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const part = parsePart(text, balance)
  const showErr = text.trim() !== '' && part.error

  const save = useMutation({
    mutationFn: () => registerPart(paymentId, part.amount!, method, note),
    onMutate: () => setError(null),
    onSuccess: () => {
      const rest = balance - part.amount!
      onDone(`Abono de ${formatCLP(part.amount)} registrado. ${rest > 0 ? `Falta ${formatCLP(rest)}.` : 'El pago quedó pagado.'}`)
    },
    onError: (e: Error) => setError(e.message),
  })
  const submit = (ev: FormEvent) => { ev.preventDefault(); if (part.amount) save.mutate() }

  return (
    <form className="sub-form" onSubmit={submit} noValidate>
      <div className="modal__head">
        <h2 className="modal__title" id="rp-title">Registrar abono</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <p className="hint rp-lead">Falta {formatCLP(balance)}. El abono queda confirmado al guardarlo; lo que falte sigue pendiente.</p>
      <div className="field">
        <label htmlFor="rp-amount">Monto del abono (CLP)</label>
        <input id="rp-amount" className="input" inputMode="numeric" autoComplete="off" value={text} aria-invalid={Boolean(showErr)} aria-describedby="rp-amount-hint"
          onChange={(e) => setText(e.target.value)} onBlur={() => { if (part.amount) setText(formatCLP(part.amount)) }} />
        <span id="rp-amount-hint" className={showErr ? 'field__error' : 'hint'}>{showErr ? part.error : `Entre $1 y ${formatCLP(balance)}.`}</span>
      </div>
      <div className="field">
        <span className="field__label" id="rp-method">Medio de pago</span>
        <div className="segmented" role="group" aria-labelledby="rp-method">
          {METHODS.map((m) => <button key={m.id} type="button" aria-pressed={method === m.id} onClick={() => setMethod(m.id)}>{m.label}</button>)}
        </div>
      </div>
      <div className="field">
        <label htmlFor="rp-note">Nota (opcional)</label>
        <input id="rp-note" className="input" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: transferencia del lunes, pagó en recepción" />
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={!part.amount || save.isPending}>
          {save.isPending ? 'Guardando…' : `Registrar abono${part.amount ? ` de ${formatCLP(part.amount)}` : ''}`}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
      </div>
    </form>
  )
}
