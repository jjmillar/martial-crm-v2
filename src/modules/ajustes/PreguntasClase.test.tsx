import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PreguntasClase } from './PreguntasClase'
import type { SchoolQuestion } from '../preguntas/api'

const db = { rows: [] as SchoolQuestion[] }
const api = { add: vi.fn(), update: vi.fn(), remove: vi.fn() }
vi.mock('../preguntas/api', async (orig) => ({
  ...(await orig<typeof import('../preguntas/api')>()),
  listQuestions: async () => db.rows,
  addQuestion: (...a: unknown[]) => api.add(...a),
  updateQuestion: (...a: unknown[]) => api.update(...a),
  deleteQuestion: (...a: unknown[]) => api.remove(...a),
}))

const q = (id: string, prompt: string, active = true, position = 0): SchoolQuestion => ({ id, prompt, active, position })
const wrap = () => render(<QueryClientProvider client={new QueryClient()}><PreguntasClase schoolId="s1" /></QueryClientProvider>)

beforeEach(() => {
  db.rows = []
  for (const f of Object.values(api)) { f.mockReset(); f.mockResolvedValue(undefined) }
})

describe('Ajustes → Preguntas de la clase', () => {
  it('starts empty, with ideas, and adds a question at the end', async () => {
    wrap()
    expect(await screen.findByText(/Todavía no hay preguntas/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '¿Qué técnica aprendiste hoy?' }))
    expect((screen.getByLabelText('Nueva pregunta') as HTMLInputElement).value).toBe('¿Qué técnica aprendiste hoy?')
    fireEvent.click(screen.getByRole('button', { name: /Agregar/ }))
    await waitFor(() => expect(api.add).toHaveBeenCalledWith('s1', '¿Qué técnica aprendiste hoy?', 0))
  })

  it('refuses a question that is too short', async () => {
    wrap()
    fireEvent.change(await screen.findByLabelText('Nueva pregunta'), { target: { value: 'ok' } })
    fireEvent.click(screen.getByRole('button', { name: /Agregar/ }))
    expect(screen.getByRole('alert').textContent).toBe('Escribe una pregunta de al menos 3 caracteres.')
    expect(api.add).not.toHaveBeenCalled()
  })

  it('turns a question off with its toggle and edits it in place', async () => {
    db.rows = [q('q1', '¿Qué aprendiste?', true, 0), q('q2', '¿Qué te costó?', true, 1)]
    wrap()
    fireEvent.click(await screen.findByRole('switch', { name: /^Activa\s*:\s*¿Qué aprendiste\?$/ }))
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('q1', { active: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Editar: ¿Qué te costó?' }))
    fireEvent.change(screen.getByLabelText('Editar pregunta'), { target: { value: '¿Qué te costó más?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('q2', { prompt: '¿Qué te costó más?' }))
  })

  it('with 3 active questions there is no room for another one', async () => {
    db.rows = [q('q1', '¿Uno?', true, 0), q('q2', '¿Dos?', true, 1), q('q3', '¿Tres?', true, 2)]
    wrap()
    expect(await screen.findByText(/Ya tienes 3 preguntas activas/)).toBeTruthy()
    expect(screen.queryByLabelText('Nueva pregunta')).toBeNull()
  })

  it('asks before deleting', async () => {
    db.rows = [q('q1', '¿Qué aprendiste?')]
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar: ¿Qué aprendiste?' }))
    expect(api.remove).not.toHaveBeenCalled()
    expect(screen.getByText(/Las respuestas que ya enviaron se conservan/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('q1'))
  })
})
