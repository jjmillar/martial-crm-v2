import { formatRut } from '../lib/rut'
import { formatDate } from '../lib/dates'
import { ConsentHeader, DocumentBody } from './consent'
import {
  RELATION_LABEL, type ConsentDocument, type ConsentKind, type ConsentParticipant, type ConsentSchool, type SignedConsent,
} from './consentModel'

type Props = {
  school: ConsentSchool
  kind: ConsentKind
  minor: boolean
  /** Before signing (or to sign on paper): the documents that apply. */
  documents?: ConsentDocument[]
  participant?: ConsentParticipant
  /** A stored signature: the texts as they were accepted, who signed, the signature and the evidence. */
  signed?: SignedConsent
  /** Unsigned sheet to print: blank lines to sign on paper. */
  paper?: boolean
}

const when = (iso: string) => {
  const d = new Date(iso)
  return `${formatDate(iso.slice(0, 10))} a las ${d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}`
}

// The consent sheets with the school's logo: shown before signing, in the school's view and when printing.
export function ConsentSheet({ school, kind, minor, documents = [], participant, signed, paper }: Props) {
  const p = signed ? { name: signed.participant_name, rut: signed.participant_rut, birth: signed.participant_birth } : participant
  const docs = signed ? signed.items : documents.map((d) => ({ title: d.title, body: d.body, required: d.required, accepted: null as boolean | null }))
  return (
    <article className="consent-sheet">
      <ConsentHeader school={school} />
      <h2 className="consent-sheet__title">Consentimientos informados</h2>
      <p className="consent-sheet__meta">{kind === 'prueba' ? 'Clase de prueba' : 'Cuenta de alumno'}{minor ? ' · participante menor de edad' : ''}</p>
      {p && (
        <dl className="consent-sheet__who">
          <div><dt>Participante</dt><dd>{p.name}</dd></div>
          {p.rut && <div><dt>RUT</dt><dd>{formatRut(p.rut)}</dd></div>}
          {p.birth && <div><dt>Fecha de nacimiento</dt><dd>{formatDate(p.birth)}</dd></div>}
        </dl>
      )}
      {docs.map((d, i) => (
        <section key={i} className="consent-sheet__doc">
          <h3>
            {d.title}
            {!d.required && <span className="consent-sheet__opt"> (opcional)</span>}
            {d.accepted !== null && <span className={`tag${d.accepted ? ' tag--ok' : ''} consent-sheet__state`}>{d.accepted ? 'Aceptado' : 'No aceptado'}</span>}
          </h3>
          <div className="consent-sheet__body"><DocumentBody body={d.body} school={school.name} /></div>
        </section>
      ))}
      {signed ? (
        <section className="consent-sheet__sign" aria-label="Firma">
          <dl className="consent-sheet__who">
            <div><dt>Firma</dt><dd>{signed.signer_name}</dd></div>
            <div><dt>RUT</dt><dd>{formatRut(signed.signer_rut)}</dd></div>
            <div><dt>En calidad de</dt><dd>{RELATION_LABEL[signed.signer_relation]}</dd></div>
            <div><dt>Contacto de emergencia</dt><dd>{signed.emergency_name} · {signed.emergency_phone}</dd></div>
            <div className="consent-sheet__wide"><dt>Salud informada</dt><dd>{signed.health_notes || 'Nada que informar'}</dd></div>
          </dl>
          <img className="consent-sheet__signature" src={signed.signature} alt={`Firma de ${signed.signer_name}`} />
          <p className="consent-sheet__evidence">
            Firmado electrónicamente el {when(signed.signed_at)}{signed.ip ? ` desde la conexión ${signed.ip}` : ''} (firma electrónica simple, Ley 19.799).
          </p>
        </section>
      ) : paper ? <PaperSignLines /> : null}
    </article>
  )
}

/** Blank lines to sign on paper, after the documents. */
function PaperSignLines() {
  return (
    <section className="consent-sheet__blank" aria-label="Firma en papel">
      {['Nombre de quien firma', 'RUT', 'En calidad de (titular, madre, padre o representante legal)', 'Contacto y teléfono de emergencia', 'Salud a informar (opcional)', 'Fecha', 'Firma'].map((l) => (
        <div key={l} className="consent-sheet__line"><span>{l}</span></div>
      ))}
    </section>
  )
}
