import { supabase } from '../../lib/supabase'

// Questions after the check-in (odd/tasks/preguntas-clase.md, migration 20261209000001): the school sets up to 3; the
// student answers them for a class marked in the last 7 days; the team approves → +10 XP for that class.

export const MAX_ACTIVE = 3
export const XP_PER_ANSWERS = 10
const ANSWER_MIN = 2
const ANSWER_MAX = 500
const QUESTION_MIN = 3
const QUESTION_MAX = 200
export { ANSWER_MAX, QUESTION_MAX }

export type Question = { id: string; prompt: string }
/** A marked class the student can still answer (from public.my_check_in_questions). */
export type Answerable = {
  attendance_id: string; school_id: string; student_id: string; student: string; class_id: string; class: string; date: string
  confirmed: boolean; questions: Question[]
}
export type AnswerStatus = 'pendiente' | 'aprobada' | 'rechazada'

// ---- Student -----------------------------------------------------------------------------------------------------------
export const answerableKey = ['check-in-questions'] as const
export async function myAnswerable(): Promise<Answerable[]> {
  const { data, error } = await supabase.rpc('my_check_in_questions')
  if (error) throw error
  return (data ?? []) as unknown as Answerable[]
}

/** null when every question has a 2–500 character answer. */
export function answersError(questions: Question[], values: Record<string, string>): string | null {
  const texts = questions.map((q) => (values[q.id] ?? '').trim())
  if (texts.some((t) => t.length < ANSWER_MIN)) return questions.length === 1 ? 'Responde la pregunta para enviar.' : `Responde las ${questions.length} preguntas para enviar.`
  if (texts.some((t) => t.length > ANSWER_MAX)) return `Cada respuesta puede tener hasta ${ANSWER_MAX} caracteres.`
  return null
}

export function answerErrorText(message: string): string {
  if (message.includes('already answered')) return 'Ya respondiste las preguntas de esta clase.'
  if (message.includes('too late')) return 'Las preguntas se pueden responder hasta 7 días después de la clase.'
  if (message.includes('answers incomplete')) return 'Faltan respuestas: responde todas las preguntas.'
  if (message.includes('answer too long')) return `Cada respuesta puede tener hasta ${ANSWER_MAX} caracteres.`
  if (message.includes('no questions')) return 'Tu escuela ya no tiene preguntas activas.'
  return 'No se pudieron enviar las respuestas. Intenta de nuevo.'
}

export async function answerCheckIn(item: Answerable, values: Record<string, string>): Promise<void> {
  const answers = item.questions.map((q) => ({ question_id: q.id, answer: (values[q.id] ?? '').trim() }))
  const { error } = await supabase.rpc('answer_check_in', { p_attendance_id: item.attendance_id, p_answers: answers })
  if (error) throw new Error(answerErrorText(error.message))
}

/** The class just marked from the portal. */
export function findAnswerable(list: Answerable[], at: { studentId: string; classId: string; date: string }): Answerable | null {
  return list.find((a) => a.student_id === at.studentId && a.class_id === at.classId && a.date === at.date) ?? null
}

/** The class just marked with the QR (its result names the class and the person, not their ids). */
export function findForQr(list: Answerable[], at: { date: string; class: string; student: string }): Answerable | null {
  return list.find((a) => a.date === at.date && a.class === at.class && a.student === at.student) ?? null
}

export function answerTag(status: AnswerStatus): { text: string; tone: 'wait' | 'ok' | 'muted' } {
  if (status === 'aprobada') return { text: `+${XP_PER_ANSWERS} XP respuestas`, tone: 'ok' }
  if (status === 'rechazada') return { text: 'Respuestas no aprobadas', tone: 'muted' }
  return { text: 'Respuestas por revisar', tone: 'wait' }
}

// ---- School (Ajustes) --------------------------------------------------------------------------------------------------
export type SchoolQuestion = { id: string; prompt: string; position: number; active: boolean }
export const questionsKey = (schoolId: string | undefined) => ['check-in-questions-admin', schoolId] as const

export function questionError(text: string): string | null {
  const t = text.trim()
  if (t.length < QUESTION_MIN) return 'Escribe una pregunta de al menos 3 caracteres.'
  if (t.length > QUESTION_MAX) return `La pregunta puede tener hasta ${QUESTION_MAX} caracteres.`
  return null
}

function questionDbError(message: string): Error {
  if (message.includes('too many questions')) return new Error(`Puedes tener hasta ${MAX_ACTIVE} preguntas activas. Apaga una para activar otra.`)
  if (message.includes('row-level security')) return new Error('Solo el dueño o un administrador pueden cambiar las preguntas.')
  return new Error('No se pudo guardar la pregunta.')
}

export async function listQuestions(schoolId: string): Promise<SchoolQuestion[]> {
  const { data, error } = await supabase.from('check_in_questions').select('id, prompt, position, active')
    .eq('school_id', schoolId).order('position').order('created_at')
  if (error) throw error
  return data
}

export async function addQuestion(schoolId: string, prompt: string, position: number): Promise<void> {
  const { error } = await supabase.from('check_in_questions').insert({ school_id: schoolId, prompt: prompt.trim(), position })
  if (error) throw questionDbError(error.message)
}

export async function updateQuestion(id: string, patch: Partial<Pick<SchoolQuestion, 'prompt' | 'active' | 'position'>>): Promise<void> {
  const { error } = await supabase.from('check_in_questions').update(patch.prompt != null ? { ...patch, prompt: patch.prompt.trim() } : patch).eq('id', id)
  if (error) throw questionDbError(error.message)
}

export async function deleteQuestion(id: string): Promise<void> {
  const { error } = await supabase.from('check_in_questions').delete().eq('id', id)
  if (error) throw questionDbError(error.message)
}

// ---- Team (Tareas → Aprobaciones) ----------------------------------------------------------------------------------------
export type AnswerPair = { question_id: string; q: string; a: string }
export type PendingAnswers = {
  id: string; created_at: string; student_id: string; answers: AnswerPair[]
  student: { full_name: string | null } | null
  attendance: { date: string; confirmed_at: string | null; class: { name: string; color: string } | null } | null
}
export const pendingAnswersKey = (schoolId: string | undefined) => ['check-in-answers-pending', schoolId] as const
export async function pendingAnswers(schoolId: string): Promise<PendingAnswers[]> {
  const { data, error } = await supabase.from('check_in_answers')
    .select('id, created_at, student_id, answers, student:students(full_name), attendance:attendance(date, confirmed_at, class:classes(name, color))')
    .eq('school_id', schoolId).eq('status', 'pendiente').order('created_at').limit(200)
  if (error) throw error
  return data as unknown as PendingAnswers[]
}

export async function reviewAnswers(ids: string[], approve: boolean): Promise<void> {
  const { error } = await supabase.rpc('review_check_in_answers', { p_ids: ids, p_approve: approve })
  if (error) throw new Error('No se pudo guardar la revisión de las respuestas.')
}
