import { supabase } from '../lib/supabase'
import type { ConsentAudience, ConsentDocument, ConsentInput, SignedConsent } from './consentModel'

// Informed consents (odd/tasks/consentimientos.md). Documents: the school's team reads them, admins write them;
// the landing reads them through school_consent_documents(). Signatures: read through RLS by the school's admins,
// the signer and the student (or guardian); written only by the database functions.
const DOC_COLS = 'id, title, body, audiences, required, version, position, active'
const SIG_COLS = 'id, kind, participant_name, participant_rut, participant_birth, minor, signer_name, signer_rut, signer_relation, emergency_name, emergency_phone, health_notes, signature, signed_at, ip, items:consent_items(title, body, version, required, accepted)'

export const docsKey = (schoolId: string | undefined) => ['consent-docs', schoolId] as const
export const publicDocsKey = (slug: string | undefined) => ['consent-docs-public', slug] as const
export const consentStatusKey = ['my-consent-status'] as const
export const studentConsentKey = (studentId: string | undefined) => ['student-consent', studentId] as const
export const trialConsentKey = (trialId: string) => ['trial-consent', trialId] as const

export async function listConsentDocuments(schoolId: string): Promise<ConsentDocument[]> {
  const { data, error } = await supabase.from('consent_documents').select(DOC_COLS).eq('school_id', schoolId).order('position').order('created_at')
  if (error) throw error
  return (data ?? []) as unknown as ConsentDocument[]
}

export async function publicConsentDocuments(slug: string): Promise<ConsentDocument[]> {
  const { data, error } = await supabase.rpc('school_consent_documents', { p_slug: slug })
  if (error) throw error
  return (data ?? []) as unknown as ConsentDocument[]
}

export type DocumentInput = { title: string; body: string; audiences: ConsentAudience[]; required: boolean; active: boolean }
/** New or edited document. `resign` raises the version: everyone who signed it must sign it again. */
export async function saveConsentDocument(schoolId: string, doc: ConsentDocument | null, v: DocumentInput, resign = false, position = 0) {
  const { error } = doc
    ? await supabase.from('consent_documents').update({ ...v, ...(resign ? { version: doc.version + 1 } : {}) }).eq('id', doc.id)
    : await supabase.from('consent_documents').insert({ ...v, school_id: schoolId, position })
  if (error) throw new Error('No se pudo guardar el documento. Revisa el título y el texto.')
}

export async function deleteConsentDocument(id: string) {
  const { error } = await supabase.from('consent_documents').delete().eq('id', id)
  if (error) throw new Error('No se pudo borrar el documento.')
}

export type ConsentStatus = { student_id: string; school_id: string; name: string; birth_date: string | null; minor: boolean; own: boolean; missing: number; signed_at: string | null }

export async function myConsentStatus(): Promise<ConsentStatus[]> {
  const { data, error } = await supabase.rpc('my_consent_status')
  if (error) throw error
  return (data ?? []) as unknown as ConsentStatus[]
}

export async function signStudentConsent(studentId: string, consent: ConsentInput): Promise<void> {
  const { error } = await supabase.rpc('sign_student_consent', { p_student: studentId, p_consent: consent })
  if (error) {
    if (error.message.includes('rate limited')) throw new Error('Firmaste muchas veces seguidas. Espera un rato e intenta de nuevo.')
    if (error.message.includes('birth date')) throw new Error('Falta la fecha de nacimiento en la ficha. Complétala en Ajustes → Mi ficha.')
    if (error.message.includes('outdated')) throw new Error('La escuela acaba de cambiar un documento. Cierra y vuelve a abrirlo para firmar la versión nueva.')
    throw new Error('No se pudo guardar la firma. Revisa los datos e intenta de nuevo.')
  }
}

/** The latest signature of a student, with the documents accepted (school's admins, the student or their guardian). */
export async function latestStudentConsent(studentId: string): Promise<SignedConsent | null> {
  const { data, error } = await supabase.from('consent_signatures').select(SIG_COLS).eq('student_id', studentId).order('signed_at', { ascending: false }).limit(1)
  if (error) throw error
  return ((data ?? [])[0] as unknown as SignedConsent) ?? null
}

export async function trialConsent(trialId: string): Promise<SignedConsent | null> {
  const { data, error } = await supabase.from('consent_signatures').select(SIG_COLS).eq('trial_booking_id', trialId).limit(1)
  if (error) throw error
  return ((data ?? [])[0] as unknown as SignedConsent) ?? null
}
