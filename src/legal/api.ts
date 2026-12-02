import { supabase } from '../lib/supabase'
import type { ConsentInput, SignedConsent } from './consentModel'

// Informed consents (odd/tasks/consentimientos.md). Reads go through RLS: the school's admins, the signer and the
// student (or their guardian). Writes only through the database functions.
const COLS = 'id, kind, version, participant_name, participant_rut, participant_birth, minor, signer_name, signer_rut, signer_relation, emergency_name, emergency_phone, health_notes, image_ok, signature, signed_at, ip'

export type ConsentStatus = { student_id: string; school_id: string; name: string; birth_date: string | null; minor: boolean; own: boolean; consent_id: string | null; version: string | null; signed_at: string | null }
export const consentStatusKey = ['my-consent-status'] as const
export const studentConsentKey = (studentId: string | undefined) => ['student-consent', studentId] as const
export const trialConsentKey = (trialId: string) => ['trial-consent', trialId] as const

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
    throw new Error('No se pudo guardar la firma. Revisa los datos e intenta de nuevo.')
  }
}

/** The latest consent of a student (school's admins, the student or their guardian). */
export async function latestStudentConsent(studentId: string): Promise<SignedConsent | null> {
  const { data, error } = await supabase.from('consents').select(COLS).eq('student_id', studentId).order('signed_at', { ascending: false }).limit(1)
  if (error) throw error
  return ((data ?? [])[0] as unknown as SignedConsent) ?? null
}

export async function trialConsent(trialId: string): Promise<SignedConsent | null> {
  const { data, error } = await supabase.from('consents').select(COLS).eq('trial_booking_id', trialId).limit(1)
  if (error) throw error
  return ((data ?? [])[0] as unknown as SignedConsent) ?? null
}
