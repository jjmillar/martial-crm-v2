import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Temporizador } from './Temporizador'
import type { SavedRoutine } from './api'

const db = { rows: [] as SavedRoutine[] }
const api = { save: vi.fn(), update: vi.fn(), remove: vi.fn() }
vi.mock('./api', async (orig) => ({
  ...(await orig<typeof import('./api')>()),
  listRoutines: async () => db.rows,
  saveRoutine: (...a: unknown[]) => api.save(...a),
  updateRoutine: (...a: unknown[]) => api.update(...a),
  deleteRoutine: (...a: unknown[]) => api.remove(...a),
}))

const saved = (id: string, name: string, created_by = 'u1'): SavedRoutine => ({
  id, name, created_by, config: { prep: 0, rounds: 2, rest: 30, blocks: [{ name: 'Sombra', seconds: 60, kind: 'trabajo' }] },
})
const wrap = (props: Partial<{ userId: string; canManage: boolean }> = {}) =>
  render(<QueryClientProvider client={new QueryClient()}><Temporizador schoolId="s1" userId="u1" canManage={false} {...props} /></QueryClientProvider>)
const display = () => screen.getByRole('timer')

beforeEach(() => {
  db.rows = []
  localStorage.clear(); sessionStorage.clear()
  for (const f of Object.values(api)) { f.mockReset(); f.mockResolvedValue(undefined) }
})
afterEach(() => vi.useRealTimers())

describe('Herramientas → Temporizador', () => {
  it('starts with the Boxeo preset ready and a preset changes the routine', async () => {
    wrap()
    expect(within(display()).getByText('0:10')).toBeTruthy()
    expect(within(display()).getByText('Preparación')).toBeTruthy()
    expect(screen.getByText(/3 rounds · total 11:10/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tabata/ }))
    expect((screen.getByLabelText('Rounds') as HTMLInputElement).value).toBe('8')
    expect(screen.getByText(/8 rounds · total 4:00/)).toBeTruthy()
  })

  it('runs from the clock: counts down, changes step, pauses', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    wrap()
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }))
    act(() => { vi.advanceTimersByTime(3000) })
    expect(within(display()).getByText('0:07')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(7000) })
    expect(within(display()).getByText('Round')).toBeTruthy()
    expect(within(display()).getByText('3:00')).toBeTruthy()
    expect(within(display()).getByText(/Round 1 de 3/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    act(() => { vi.advanceTimersByTime(5000) })
    expect(within(display()).getByText('3:00')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(within(display()).getByText('Descanso')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar' }))
    expect(within(display()).getByText('Preparación')).toBeTruthy()
  })

  it('edits the blocks of a round and validates them', () => {
    wrap()
    fireEvent.click(screen.getByRole('button', { name: /Agregar bloque/ }))
    const names = screen.getAllByLabelText(/Nombre del bloque/)
    expect(names).toHaveLength(2)
    fireEvent.change(names[1], { target: { value: '' } })
    expect(screen.getByRole('alert').textContent).toMatch(/nombre/)
    expect((screen.getByRole('button', { name: 'Iniciar' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button', { name: /Quitar bloque/ })[1])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('saves the routine with a name for the team', async () => {
    wrap()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }))
    fireEvent.change(screen.getByLabelText('Nombre de la rutina'), { target: { value: 'Boxeo martes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('s1', 'Boxeo martes', expect.objectContaining({ rounds: 3, prep: 10, rest: 60 })))
  })

  it('uses a saved routine; only its creator or an admin edits or deletes it', async () => {
    db.rows = [saved('r1', 'Sombra 2x1'), saved('r2', 'De otro', 'u2')]
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Usar: Sombra 2x1' }))
    expect((screen.getByLabelText('Rounds') as HTMLInputElement).value).toBe('2')
    expect(within(display()).getByText('Sombra')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Eliminar: De otro' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Rounds'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('r1', { name: 'Sombra 2x1', config: expect.objectContaining({ rounds: 4 }) }))
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar: Sombra 2x1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('r1'))
  })

  it('an admin can delete anyone\'s routine', async () => {
    db.rows = [saved('r2', 'De otro', 'u2')]
    wrap({ canManage: true })
    expect(await screen.findByRole('button', { name: 'Eliminar: De otro' })).toBeTruthy()
  })

  it('goes full screen (overlay when the browser has no Fullscreen API)', () => {
    wrap()
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }))
    expect(display().closest('.timer')?.classList.contains('is-max')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Salir de pantalla completa' }))
    expect(display().closest('.timer')?.classList.contains('is-max')).toBe(false)
  })
})
