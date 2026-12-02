import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DocumentBody } from './consent'
import { docsFor, fillSchool, isMinor, type ConsentDocument } from './consentModel'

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
const doc = (id: string, title: string, audiences: ConsentDocument['audiences'], required = true, position = 1): ConsentDocument =>
  ({ id, title, body: `Libero y eximo a {escuela} de toda responsabilidad.\n\n- Sigo las instrucciones.\n- Aviso si me lesiono.`, audiences, required, version: 2, position })
const DOCS = [
  doc('d1', 'Exoneración de responsabilidad', ['prueba', 'alumno'], true, 1),
  doc('d2', 'Autorización del apoderado', ['menor'], true, 2),
  doc('d3', 'Uso de imagen', ['alumno'], false, 3),
]

describe('rules', () => {
  it('isMinor is under 18 by birth date', () => {
    expect(isMinor('2010-06-01', '2026-12-02')).toBe(true)
    expect(isMinor('2008-12-02', '2026-12-02')).toBe(false)
    expect(isMinor('2008-12-03', '2026-12-02')).toBe(true)
    expect(isMinor(null)).toBe(false)
  })
  it('docsFor picks the trial or account documents, plus the minors ones', () => {
    expect(docsFor(DOCS, 'prueba', false).map((d) => d.id)).toEqual(['d1'])
    expect(docsFor(DOCS, 'prueba', true).map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(docsFor(DOCS, 'alumno', false).map((d) => d.id)).toEqual(['d1', 'd3'])
    expect(docsFor([{ ...DOCS[0], active: false }], 'alumno', false)).toEqual([])
  })
  it('{escuela} becomes the school name', () => {
    expect(fillSchool('Libero a {escuela} y a {escuela}.', 'Dojo')).toBe('Libero a Dojo y a Dojo.')
  })
})

describe('DocumentBody and ConsentSheet', () => {
  it('renders paragraphs and lists, with the school name', () => {
    render(<DocumentBody body={DOCS[0].body} school="Dojo Norte" />)
    expect(screen.getByText(/Libero y eximo a Dojo Norte/)).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })
  it('shows the school logo and every document', () => {
    render(<ConsentSheet school={school} kind="alumno" minor={false} documents={docsFor(DOCS, 'alumno', false)} />)
    expect(screen.getByAltText('Logo de Dojo Norte').getAttribute('src')).toBe(school.logo_url)
    expect(screen.getByRole('heading', { name: /Exoneración de responsabilidad/ })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Uso de imagen \(opcional\)/ })).toBeTruthy()
  })
})

const fill = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('ConsentForm', () => {
  it('an adult signs the trial documents: RUT, emergency contact, each required document and the signature', async () => {
    const onSigned = vi.fn()
    render(<ConsentForm school={school} kind="prueba" documents={DOCS} participant={{ name: 'Pedro Pérez', birth: '1990-05-01' }} onSigned={onSigned} onCancel={() => {}} />)
    expect((screen.getByLabelText('Nombre de quien firma') as HTMLInputElement).value).toBe('Pedro Pérez')
    expect(screen.queryByText('Autorización del apoderado')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/RUT/)
    fill('RUT de quien firma', '11.111.111-1')
    fill('Contacto de emergencia', 'Ana Soto')
    fill('Teléfono de emergencia', '+56 9 1234 5678')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/aceptar: Exoneración de responsabilidad/)
    fireEvent.click(screen.getByRole('switch', { name: /Leí y acepto: Exoneración/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/firma/i)
    fireEvent.click(screen.getByRole('button', { name: 'dibujar firma' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(onSigned).toHaveBeenCalledWith({
      signer_name: 'Pedro Pérez', signer_rut: '11111111-1', signer_relation: 'titular',
      emergency_name: 'Ana Soto', emergency_phone: '+56 9 1234 5678', health_notes: null,
      signature: 'data:image/png;base64,AAAA', documents: [{ id: 'd1', version: 2, accepted: true }], participant_birth: '1990-05-01',
    })
  })

  it('a minor is signed by a parent: the minors document is required, the image one is optional', async () => {
    const onSigned = vi.fn()
    render(<ConsentForm school={school} kind="alumno" documents={DOCS} participant={{ name: 'Tomás Soto', birth: tenYearsAgo(), rut: '44.444.444-4' }} onSigned={onSigned} onCancel={() => {}} />)
    expect((screen.getByLabelText('Nombre de quien firma') as HTMLInputElement).value).toBe('')
    fill('Nombre de quien firma', 'María Soto Rojas')
    fill('RUT de quien firma', '44.444.444-4')
    fill('Contacto de emergencia', 'María Soto')
    fill('Teléfono de emergencia', '+56912345678')
    fireEvent.click(screen.getByRole('switch', { name: /Leí y acepto: Exoneración/ }))
    fireEvent.click(screen.getByRole('button', { name: 'dibujar firma' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/parentesco/i)
    fireEvent.click(screen.getByRole('button', { name: 'Madre' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/RUT del menor/)
    fill('RUT de quien firma', '12.345.678-5')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/Autorización del apoderado/)
    fireEvent.click(screen.getByRole('switch', { name: /Leí y acepto: Autorización del apoderado/ }))
    fill(/Salud/, '  Asma leve  ')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Firmar' })) })
    expect(onSigned).toHaveBeenCalledWith(expect.objectContaining({
      signer_relation: 'madre', signer_rut: '12345678-5', health_notes: 'Asma leve',
      documents: [{ id: 'd1', version: 2, accepted: true }, { id: 'd2', version: 2, accepted: true }, { id: 'd3', version: 2, accepted: false }],
    }))
    expect(onSigned.mock.calls[0][0]).not.toHaveProperty('participant_birth')
  })
})
