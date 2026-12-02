import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi, beforeEach } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
// The signing pop-up is covered in src/legal/consent.test.tsx: here it signs at once.
vi.mock('../../legal/ConsentField', () => ({
  ConsentField: ({ participant, value, onChange }: { participant: unknown; value: unknown; onChange: (v: unknown) => void }) => (
    <button type="button" disabled={!participant} onClick={() => onChange({ signer_relation: 'titular', documents: [{ id: 'd1', version: 1, accepted: true }], participant_birth: '1990-05-01' })}>
      {value ? 'consentimiento firmado' : 'firmar consentimiento'}
    </button>
  ),
}))
import { TrialBooking } from './TrialBooking'
import type { Landing } from './api'

const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
const s = {
  id: 's', slug: 'dojo', name: 'Dojo', logo_url: null, city: null, address: null,
  trial: { note: null, slots: [{ schedule_id: 'b1', class_id: 'c', date: day, start: '19:00', end: '20:00', name: 'BJJ', description: null, discipline: 'BJJ', level: 'todos', color: '#f00' }] },
} as unknown as Landing

function mount() {
  const qc = new QueryClient()
  return render(<QueryClientProvider client={qc}><TrialBooking s={s} /></QueryClientProvider>)
}

describe('TrialBooking with informed consent', () => {
  beforeEach(() => {
    rpc.mockReset()
    rpc.mockImplementation(async (fn: string) => fn === 'school_consent_documents'
      ? { data: [{ id: 'd1', title: 'Exoneración', body: 'Libero a la escuela de responsabilidad.', audiences: ['prueba'], required: true, version: 1, position: 1 }], error: null }
      : { data: 'id', error: null })
  })

  it('asks for the birth date and the signed consent before booking, and sends it', async () => {
    mount()
    await act(async () => {})
    fireEvent.click(screen.getByRole('radio', { name: /BJJ/ }))
    fireEvent.change(screen.getByLabelText('Nombre de quien toma la clase'), { target: { value: 'Pedro Pérez' } })
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '+56 9 1111 1111' } })
    expect((screen.getByRole('button', { name: 'firmar consentimiento' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Fecha de nacimiento'), { target: { value: '1990-05-01' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Agendar BJJ/ })) })
    expect(rpc).not.toHaveBeenCalledWith('book_trial', expect.anything())
    expect(screen.getByRole('alert').textContent).toMatch(/consentimiento/i)
    fireEvent.click(screen.getByRole('button', { name: 'firmar consentimiento' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Agendar BJJ/ })) })
    expect(rpc).toHaveBeenCalledWith('book_trial', expect.objectContaining({ p_name: 'Pedro Pérez', p_consent: expect.objectContaining({ participant_birth: '1990-05-01' }) }))
  })
})
