import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AnswerForm, AnswerLine } from './CheckInQuestions'
import type { Answerable } from './api'

const rpc = vi.fn()
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) }, supabaseConfigured: true, configError: '' }))
vi.mock('../../lib/school', () => ({ useSchool: () => ({ role: 'alumno' }) }))

const item: Answerable = {
  attendance_id: 'a1', school_id: 's1', student_id: 'st1', student: 'Kiko Uno', class_id: 'c1', class: 'BJJ', date: '2026-12-09', confirmed: false,
  questions: [{ id: 'q1', prompt: '¿Qué técnica aprendiste hoy?' }, { id: 'q2', prompt: '¿Qué te costó más?' }],
}
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>)

beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: 'x', error: null }) })

describe('AnswerForm', () => {
  it('shows each question as the label of its answer and the +10 XP rule', () => {
    wrap(<AnswerForm item={item} onDone={() => {}} />)
    expect(screen.getByLabelText('¿Qué técnica aprendiste hoy?')).toBeTruthy()
    expect(screen.getByLabelText('¿Qué te costó más?')).toBeTruthy()
    expect(screen.getByText(/Si tu profesor aprueba las respuestas, sumas/)).toBeTruthy()
  })

  it('asks for every answer before sending', () => {
    wrap(<AnswerForm item={item} onDone={() => {}} />)
    fireEvent.change(screen.getByLabelText('¿Qué técnica aprendiste hoy?'), { target: { value: 'La llave' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar respuestas' }))
    expect(screen.getByRole('alert').textContent).toBe('Responde las 2 preguntas para enviar.')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sends the answers once, trimmed, and closes', async () => {
    const done = vi.fn()
    wrap(<AnswerForm item={item} onDone={done} onSkip={() => {}} />)
    fireEvent.change(screen.getByLabelText('¿Qué técnica aprendiste hoy?'), { target: { value: '  La llave  ' } })
    fireEvent.change(screen.getByLabelText('¿Qué te costó más?'), { target: { value: 'La postura' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar respuestas' }))
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(rpc).toHaveBeenCalledWith('answer_check_in', {
      p_attendance_id: 'a1', p_answers: [{ question_id: 'q1', answer: 'La llave' }, { question_id: 'q2', answer: 'La postura' }],
    })
  })

  it('a guardian answers for the child', () => {
    wrap(<AnswerForm item={item} child onDone={() => {}} />)
    expect(screen.getByText(/Responde con lo que te cuente Kiko/)).toBeTruthy()
    expect(screen.getByText(/Kiko suma/)).toBeTruthy()
  })

  it('shows the database refusal in Spanish', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'already answered' } })
    wrap(<AnswerForm item={item} onDone={() => {}} />)
    fireEvent.change(screen.getByLabelText('¿Qué técnica aprendiste hoy?'), { target: { value: 'La llave' } })
    fireEvent.change(screen.getByLabelText('¿Qué te costó más?'), { target: { value: 'La postura' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar respuestas' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Ya respondiste las preguntas de esta clase.')
  })
})

describe('AnswerLine', () => {
  it('"Responder" while it can be answered, the status once sent, nothing otherwise', () => {
    const onAnswer = vi.fn()
    const { rerender } = render(<AnswerLine status={null} item={item} onAnswer={onAnswer} />)
    fireEvent.click(screen.getByRole('button', { name: 'Responder 2 preguntas · +10 XP' }))
    expect(onAnswer).toHaveBeenCalledWith(item)
    rerender(<AnswerLine status="pendiente" item={null} onAnswer={onAnswer} />)
    expect(screen.getByText('Respuestas por revisar')).toBeTruthy()
    rerender(<AnswerLine status={null} item={null} onAnswer={onAnswer} />)
    expect(screen.queryByText(/Respuestas|Responder/)).toBeNull()
  })
})
