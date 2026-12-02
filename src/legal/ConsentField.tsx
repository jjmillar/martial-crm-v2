import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icon'
import { Modal } from '../ui/Modal'
import { ConsentForm } from './ConsentForm'
import { ConsentSheet } from './ConsentSheet'
import {
  RELATION_LABEL, consentNeeded, isMinor,
  type ConsentDocument, type ConsentInput, type ConsentKind, type ConsentParticipant, type ConsentSchool, type SignedConsent,
} from './consentModel'

type Props = {
  school: ConsentSchool
  kind: ConsentKind
  /** All the school's documents (the field keeps the ones for this case). */
  documents: ConsentDocument[]
  /** null until the form has the participant's name and birth date. */
  participant: ConsentParticipant | null
  value: ConsentInput | null
  onChange: (v: ConsentInput | null) => void
  /** Shown while the participant data is missing. */
  missing?: string
  /** Inside another <form> (sign-up, trial booking): the pop-up must not submit it. */
  isolate?: boolean
}

// The consent step of a form: a row with its state and a pop-up to read and sign. A change of the participant's
// name or birth date (minor ↔ adult) clears the signature so it is signed for the right person.
export function ConsentField({ school, kind, documents, participant, value, onChange, missing, isolate }: Props) {
  const [open, setOpen] = useState(false)
  const key = participant ? `${participant.name.trim()}|${participant.birth}` : ''
  const [signedFor, setSignedFor] = useState(key)
  useEffect(() => {
    if (value && key !== signedFor) onChange(null)
  }, [key, signedFor, value, onChange])

  const minor = participant ? isMinor(participant.birth) : false
  if (!consentNeeded(documents, kind, participant)) return null
  return (
    <div className={`consent-field${value ? ' is-signed' : ''}`}>
      <span className="consent-field__icon" aria-hidden="true"><Icon name={value ? 'check' : 'edit'} size={18} /></span>
      <span className="consent-field__main">
        <strong>Consentimiento informado</strong>
        <span className="hint">
          {value ? `Firmado por ${value.signer_name} (${RELATION_LABEL[value.signer_relation].split(' (')[0].toLowerCase()})`
            : !participant ? (missing ?? 'Completa los datos del participante para firmarlo.')
            : minor ? 'Es menor de edad: lo firma su madre, padre o representante legal.'
            : 'Obligatorio. Léelo y fírmalo antes de continuar.'}
        </span>
      </span>
      <button type="button" className={`btn${value ? ' btn--ghost' : ''}`} disabled={!participant} onClick={() => setOpen(true)}>
        {value ? 'Ver o firmar de nuevo' : 'Leer y firmar'}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="consent-h" wide isolate={isolate}>
        {participant && (
          <ConsentForm
            key={key}
            school={school} kind={kind} participant={participant} documents={documents} initial={value}
            onSigned={(v) => { setSignedFor(key); onChange(v); setOpen(false) }}
            onCancel={() => setOpen(false)}
          />
        )}
      </Modal>
    </div>
  )
}

type PrintProps = {
  school: ConsentSchool; kind: ConsentKind; minor: boolean; documents?: ConsentDocument[]; participant?: ConsentParticipant
  signed?: SignedConsent; label?: string; className?: string
}

/** Prints the consent sheets (or saves them as PDF from the print dialog) without leaving the page. */
export function PrintConsentButton({ label = 'Imprimir o guardar PDF', className = 'btn btn--ghost', ...sheet }: PrintProps) {
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    document.body.classList.add('is-printing-consent')
    const done = () => { document.body.classList.remove('is-printing-consent'); setPrinting(false) }
    window.addEventListener('afterprint', done, { once: true })
    // let the sheet (and the logo) render before the dialog opens
    const t = window.setTimeout(() => window.print(), 150)
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', done); document.body.classList.remove('is-printing-consent') }
  }, [printing])
  return (
    <>
      <button type="button" className={className} onClick={() => setPrinting(true)}><Icon name="share" size={16} /> {label}</button>
      {printing && createPortal(
        <div className="consent-print"><ConsentSheet {...sheet} paper={!sheet.signed} /></div>,
        document.body,
      )}
    </>
  )
}
