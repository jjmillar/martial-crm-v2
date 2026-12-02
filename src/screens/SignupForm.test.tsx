import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'

const invoke = vi.hoisted(() => vi.fn())
const rpc = vi.hoisted(() => vi.fn(async () => ({ data: [{ id: 'd1', title: 'Exoneración', body: 'Libero a la escuela de responsabilidad.', audiences: ['alumno'], required: true, version: 1, position: 1 }], error: null })))
vi.mock('../lib/supabase', () => ({ supabase: { functions: { invoke }, rpc } }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ signIn: vi.fn().mockResolvedValue({ error: null }) }) }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/e/dojo/registro',
  useSearchParams: () => new URLSearchParams(), useParams: () => ({}),
}))
// The signing pop-up is covered in src/legal/consent.test.tsx: here it signs at once, as the guardian.
vi.mock('../legal/ConsentField', () => ({
  ConsentField: ({ participant, onChange }: { participant: { name: string } | null; onChange: (v: unknown) => void }) => (
    <button type="button" disabled={!participant} onClick={() => onChange({ signer_relation: 'madre', signer_name: 'María Soto', documents: [{ id: 'd1', version: 1, accepted: true }] })}>
      firmar consentimiento {participant?.name ?? ''}
    </button>
  ),
}))
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SignupForm } from './SignupForm'

const kid = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 12); return d.toISOString().slice(0, 10) }
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('Student sign-up with informed consent', () => {
  beforeEach(() => { invoke.mockReset(); invoke.mockResolvedValue({ data: { ok: true }, error: null }) })

  it('needs the consent signed for the applicant and sends it (a guardian for a 12-year-old)', async () => {
    render(<QueryClientProvider client={new QueryClient()}><SignupForm kind="alumno" school={{ id: 's', slug: 'dojo', name: 'Dojo', logo_url: null }} head={<h1>Crea tu cuenta</h1>} loginTo="/e/dojo/ingresar" /></QueryClientProvider>)
    await act(async () => {})
    set('Primer nombre', 'Tomás'); set('Apellido paterno', 'Soto'); set('Apellido materno', 'Pérez')
    set('RUT', '44.444.444-4'); set('Correo', 'tomas@mail.cl'); set(`Fecha de nacimiento`, kid()); set('Dirección', 'Calle 1')
    set('Contraseña', 'secreta123'); set('Repite la contraseña', 'secreta123')
    fireEvent.click(screen.getByRole('switch', { name: /Acepto los términos/ }))
    expect(screen.queryByRole('switch', { name: /Soy su padre/ })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' })) })
    expect(invoke).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/consentimiento/)
    fireEvent.click(screen.getByRole('button', { name: /firmar consentimiento Tomás Soto Pérez/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' })) })
    expect(invoke).toHaveBeenCalledWith('account-signup', { body: expect.objectContaining({
      kind: 'alumno', guardian_consent: true, consent: expect.objectContaining({ signer_relation: 'madre' }),
    }) })
  })
})
