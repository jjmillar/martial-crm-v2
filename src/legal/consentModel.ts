import { yearsSince, todayIso } from '../lib/dates'

// Informed consents (odd/tasks/consentimientos.md). Each school keeps its own documents (Ajustes → Consentimientos
// informados) and chooses who must sign each one: the trial class, any student account, and minors (signed by a
// parent or legal representative). The database checks the documents and their versions; a signature keeps a copy
// of the exact text accepted.

export type ConsentAudience = 'prueba' | 'alumno' | 'menor'
export type ConsentKind = 'prueba' | 'alumno'
export type Relation = 'titular' | 'madre' | 'padre' | 'representante'

export const AUDIENCE_LABEL: Record<ConsentAudience, string> = {
  prueba: 'Clase de prueba', alumno: 'Cuenta de alumno', menor: 'Menores de edad (firma el apoderado)',
}
export const RELATION_LABEL: Record<Relation, string> = {
  titular: 'Titular (el mismo participante)', madre: 'Madre', padre: 'Padre', representante: 'Representante legal',
}
export const GUARDIAN_RELATIONS: Relation[] = ['madre', 'padre', 'representante']

export type ConsentDocument = {
  id: string
  title: string
  body: string
  audiences: ConsentAudience[]
  required: boolean
  version: number
  position: number
  active?: boolean
}

/** Under 18 the documents are signed by a parent or legal representative. The database computes the same. */
export const isMinor = (birth: string | null | undefined, today = todayIso()) => {
  const y = yearsSince(birth ?? null, today)
  return y !== null && y >= 0 && y < 18
}

/** The documents to sign for a case: the trial class or a student account, plus the minors' ones if under 18. */
export function docsFor(docs: ConsentDocument[], kind: ConsentKind, minor: boolean): ConsentDocument[] {
  return docs
    .filter((d) => d.active !== false && (d.audiences.includes(kind) || (minor && d.audiences.includes('menor'))))
    .sort((a, b) => a.position - b.position)
}

/** Whether a case has something to sign (the school may ask nothing, e.g. for trial classes). Without the
 *  participant's data yet, a case that would need a signature for a minor counts as needing one. */
export const consentNeeded = (documents: ConsentDocument[], kind: ConsentKind, participant: ConsentParticipant | null) =>
  docsFor(documents, kind, participant ? isMinor(participant.birth) : true).length > 0

/** {escuela} in a document is the school's name. */
export const fillSchool = (text: string, school: string) => text.split('{escuela}').join(school)

export type ConsentSchool = { name: string; logo_url: string | null; address?: string | null; city?: string | null }
export type ConsentParticipant = { name: string; rut?: string | null; birth: string }

/** What is sent to the database (book_trial / account-signup / request_child / sign_student_consent). */
export type ConsentInput = {
  signer_name: string
  signer_rut: string
  signer_relation: Relation
  emergency_name: string
  emergency_phone: string
  health_notes: string | null
  signature: string
  documents: { id: string; version: number; accepted: boolean }[]
  /** Trial class only: the participant has no record yet. */
  participant_birth?: string
}

export type SignedItem = { title: string; body: string; version: number; required: boolean; accepted: boolean }
/** A stored signature (public.consent_signatures + its consent_items) as read by the school or the signer. */
export type SignedConsent = {
  id: string
  kind: ConsentKind
  participant_name: string
  participant_rut: string | null
  participant_birth: string
  minor: boolean
  signer_name: string
  signer_rut: string
  signer_relation: Relation
  emergency_name: string
  emergency_phone: string
  health_notes: string | null
  signature: string
  signed_at: string
  ip: string | null
  items: SignedItem[]
}
