import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, fireEvent } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClasesSinAsistencia } from './ClasesSinAsistencia'

const sessions = Array.from({ length: 25 }, (_, i) => ({
  id: `s${i}`, number: i + 1, class_id: 'c1', schedule_id: null, date: '2026-12-10', start_time: '19:00:00', end_time: '20:00:00',
  name: `BJJ ${i + 1}`, description: null, room: null, color: '#c0392b', skill_ids: [], customized: false, not_held: false, teacher: null, pending: 0,
}))
vi.mock('../asistencia/api', () => ({
  INCOMPLETE_DAYS: 7,
  incompleteKey: (id: string) => ['sessions-incomplete', id],
  incompleteSessions: async () => sessions,
  setNotHeld: vi.fn(),
}))
vi.mock('../clases/api', () => ({ classesKey: (id: string) => ['classes', id], listClasses: async () => [] }))
vi.mock('../asistencia/SessionPopup', () => ({ useSessionPopup: () => ({ openSession: vi.fn(), dialog: null }) }))

beforeEach(() => sessionStorage.clear())
const wrap = () => render(<QueryClientProvider client={new QueryClient()}><ClasesSinAsistencia schoolId="sc1" /></QueryClientProvider>)

describe('Tareas → Clases sin asistencia', () => {
  it('shows 10 classes and "Mostrar más" for the rest (a school that does not take attendance yet has ~100)', async () => {
    wrap()
    await screen.findByText('BJJ 1')
    expect(screen.getAllByRole('button', { name: /Tomar asistencia/ })).toHaveLength(10)
    expect(screen.getByText('Mostrando 10 de 25')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Cargar más|Mostrar más/ }))
    expect(screen.getAllByRole('button', { name: /Tomar asistencia/ })).toHaveLength(20)
  })
})
