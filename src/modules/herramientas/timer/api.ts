import { supabase } from '../../../lib/supabase'
import type { Json } from '../../../lib/database.generated'
import { routineError, type Routine } from './engine'

// Saved timer routines (odd/tasks/herramientas.md S2): per school, shared by the team. RLS: the team reads and creates;
// the creator or an owner/admin edits and deletes.

export type SavedRoutine = { id: string; name: string; created_by: string | null; config: Routine }

export const routinesKey = (schoolId: string) => ['timer-routines', schoolId] as const
export const NAME_MIN = 2
export const NAME_MAX = 60

export function nameError(name: string): string | null {
  const n = name.trim().length
  if (n < NAME_MIN) return 'Ponle un nombre a la rutina (al menos 2 letras).'
  if (n > NAME_MAX) return `El nombre tiene como máximo ${NAME_MAX} letras.`
  return null
}

/** Keeps only the routine's own fields (nothing else ends up in the database). */
export function cleanRoutine(r: Routine): Routine {
  return { prep: r.prep, rounds: r.rounds, rest: r.rest, blocks: r.blocks.map((b) => ({ name: b.name.trim(), seconds: b.seconds, kind: b.kind })) }
}

export async function listRoutines(schoolId: string): Promise<SavedRoutine[]> {
  const { data, error } = await supabase.from('timer_routines').select('id, name, created_by, config')
    .eq('school_id', schoolId).order('name').limit(500)
  if (error) throw new Error('No se pudieron cargar las rutinas.')
  // a row someone broke by hand is left out instead of breaking the timer
  return (data as unknown as SavedRoutine[]).filter((r) => r.config && routineError(r.config) === null)
}

function check(name: string, config: Routine) {
  const problem = nameError(name) ?? routineError(config)
  if (problem) throw new Error(problem)
}

export async function saveRoutine(schoolId: string, name: string, config: Routine): Promise<void> {
  check(name, config)
  const { error } = await supabase.from('timer_routines').insert({ school_id: schoolId, name: name.trim(), config: cleanRoutine(config) as unknown as NonNullable<Json> })
  if (error) throw new Error('No se pudo guardar la rutina.')
}

export async function updateRoutine(id: string, patch: { name: string; config: Routine }): Promise<void> {
  check(patch.name, patch.config)
  const { data, error } = await supabase.from('timer_routines').update({ name: patch.name.trim(), config: cleanRoutine(patch.config) as unknown as NonNullable<Json> })
    .eq('id', id).select('id')
  if (error) throw new Error('No se pudo guardar la rutina.')
  if (!data?.length) throw new Error('Solo quien creó la rutina (o un administrador) puede cambiarla.')
}

export async function deleteRoutine(id: string): Promise<void> {
  const { data, error } = await supabase.from('timer_routines').delete().eq('id', id).select('id')
  if (error) throw new Error('No se pudo eliminar la rutina.')
  if (!data?.length) throw new Error('Solo quien creó la rutina (o un administrador) puede eliminarla.')
}
