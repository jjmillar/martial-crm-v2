import type { AppRole } from '../types'
import type { TourStatus } from './tour'

// The student's first-run tour (odd/tasks/tutorial-alumno.md S1–S2): a short look at where things are. Nothing has to
// be created, so the person moves with "Siguiente" / "Atrás". Saved per user, apart from the team tour.

export type StudentStep = 'intro' | 'nivel' | 'asistencia' | 'pagos' | 'tienda' | 'ficha' | 'fin'
export const STUDENT_ORDER: StudentStep[] = ['intro', 'nivel', 'asistencia', 'pagos', 'tienda', 'ficha', 'fin']
/** The steps that count as "Paso N de 5". */
export const STUDENT_TASKS: StudentStep[] = ['nivel', 'asistencia', 'pagos', 'tienda', 'ficha']
export type StudentTourSaved = { status: TourStatus; step: StudentStep }

/** Accounts created before this see it only if they open it from Ajustes → Ayuda. */
export const STUDENT_TOUR_SINCE = '2026-12-03T00:00:00Z'

export const moveStudent = (s: StudentStep, by: 1 | -1): StudentStep =>
  STUDENT_ORDER[Math.min(Math.max(STUDENT_ORDER.indexOf(s) + by, 0), STUDENT_ORDER.length - 1)]

/** A new student (or guardian) account, its consent already signed (null = still loading), never toured. */
export function shouldAutoStartStudent(a: {
  role: AppRole | null
  loading: boolean
  isStudent: boolean
  createdAt: string | undefined
  consentPending: boolean | null
  saved: StudentTourSaved | null
}): boolean {
  if (a.role !== 'alumno' || a.loading || !a.isStudent || a.consentPending !== false || a.saved !== null || !a.createdAt) return false
  return Date.parse(a.createdAt) >= Date.parse(STUDENT_TOUR_SINCE)
}

export const studentTourKey = (userId: string) => `mcrm.tour-alumno:v1:${userId}`

const STATUSES: TourStatus[] = ['active', 'done', 'skipped']

export function readStudentTour(userId: string): StudentTourSaved | null {
  try {
    const raw = localStorage.getItem(studentTourKey(userId))
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<StudentTourSaved>
    return v && STATUSES.includes(v.status as TourStatus) && STUDENT_ORDER.includes(v.step as StudentStep) ? { status: v.status!, step: v.step! } : null
  } catch {
    return null
  }
}

export function writeStudentTour(userId: string, v: StudentTourSaved): void {
  try { localStorage.setItem(studentTourKey(userId), JSON.stringify(v)) } catch { /* storage unavailable: the tour just won't be remembered */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('mcrm:tour'))
}

/** Replay from Ajustes → Ayuda. */
export const startStudentTour = (userId: string) => writeStudentTour(userId, { status: 'active', step: 'intro' })
