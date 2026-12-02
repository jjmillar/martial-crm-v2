import { useState, type FormEvent } from 'react'
import { Icon } from '../ui/Icon'
import { Toggle } from '../ui/Toggle'
import { formatRut, normalizeRut } from '../lib/rut'
import { ConsentSheet } from './ConsentSheet'
import { SignaturePad } from './SignaturePad'
import {
  CONSENT_VERSION, GUARDIAN_RELATIONS, isMinor,
  type ConsentInput, type ConsentKind, type ConsentParticipant, type ConsentSchool, type Relation,
} from './consentModel'

type Props = {
  school: ConsentSchool
  kind: ConsentKind
  participant: ConsentParticipant
  arts?: string[]
  /** Keeps what was typed if the pop-up is opened again. */
  initial?: ConsentInput | null
  onSigned: (v: ConsentInput) => void
  onCancel: () => void
}

const SHORT: Record<Relation, string> = { titular: 'Titular', madre: 'Madre', padre: 'Padre', representante: 'Representante legal' }

// Read and sign the informed consent, inside a pop-up of the form that needs it (trial class, sign-up, child).
// Nothing is sent from here: the parent form submits the consent together with its own data.
export function ConsentForm({ school, kind, participant, arts, initial, onSigned, onCancel }: Props) {
  const minor = isMinor(participant.birth)
  const [relation, setRelation] = useState<Relation | null>(initial?.signer_relation ?? (minor ? null : 'titular'))
  const [f, setF] = useState({
    name: initial?.signer_name ?? (minor ? '' : participant.name),
    rut: initial?.signer_rut ? formatRut(initial.signer_rut) : (minor ? '' : formatRut(participant.rut ?? '')),
    emName: initial?.emergency_name ?? '',
    emPhone: initial?.emergency_phone ?? '',
    health: initial?.health_notes ?? '',
  })
  const [imageOk, setImageOk] = useState(initial?.image_ok ?? false)
  const [accepted, setAccepted] = useState(false)
  const [signature, setSignature] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); setError(null) }

  function submit(e: FormEvent) {
    e.preventDefault()
    const rut = normalizeRut(f.rut)
    if (minor && !relation) return setError('Indica tu parentesco con el menor: madre, padre o representante legal.')
    if (f.name.trim().length < 3) return setError('Escribe el nombre completo de quien firma.')
    if (!rut) return setError('Escribe un RUT válido de quien firma. Ej: 12.345.678-5')
    if (minor && participant.rut && rut === normalizeRut(participant.rut)) return setError('Debe firmar un adulto responsable: el RUT de quien firma no puede ser el RUT del menor.')
    if (f.emName.trim().length < 2) return setError('Indica un contacto de emergencia.')
    if (f.emPhone.replace(/\D/g, '').length < 8) return setError('Escribe un teléfono de emergencia válido.')
    if (!accepted) return setError('Para firmar debes aceptar el consentimiento informado.')
    if (!signature) return setError('Dibuja o escribe tu firma.')
    onSigned({
      version: CONSENT_VERSION, accepted: true, signer_name: f.name.trim(), signer_rut: rut, signer_relation: relation!,
      emergency_name: f.emName.trim(), emergency_phone: f.emPhone.trim(), health_notes: f.health.trim() || null,
      image_ok: imageOk, signature, ...(kind === 'prueba' ? { participant_birth: participant.birth } : {}),
    })
  }

  return (
    <form className="consent-form" onSubmit={submit} noValidate>
      <div className="modal__head">
        <h2 id="consent-h">Consentimiento informado</h2>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <p className="hint consent-form__lead">
        {minor ? `${participant.name.split(' ')[0]} es menor de edad: firma su madre, padre o representante legal.` : 'Léelo con calma. Al final completas tus datos y firmas.'}
      </p>
      <div className="consent-doc" tabIndex={0} aria-label="Texto del consentimiento">
        <ConsentSheet school={school} kind={kind} minor={minor} arts={arts} participant={participant} />
      </div>

      <h3 className="consent-form__h">Quién firma</h3>
      {minor && (
        <div className="field">
          <span className="field__label" id="cf-rel">Parentesco con el menor</span>
          <div className="segmented segmented--wrap" role="group" aria-labelledby="cf-rel">
            {GUARDIAN_RELATIONS.map((r) => (
              <button key={r} type="button" aria-pressed={relation === r} onClick={() => { setRelation(r); setError(null) }}>{SHORT[r]}</button>
            ))}
          </div>
        </div>
      )}
      <div className="form-grid">
        <div className="field"><label htmlFor="cf-name">Nombre de quien firma</label><input id="cf-name" className="input" autoComplete="name" maxLength={160} value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="field"><label htmlFor="cf-rut">RUT de quien firma</label><input id="cf-rut" className="input" inputMode="text" placeholder="12.345.678-5" maxLength={14} value={f.rut} onChange={(e) => set('rut', e.target.value)} onBlur={() => { if (normalizeRut(f.rut)) set('rut', formatRut(f.rut)) }} /></div>
        <div className="field"><label htmlFor="cf-em">Contacto de emergencia</label><input id="cf-em" className="input" maxLength={120} placeholder="Nombre" value={f.emName} onChange={(e) => set('emName', e.target.value)} /></div>
        <div className="field"><label htmlFor="cf-emp">Teléfono de emergencia</label><input id="cf-emp" className="input" type="tel" autoComplete="tel" maxLength={30} placeholder="+56 9 1234 5678" value={f.emPhone} onChange={(e) => set('emPhone', e.target.value)} /></div>
        <div className="field field--wide">
          <label htmlFor="cf-health">Salud: condiciones, alergias o medicamentos que el instructor deba conocer (opcional)</label>
          <textarea id="cf-health" className="input" rows={2} maxLength={1000} value={f.health} onChange={(e) => set('health', e.target.value)} placeholder="Ej: asma, usa inhalador. Si no hay nada que informar, déjalo vacío." />
          <span className="hint">Es un dato sensible: solo lo ven los administradores de la escuela.</span>
        </div>
      </div>
      <Toggle checked={imageOk} onChange={setImageOk} label="Autorizo publicar fotos y videos de las clases" hint="Opcional. No cambia en nada la participación y se puede revocar cuando quieras." />
      <Toggle checked={accepted} onChange={(v) => { setAccepted(v); setError(null) }} label="Leí y acepto el consentimiento informado" hint={minor ? 'Declaro ser madre, padre o representante legal del menor y autorizo su participación.' : undefined} />
      <SignaturePad name={f.name} onChange={(s) => { setSignature(s); setError(null) }} />
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" className="btn">Firmar</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancelar</button>
      </div>
      <p className="hint consent-form__fine">Firma electrónica simple (Ley 19.799). Se guardan la fecha, la hora y la conexión desde donde firmas.</p>
    </form>
  )
}
