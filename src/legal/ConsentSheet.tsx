import { formatRut } from '../lib/rut'
import { formatDate } from '../lib/dates'
import { ConsentHeader, ConsentText } from './consent'
import {
  CONSENT_TITLE, CONSENT_VERSION, RELATION_LABEL,
  type ConsentKind, type ConsentParticipant, type ConsentSchool, type SignedConsent,
} from './consentModel'

type Props = {
  school: ConsentSchool
  kind: ConsentKind
  minor: boolean
  arts?: string[]
  participant?: ConsentParticipant
  /** A stored consent: shows who signed, the signature and the evidence. Without it the sheet has blank lines to sign on paper. */
  signed?: SignedConsent
}

const when = (iso: string) => {
  const d = new Date(iso)
  return `${formatDate(iso.slice(0, 10))} a las ${d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}`
}

// One consent sheet with the school's logo: shown before signing, in the school's view and when printing.
export function ConsentSheet({ school, kind, minor, arts, participant, signed }: Props) {
  const p = signed ? { name: signed.participant_name, rut: signed.participant_rut, birth: signed.participant_birth } : participant
  return (
    <article className="consent-sheet">
      <ConsentHeader school={school} />
      <h2 className="consent-sheet__title">{CONSENT_TITLE}</h2>
      <p className="consent-sheet__meta">{kind === 'prueba' ? 'Clase de prueba' : 'Alumno'} · versión {signed?.version ?? CONSENT_VERSION}</p>
      {p && (
        <dl className="consent-sheet__who">
          <div><dt>Participante</dt><dd>{p.name}</dd></div>
          {p.rut && <div><dt>RUT</dt><dd>{formatRut(p.rut)}</dd></div>}
          {p.birth && <div><dt>Fecha de nacimiento</dt><dd>{formatDate(p.birth)}{minor ? ' · menor de edad' : ''}</dd></div>}
        </dl>
      )}
      <div className="consent-sheet__body">
        <ConsentText school={school} kind={kind} minor={minor} arts={arts} version={signed?.version} />
      </div>
      {signed ? (
        <section className="consent-sheet__sign" aria-label="Firma">
          <dl className="consent-sheet__who">
            <div><dt>Firma</dt><dd>{signed.signer_name}</dd></div>
            <div><dt>RUT</dt><dd>{formatRut(signed.signer_rut)}</dd></div>
            <div><dt>En calidad de</dt><dd>{RELATION_LABEL[signed.signer_relation]}</dd></div>
            <div><dt>Contacto de emergencia</dt><dd>{signed.emergency_name} · {signed.emergency_phone}</dd></div>
            <div className="consent-sheet__wide"><dt>Salud informada</dt><dd>{signed.health_notes || 'Nada que informar'}</dd></div>
            <div className="consent-sheet__wide"><dt>Uso de imagen</dt><dd>{signed.image_ok ? 'Autoriza publicar fotos y videos de las clases' : 'No autoriza'}</dd></div>
          </dl>
          <img className="consent-sheet__signature" src={signed.signature} alt={`Firma de ${signed.signer_name}`} />
          <p className="consent-sheet__evidence">
            Firmado electrónicamente el {when(signed.signed_at)}{signed.ip ? ` desde la conexión ${signed.ip}` : ''} (firma electrónica simple, Ley 19.799).
          </p>
        </section>
      ) : (
        <section className="consent-sheet__blank" aria-label="Firma en papel">
          {['Nombre de quien firma', 'RUT', 'En calidad de (titular, madre, padre o representante legal)', 'Contacto y teléfono de emergencia', 'Salud a informar (opcional)', 'Autoriza uso de imagen (sí / no)', 'Fecha', 'Firma'].map((l) => (
            <div key={l} className="consent-sheet__line"><span>{l}</span></div>
          ))}
        </section>
      )}
    </article>
  )
}
