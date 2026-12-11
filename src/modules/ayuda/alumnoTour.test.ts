import { beforeEach, describe, expect, it } from 'vitest'
import {
  STUDENT_ORDER, STUDENT_TOUR_SINCE, moveStudent, readStudentTour, shouldAutoStartStudent, startStudentTour, studentTourKey, writeStudentTour,
} from './alumnoTour'

const fresh = { role: 'alumno' as const, loading: false, isStudent: true, createdAt: '2026-12-05T10:00:00Z', consentPending: false, saved: null }

beforeEach(() => localStorage.clear())

describe('student tour', () => {
  it('steps: intro, level, attendance, payments, profile, end', () => {
    expect(STUDENT_ORDER).toEqual(['intro', 'nivel', 'asistencia', 'pagos', 'tienda', 'ficha', 'fin'])
  })

  it('starts by itself only for a new student account, once the consent is signed', () => {
    expect(shouldAutoStartStudent(fresh)).toBe(true)
    expect(shouldAutoStartStudent({ ...fresh, role: 'ceo' })).toBe(false)
    expect(shouldAutoStartStudent({ ...fresh, loading: true })).toBe(false)
    expect(shouldAutoStartStudent({ ...fresh, isStudent: false })).toBe(false)
    expect(shouldAutoStartStudent({ ...fresh, consentPending: true })).toBe(false)
    expect(shouldAutoStartStudent({ ...fresh, consentPending: null })).toBe(false)
    expect(shouldAutoStartStudent({ ...fresh, saved: { status: 'skipped', step: 'nivel' } })).toBe(false)
  })

  it('never interrupts accounts created before the release', () => {
    expect(shouldAutoStartStudent({ ...fresh, createdAt: '2026-11-20T10:00:00Z' })).toBe(false)
    expect(shouldAutoStartStudent({ ...fresh, createdAt: STUDENT_TOUR_SINCE })).toBe(true)
    expect(shouldAutoStartStudent({ ...fresh, createdAt: undefined })).toBe(false)
  })

  it('moves forward and back inside the steps', () => {
    expect(moveStudent('intro', 1)).toBe('nivel')
    expect(moveStudent('ficha', 1)).toBe('fin')
    expect(moveStudent('fin', 1)).toBe('fin')
    expect(moveStudent('nivel', -1)).toBe('intro')
    expect(moveStudent('intro', -1)).toBe('intro')
  })

  it('stores only the status and the step, per user, separate from the team tour', () => {
    expect(studentTourKey('u1')).toBe('mcrm.tour-alumno:v1:u1')
    expect(readStudentTour('u1')).toBeNull()
    writeStudentTour('u1', { status: 'active', step: 'pagos' })
    expect(JSON.parse(localStorage.getItem('mcrm.tour-alumno:v1:u1')!)).toEqual({ status: 'active', step: 'pagos' })
    expect(readStudentTour('u1')).toEqual({ status: 'active', step: 'pagos' })
    expect(localStorage.getItem('mcrm.tour:v1:u1')).toBeNull()
  })

  it('ignores a broken or foreign saved value', () => {
    localStorage.setItem(studentTourKey('u1'), '{bad')
    expect(readStudentTour('u1')).toBeNull()
    localStorage.setItem(studentTourKey('u1'), JSON.stringify({ status: 'active', step: 'escuela' }))
    expect(readStudentTour('u1')).toBeNull()
  })

  it('replay from Ayuda starts at the intro', () => {
    writeStudentTour('u1', { status: 'done', step: 'fin' })
    startStudentTour('u1')
    expect(readStudentTour('u1')).toEqual({ status: 'active', step: 'intro' })
  })
})
