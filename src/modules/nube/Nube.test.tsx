import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ loadNube: vi.fn(), uploadFile: vi.fn(), updateFile: vi.fn(), deleteFile: vi.fn(), saveFolder: vi.fn(), deleteFolder: vi.fn(), fileLink: vi.fn(), signedConsent: vi.fn() }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))
import { Nube } from './Nube'
import type { School } from '../../lib/database.types'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
const school = { id: 's', name: 'Dojo Norte', logo_url: null, address: null, city: null } as unknown as School
const MB = 1024 * 1024
const data = (over = {}) => ({
  folders: [{ id: 'fo1', name: 'Contratos' }],
  files: [
    { id: 'f1', folder_id: 'fo1', name: 'Contrato arriendo.pdf', mime: 'application/pdf', size_bytes: 340 * 1024, created_at: '2026-12-05T15:00:00Z', path: 's/x.pdf' },
    { id: 'f2', folder_id: null, name: 'Reglamento.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size_bytes: 1.2 * MB, created_at: '2026-12-06T15:00:00Z', path: 's/y.docx' },
  ],
  usage: { used: 12 * MB, quota: 200 * MB, files: 2 },
  consents: [{ id: 'c1', kind: 'alumno', participant_name: 'Ana Pérez', signer_name: 'María Soto', signer_relation: 'madre', signed_at: '2026-12-01T15:30:00Z' }],
  ...over,
})
const mount = () => render(<QueryClientProvider client={new QueryClient()}><Nube school={school} /></QueryClientProvider>)

describe('Ajustes → Nube', () => {
  beforeEach(() => { vi.clearAllMocks(); api.loadNube.mockResolvedValue(data()); api.updateFile.mockResolvedValue(undefined); api.uploadFile.mockResolvedValue(undefined) })

  it('shows the space used and every folder, with the signed consents in a fixed folder', async () => {
    mount()
    expect(await screen.findByText('12 MB')).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Espacio usado' })).toHaveAttribute('aria-valuemax', String(200 * MB))
    const fixed = screen.getByText('Consentimientos firmados').closest('details')!
    expect(within(fixed).getByText(/fija, no se puede borrar/)).toBeInTheDocument()
    expect(within(fixed).queryByRole('button', { name: /Renombrar o borrar/ })).toBeNull()
    expect(within(fixed).getByText('Consentimiento alumno - Ana Pérez - 2026-12-01.pdf')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Renombrar o borrar la carpeta Contratos/ })).toBeInTheDocument()
    expect(within(screen.getByText('Sin carpeta').closest('details')!).getByText('Reglamento.docx')).toBeInTheDocument()
  })

  it('a consent offers the PDF but no rename, move or delete', async () => {
    mount()
    fireEvent.click(await screen.findByText('Consentimiento alumno - Ana Pérez - 2026-12-01.pdf'))
    expect(screen.getByRole('button', { name: /Descargar PDF/ })).toBeInTheDocument()
    expect(screen.queryByLabelText('Nombre')).toBeNull()
    expect(screen.queryByRole('button', { name: /Borrar/ })).toBeNull()
  })

  it('renames a file and moves it out of its folder', async () => {
    mount()
    fireEvent.click(await screen.findByText('Contrato arriendo.pdf'))
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Contrato 2027.pdf' } })
    fireEvent.change(screen.getByLabelText('Carpeta'), { target: { value: '' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
    expect(api.updateFile).toHaveBeenCalledWith('f1', 'Contrato 2027.pdf', null)
  })

  it('refuses names with slashes', async () => {
    mount()
    fireEvent.click(await screen.findByText('Contrato arriendo.pdf'))
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'a/b.pdf' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/barras/)
    expect(api.updateFile).not.toHaveBeenCalled()
  })

  it('uploads only the files that pass the checks, into the chosen folder', async () => {
    mount()
    await screen.findByText('12 MB')
    const good = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], 'Seguro.pdf')
    const bad = new File([new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c])], 'pagina.html')
    fireEvent.change(screen.getByLabelText(/Subir archivos/), { target: { files: [good, bad] } })
    expect(await screen.findByText(/ese tipo de archivo no se acepta/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subir' })).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Guardar en'), { target: { value: 'fo1' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Subir' })) })
    expect(api.uploadFile).toHaveBeenCalledTimes(1)
    expect(api.uploadFile).toHaveBeenCalledWith('s', good, 'pdf', 'application/pdf', 'fo1')
  })

  it('does not upload when there is no space left', async () => {
    api.loadNube.mockResolvedValue(data({ usage: { used: 200 * MB, quota: 200 * MB, files: 2 } }))
    mount()
    expect(await screen.findByText(/casi llena/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Subir archivos/), { target: { files: [new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'x.pdf')] } })
    expect(await screen.findByText(/No hay espacio/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Subir' })).toBeDisabled()
  })
})
