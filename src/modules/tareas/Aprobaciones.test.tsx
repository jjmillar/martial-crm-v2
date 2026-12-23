import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, fireEvent } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Aprobaciones } from './Aprobaciones'

const checkIns = Array.from({ length: 25 }, (_, i) => ({
  id: `a${i}`, created_at: `2026-12-10T12:${String(i).padStart(2, '0')}:00Z`, date: '2026-12-10', by_qr: false, qr_distance_m: null,
  student: { full_name: `Alumno ${i + 1}` }, class: { name: 'BJJ', color: '#c0392b' },
}))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../lib/school', () => ({ useSchool: () => ({ activeSchool: { id: 'sc1' }, role: 'user', schools: [{ id: 'sc1', name: 'Escuela' }] }) }))
vi.mock('./api', () => ({ pendingKey: ['pending'], listPending: async () => [] }))
vi.mock('../asistencia/api', () => ({
  byGuardian: () => false, pendingCheckIns: async () => checkIns, pendingCheckInsKey: (id: string) => ['attendance-pending', id], reviewAttendance: vi.fn(),
}))
vi.mock('../pagar/api', () => ({ decideSubmission: vi.fn(), isPart: () => false, listReviews: async () => [], reviewsKey: ['reviews'] }))
vi.mock('../portal/guardian', () => ({ decideChild: vi.fn(), pendingChildren: async () => [], pendingChildrenKey: ['kids'] }))
vi.mock('../artes/api', () => ({ decideAchievement: vi.fn(), medalOf: () => null, pendingAchievements: async () => [], pendingAchievementsKey: (id: string) => ['logros', id] }))
vi.mock('../preguntas/api', () => ({ XP_PER_ANSWERS: 10, pendingAnswers: async () => [], pendingAnswersKey: (id: string) => ['answers', id], reviewAnswers: vi.fn() }))

beforeEach(() => sessionStorage.clear())
const wrap = () => render(<QueryClientProvider client={new QueryClient()}><Aprobaciones /></QueryClientProvider>)

describe('Tareas → Aprobaciones', () => {
  it('shows the 10 oldest items and "Mostrar más" for the rest, keeping the full count and bulk approve', async () => {
    wrap()
    await screen.findByText('Alumno 1')
    expect(screen.getAllByRole('button', { name: 'Aprobar' })).toHaveLength(10)
    expect(screen.getByText('Mostrando 10 de 25')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Aprobar asistencias \(25\)/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Cargar más|Mostrar más/ }))
    expect(screen.getAllByRole('button', { name: 'Aprobar' })).toHaveLength(20)
  })
})
