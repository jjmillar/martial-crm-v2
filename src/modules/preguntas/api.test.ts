import { describe, expect, it } from 'vitest'
import { answerErrorText, answersError, answerTag, findAnswerable, findForQr, questionError, type Answerable } from './api'

const qs = [{ id: 'q1', prompt: '¿Qué aprendiste?' }, { id: 'q2', prompt: '¿Qué te costó?' }]
const item = (over: Partial<Answerable> = {}): Answerable => ({
  attendance_id: 'a1', school_id: 's1', student_id: 'st1', student: 'Ana Uno', class_id: 'c1', class: 'BJJ', date: '2026-12-09',
  confirmed: false, questions: qs, ...over,
})

describe('check-in questions (odd/tasks/preguntas-clase.md)', () => {
  it('asks for every answer, 2 to 500 characters', () => {
    expect(answersError(qs, { q1: 'La llave', q2: 'La postura' })).toBeNull()
    expect(answersError(qs, { q1: 'La llave' })).toBe('Responde las 2 preguntas para enviar.')
    expect(answersError(qs, { q1: 'La llave', q2: ' a ' })).toBe('Responde las 2 preguntas para enviar.')
    expect(answersError(qs, { q1: 'La llave', q2: 'x'.repeat(501) })).toBe('Cada respuesta puede tener hasta 500 caracteres.')
    expect(answersError([qs[0]], {})).toBe('Responde la pregunta para enviar.')
  })

  it('finds the class just marked in the portal', () => {
    const list = [item(), item({ attendance_id: 'a2', class_id: 'c2' }), item({ attendance_id: 'a3', student_id: 'kid' })]
    expect(findAnswerable(list, { studentId: 'st1', classId: 'c2', date: '2026-12-09' })?.attendance_id).toBe('a2')
    expect(findAnswerable(list, { studentId: 'st1', classId: 'c9', date: '2026-12-09' })).toBeNull()
  })

  it('finds the class marked with the QR (by date, class and person)', () => {
    const list = [item({ attendance_id: 'old', date: '2026-12-08' }), item(), item({ attendance_id: 'kid', student: 'Kiko Uno' })]
    expect(findForQr(list, { date: '2026-12-09', class: 'BJJ', student: 'Kiko Uno' })?.attendance_id).toBe('kid')
    expect(findForQr(list, { date: '2026-12-09', class: 'BJJ', student: 'Ana Uno' })?.attendance_id).toBe('a1')
    expect(findForQr(list, { date: '2026-12-09', class: 'Muay Thai', student: 'Ana Uno' })).toBeNull()
  })

  it('shows where the answers are', () => {
    expect(answerTag('pendiente')).toEqual({ text: 'Respuestas por revisar', tone: 'wait' })
    expect(answerTag('aprobada')).toEqual({ text: '+10 XP respuestas', tone: 'ok' })
    expect(answerTag('rechazada')).toEqual({ text: 'Respuestas no aprobadas', tone: 'muted' })
  })

  it('a question has 3 to 200 characters', () => {
    expect(questionError('¿Qué técnica aprendiste hoy?')).toBeNull()
    expect(questionError('  ok ')).toBe('Escribe una pregunta de al menos 3 caracteres.')
    expect(questionError('x'.repeat(201))).toBe('La pregunta puede tener hasta 200 caracteres.')
  })

  it('turns database errors into plain Spanish', () => {
    expect(answerErrorText('already answered')).toBe('Ya respondiste las preguntas de esta clase.')
    expect(answerErrorText('too late')).toBe('Las preguntas se pueden responder hasta 7 días después de la clase.')
    expect(answerErrorText('answers incomplete')).toBe('Faltan respuestas: responde todas las preguntas.')
    expect(answerErrorText('boom')).toBe('No se pudieron enviar las respuestas. Intenta de nuevo.')
  })
})
