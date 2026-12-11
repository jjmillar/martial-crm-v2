import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentTour } from './StudentTour'
import { readStudentTour, writeStudentTour } from './alumnoTour'

const auth = { user: { id: 'u1', created_at: '2026-12-05T10:00:00Z' } }
const school = {
  role: 'alumno' as string | null, loading: false,
  myStudent: { id: 'st1' } as { id: string } | null, wards: [] as { id: string }[],
  activeSchool: { id: 's1', name: 'Dojo Norte' } as { id: string; name: string } | null,
}
const consent = { rows: [] as { student_id: string; missing: number }[] }
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn() }
const nav = { path: '/app/inicio' }
vi.mock('../../lib/auth', () => ({ useAuth: () => auth }))
vi.mock('../../lib/school', () => ({ useSchool: () => school }))
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseConfigured: true, configError: '' }))
vi.mock('../../legal/api', () => ({ consentStatusKey: ['my-consent-status'], myConsentStatus: async () => consent.rows }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}))

const wrap = () => render(<QueryClientProvider client={new QueryClient()}><StudentTour /></QueryClientProvider>)

beforeEach(() => {
  localStorage.clear()
  auth.user.created_at = '2026-12-05T10:00:00Z'
  school.role = 'alumno'; school.myStudent = { id: 'st1' }; school.wards = []
  consent.rows = []
  router.push.mockClear()
  nav.path = '/app/inicio'
})

describe('StudentTour', () => {
  it('welcomes a new student once the consent is signed', async () => {
    wrap()
    expect(await screen.findByRole('heading', { name: 'Te damos la bienvenida a Dojo Norte' })).toBeTruthy()
    expect(readStudentTour('u1')).toEqual({ status: 'active', step: 'intro' })
  })

  it('waits while there is a consent to sign', async () => {
    consent.rows = [{ student_id: 'st1', missing: 2 }]
    wrap()
    await act(async () => {})
    expect(screen.queryByRole('region', { name: 'Recorrido guiado' })).toBeNull()
    expect(readStudentTour('u1')).toBeNull()
  })

  it('does not interrupt an account created before the release, nor the school team', async () => {
    auth.user.created_at = '2026-10-01T10:00:00Z'
    const { unmount } = wrap()
    await act(async () => {})
    expect(screen.queryByRole('region', { name: 'Recorrido guiado' })).toBeNull()
    unmount()
    auth.user.created_at = '2026-12-05T10:00:00Z'
    school.role = 'ceo'
    writeStudentTour('u1', { status: 'active', step: 'nivel' })
    wrap()
    await act(async () => {})
    expect(screen.queryByRole('region', { name: 'Recorrido guiado' })).toBeNull()
  })

  it('"Empezar" shows the level, "Siguiente" and "Atrás" move between steps and pages', async () => {
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: /Empezar/ }))
    expect(readStudentTour('u1')).toEqual({ status: 'active', step: 'nivel' })
    expect(screen.getByRole('heading', { name: 'Tu nivel' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Paso 1 de 5' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
    expect(screen.getByRole('heading', { name: 'Marca tu asistencia' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
    expect(readStudentTour('u1')?.step).toBe('pagos')
    expect(router.push).toHaveBeenLastCalledWith('/app/pagos')
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(readStudentTour('u1')?.step).toBe('asistencia')
  })

  it('after payments the tour shows the school store, then the profile', async () => {
    nav.path = '/app/pagos'
    writeStudentTour('u1', { status: 'active', step: 'pagos' })
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: /Siguiente/ }))
    expect(readStudentTour('u1')?.step).toBe('tienda')
    expect(router.push).toHaveBeenLastCalledWith('/app/tienda')
    expect(screen.getByRole('heading', { name: 'La tienda de tu escuela' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Paso 4 de 5' })).toBeTruthy()
  })

  it('the end points to Ayuda and closes for good', async () => {
    writeStudentTour('u1', { status: 'active', step: 'fin' })
    wrap()
    expect(await screen.findByText(/Ajustes → Ayuda/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Terminar' }))
    expect(readStudentTour('u1')).toEqual({ status: 'done', step: 'fin' })
    expect(screen.queryByRole('region', { name: 'Recorrido guiado' })).toBeNull()
  })

  it('"Saltar" stores it as skipped and it does not come back', async () => {
    writeStudentTour('u1', { status: 'active', step: 'asistencia' })
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Saltar' }))
    expect(readStudentTour('u1')).toEqual({ status: 'skipped', step: 'asistencia' })
    expect(screen.queryByRole('region', { name: 'Recorrido guiado' })).toBeNull()
  })
})
