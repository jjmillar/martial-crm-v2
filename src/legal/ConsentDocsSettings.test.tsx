import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ listConsentDocuments: vi.fn(), saveConsentDocument: vi.fn(), deleteConsentDocument: vi.fn() }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))
import { ConsentDocsSettings } from './ConsentDocsSettings'
import type { School } from '../lib/database.types'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
const school = { id: 's', name: 'Dojo Norte', logo_url: null, address: null, city: null } as unknown as School
const doc = { id: 'd1', title: 'Exoneración de responsabilidad', body: 'Libero y eximo a {escuela} de responsabilidad.', audiences: ['prueba', 'alumno'], required: true, version: 3, position: 1, active: true }
const mount = () => render(<QueryClientProvider client={new QueryClient()}><ConsentDocsSettings school={school} /></QueryClientProvider>)

describe('Ajustes → Consentimientos informados', () => {
  beforeEach(() => { vi.clearAllMocks(); api.listConsentDocuments.mockResolvedValue([doc]); api.saveConsentDocument.mockResolvedValue(undefined); api.deleteConsentDocument.mockResolvedValue(undefined) })

  it('lists each document with who signs it', async () => {
    mount()
    const row = (await screen.findByText('Exoneración de responsabilidad')).closest('button')!
    expect(row.textContent).toMatch(/Clase de prueba/)
    expect(row.textContent).toMatch(/Cuenta de alumno/)
  })

  it('creates a document for minors only, optional', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo documento/ }))
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Reglamento kids' } })
    fireEvent.change(screen.getByLabelText('Texto'), { target: { value: 'El apoderado retira al menor al terminar la clase.' } })
    fireEvent.click(screen.getByRole('switch', { name: /^Cuenta de alumno/ }))
    fireEvent.click(screen.getByRole('switch', { name: /Menores de edad/ }))
    fireEvent.click(screen.getByRole('switch', { name: /^Obligatorio/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
    expect(api.saveConsentDocument).toHaveBeenCalledWith('s', null, { title: 'Reglamento kids', body: 'El apoderado retira al menor al terminar la clase.', audiences: ['menor'], required: false, active: true }, false, 2)
  })

  it('needs someone to sign it', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo documento/ }))
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Sin firmantes' } })
    fireEvent.change(screen.getByLabelText('Texto'), { target: { value: 'Un texto suficientemente largo.' } })
    fireEvent.click(screen.getByRole('switch', { name: /^Cuenta de alumno/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
    expect(api.saveConsentDocument).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/quién debe firmarlo/)
  })

  it('editing the text can ask everyone to sign again; deleting asks first', async () => {
    mount()
    fireEvent.click(await screen.findByText('Exoneración de responsabilidad'))
    expect(screen.queryByRole('switch', { name: /firmen de nuevo/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('Texto'), { target: { value: 'Libero y eximo a {escuela} de toda responsabilidad.' } })
    fireEvent.click(screen.getByRole('switch', { name: /firmen de nuevo/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
    expect(api.saveConsentDocument).toHaveBeenCalledWith('s', doc, expect.objectContaining({ body: 'Libero y eximo a {escuela} de toda responsabilidad.' }), true, 2)
    fireEvent.click(await screen.findByText('Exoneración de responsabilidad'))
    fireEvent.click(screen.getByRole('button', { name: /Borrar$/ }))
    expect(api.deleteConsentDocument).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Borrar documento' })) })
    expect(api.deleteConsentDocument).toHaveBeenCalledWith('d1')
  })
})
