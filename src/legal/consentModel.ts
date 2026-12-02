import { yearsSince, todayIso } from '../lib/dates'

// Informed consent for practising martial arts at a school (odd/tasks/consentimientos.md).
// Standard text built on Chilean law: Código Civil (minors act through their parents or legal representative),
// Ley 19.712 del Deporte and Ley 21.605 (prevention of abuse, harassment and mistreatment in sport), Ley 21.430
// (children's rights: best interest, progressive autonomy, right to be heard), Ley 19.496 art. 16 (a clause cannot
// waive the provider's own liability), Ley 19.628/21.719 (personal data; health data is sensitive) and Ley 19.799
// (simple electronic signature). It is a standard model: each school should have it reviewed by its lawyer.
//
// Changing the text materially = new CONSENT_VERSION here AND in public.current_consent_version() (new migration).
// Signed consents keep the version they were signed with, so old versions must stay renderable.
export const CONSENT_VERSION = '2026-12-02'
export const CONSENT_TITLE = 'Consentimiento informado para la práctica de artes marciales'

export type ConsentKind = 'prueba' | 'alumno'
export type Relation = 'titular' | 'madre' | 'padre' | 'representante'
export const RELATION_LABEL: Record<Relation, string> = {
  titular: 'Titular (el mismo participante)', madre: 'Madre', padre: 'Padre', representante: 'Representante legal',
}
export const GUARDIAN_RELATIONS: Relation[] = ['madre', 'padre', 'representante']

/** Under 18 the consent is always signed by a parent or legal representative. The database computes the same. */
export const isMinor = (birth: string | null | undefined, today = todayIso()) => {
  const y = yearsSince(birth ?? null, today)
  return y !== null && y >= 0 && y < 18
}

export type ConsentSchool = { name: string; logo_url: string | null; address?: string | null; city?: string | null }
export type ConsentParticipant = { name: string; rut?: string | null; birth: string }

/** What is sent to the database (book_trial / account-signup / request_child / sign_student_consent). */
export type ConsentInput = {
  version: string
  accepted: true
  signer_name: string
  signer_rut: string
  signer_relation: Relation
  emergency_name: string
  emergency_phone: string
  health_notes: string | null
  image_ok: boolean
  signature: string
  /** Trial class only: the participant has no record yet. */
  participant_birth?: string
}

/** A stored consent (public.consents row) as read by the school or the signer. */
export type SignedConsent = Omit<ConsentInput, 'accepted' | 'participant_birth'> & {
  id: string
  kind: ConsentKind
  participant_name: string
  participant_rut: string | null
  participant_birth: string
  minor: boolean
  signed_at: string
  ip: string | null
}

