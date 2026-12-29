import { supabase } from '../../../lib/supabase'
import type { Json } from '../../../lib/database.generated'
import { LIMITS, docTooBig, normalizeDoc, type RosterStudent, type TournamentDoc } from './doc'

// Tournaments (odd/tasks/herramientas.md S3): one row per tournament with the whole document in `data`. RLS: the school's
// team reads and edits; the creator or an owner/admin deletes.

export type TournamentRow = { id: string; name: string; held_on: string | null; created_by: string | null; updated_at: string; data: TournamentDoc }

export const tournamentsKey = (schoolId: string) => ['tournaments', schoolId] as const
export const rosterKey = (schoolId: string, artId: string | null) => ['tournament-roster', schoolId, artId] as const

export function nameError(name: string): string | null {
  const n = name.trim().length
  if (n < 2) return 'Ponle un nombre al torneo (al menos 2 letras).'
  if (n > LIMITS.name) return `El nombre tiene como máximo ${LIMITS.name} letras.`
  return null
}

export async function listTournaments(schoolId: string): Promise<TournamentRow[]> {
  const { data, error } = await supabase.from('tournaments').select('id, name, held_on, created_by, updated_at, data')
    .eq('school_id', schoolId).order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error('No se pudieron cargar los torneos.')
  return (data ?? []).map((r) => ({ ...r, data: normalizeDoc(r.data) })) as TournamentRow[]
}

export async function createTournament(schoolId: string, name: string, heldOn: string | null, doc: TournamentDoc): Promise<string> {
  const p = nameError(name)
  if (p) throw new Error(p)
  const { data, error } = await supabase.from('tournaments')
    .insert({ school_id: schoolId, name: name.trim(), held_on: heldOn || null, data: doc as unknown as NonNullable<Json> }).select('id').single()
  if (error || !data) throw new Error('No se pudo crear el torneo.')
  return data.id
}

export async function saveTournament(id: string, patch: { name: string; held_on: string | null; data: TournamentDoc }): Promise<void> {
  const p = nameError(patch.name)
  if (p) throw new Error(p)
  if (docTooBig(patch.data)) throw new Error('El torneo es demasiado grande para guardarlo. Divide las categorías en otro torneo.')
  const { data, error } = await supabase.from('tournaments')
    .update({ name: patch.name.trim(), held_on: patch.held_on || null, data: patch.data as unknown as NonNullable<Json> }).eq('id', id).select('id')
  if (error) throw new Error('No se pudo guardar el torneo. Revisa tu conexión.')
  if (!data?.length) throw new Error('Este torneo ya no existe o no tienes acceso.')
}

export async function deleteTournament(id: string): Promise<void> {
  const { data, error } = await supabase.from('tournaments').delete().eq('id', id).select('id')
  if (error) throw new Error('No se pudo eliminar el torneo.')
  if (!data?.length) throw new Error('Solo quien creó el torneo (o un administrador) puede eliminarlo.')
}

/** The school's active students for the participant search; with an art, each one's belt in that art. */
export async function listRoster(schoolId: string, artId: string | null): Promise<RosterStudent[]> {
  const { data, error } = await supabase.from('students').select('id, full_name, birth_date, weight_kg, gender, belt')
    .eq('school_id', schoolId).eq('active', true).order('full_name').limit(2000)
  if (error) throw new Error('No se pudieron cargar los alumnos.')
  const belts = new Map<string, { name: string; position: number }>()
  if (artId) {
    const r = await supabase.from('student_arts').select('student_id, belt:school_belts(name, position)').eq('school_id', schoolId).eq('art_id', artId)
    if (r.error) throw new Error('No se pudieron cargar los cinturones.')
    for (const row of (r.data ?? []) as unknown as { student_id: string; belt: { name: string; position: number } | null }[]) {
      if (row.belt) belts.set(row.student_id, row.belt)
    }
  }
  return (data ?? []).map((s) => {
    const b = belts.get(s.id)
    return {
      id: s.id, name: s.full_name ?? '', birthDate: s.birth_date, weight: s.weight_kg == null ? null : Number(s.weight_kg), gender: s.gender,
      belt: artId ? b?.name ?? null : s.belt, beltRank: b?.position ?? null,
    }
  })
}
