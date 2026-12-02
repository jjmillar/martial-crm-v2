import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ConsentText } from './consent'
import { CONSENT_VERSION, isMinor } from './consentModel'

// jsdom has no canvas: the pad is replaced by a button that "draws" a signature.
vi.mock('./SignaturePad', () => ({
  SignaturePad: ({ onChange }: { onChange: (v: string | null) => void }) => (
    <button type="button" onClick={() => onChange('data:image/png;base64,AAAA')}>dibujar firma</button>
  ),
}))
import { ConsentForm } from './ConsentForm'
import { ConsentSheet } from './ConsentSheet'

const school = { name: 'Dojo Norte', logo_url: 'https://x.test/logo.png', address: 'Av. Siempre Viva 123', city: 'Calama' }
const tenYearsAgo = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 10); return d.toISOString().slice(0, 10) }

describe('isMinor', () => {
  it('is under 18 by birth date', () => {
    expect(isMinor('2010-06-01', '2026-12-02')).toBe(true)
    expect(isMinor('2008-12-02', '2026-12-02')).toBe(false)
    expect(isMinor('2008-12-03', '2026-12-02')).toBe(true)
    expect(isMinor(null)).toBe(false)
  })
})

describe('ConsentText', () => {
  it('names the school and does not waive its own liability', () => {
    render(<ConsentText school={school} kind="alumno" minor={false} />)
    expect(screen.getAllByText(/Dojo Norte/).length).toBeGreaterThan(0)
    expect(screen.getByText(/no libera a la Escuela de su responsabilidad/)).toBeTruthy()
    expect(screen.queryByText(/Participantes menores de edad/)).toBeNull()
  })
  it('adds the minors section for a child', () => {
    render(<ConsentText school={school} kind="prueba" minor />)
    expect(screen.getByText(/Participantes menores de edad/)).toBeTruthy()
    expect(screen.getByText(/clase de prueba agendada/)).toBeTruthy()
  })
})

describe('ConsentSheet', () => {
  it('shows the school logo on the sheet', () => {
    render(<ConsentSheet school={school} kind="alumno" minor={false} />)
    expect(screen.getByAltText('Logo de Dojo Norte').getAttribute('src')).toBe(school.logo_url)
  })
})

function fill(label: RegExp | string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('ConsentForm', () => {
  it('an adult signs for themselves: needs RUT, emergency contact, acceptance and the drawn signature', async () => {
    const onSigned = vi.fn()
    render(<ConsentForm school={school} kind="prueba" participant={{ name: 'Pedro Pérez', birth: '1990-05-01' }} onSigned={onSigned} onCancel={() => {}} />)
    expect((screen.getByLabelText('Nombre de quien firma') as HTMLInputElement).value).toBe('Pedro Pérez')
    expect(screen.queryByRole('group', { name: /Parentesco/ })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(onSigned).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/RUT/)
    fill('RUT de quien firma', '11.111.111-1')
    fill('Contacto de emergencia', 'Ana Soto')
    fill('Teléfono de emergencia', '+56 9 1234 5678')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/acept/i)
    fireEvent.click(screen.getByRole('switch', { name: /Leí y acepto/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/firma/i)
    fireEvent.click(screen.getByRole('button', { name: 'dibujar firma' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(onSigned).toHaveBeenCalledWith({
      version: CONSENT_VERSION, accepted: true, signer_name: 'Pedro Pérez', signer_rut: '11111111-1', signer_relation: 'titular',
      emergency_name: 'Ana Soto', emergency_phone: '+56 9 1234 5678', health_notes: null, image_ok: false,
      signature: 'data:image/png;base64,AAAA', participant_birth: '1990-05-01',
    })
  })

  it('a minor is signed by a parent or legal representative, never by the child', async () => {
    const onSigned = vi.fn()
    render(<ConsentForm school={school} kind="alumno" participant={{ name: 'Tomás Soto', birth: tenYearsAgo(), rut: '44.444.444-4' }} onSigned={onSigned} onCancel={() => {}} />)
    expect(screen.getByText(/Participantes menores de edad/)).toBeTruthy()
    expect((screen.getByLabelText('Nombre de quien firma') as HTMLInputElement).value).toBe('')
    fill('Nombre de quien firma', 'María Soto Rojas')
    fill('RUT de quien firma', '44.444.444-4')
    fill('Contacto de emergencia', 'María Soto')
    fill('Teléfono de emergencia', '+56912345678')
    fireEvent.click(screen.getByRole('switch', { name: /Leí y acepto/ }))
    fireEvent.click(screen.getByRole('button', { name: 'dibujar firma' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/parentesco/i)
    fireEvent.click(screen.getByRole('button', { name: 'Madre' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/RUT del menor/)
    fill('RUT de quien firma', '12.345.678-5')
    fill(/Salud/, '  Asma leve, usa inhalador  ')
    fireEvent.click(screen.getByRole('switch', { name: /fotos y videos/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(onSigned).toHaveBeenCalledWith(expect.objectContaining({
      signer_relation: 'madre', signer_rut: '12345678-5', health_notes: 'Asma leve, usa inhalador', image_ok: true,
    }))
    expect(onSigned.mock.calls[0][0]).not.toHaveProperty('participant_birth')
  })
})
