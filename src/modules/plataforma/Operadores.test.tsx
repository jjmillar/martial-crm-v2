import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Operator } from './api'

const api = vi.hoisted(() => ({
  fetchOperators: vi.fn(),
  inviteOperator: vi.fn(),
  removeOperator: vi.fn(),
}))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))

import { Operadores } from './Operadores'

beforeAll(() => {
  // jsdom has no <dialog> methods
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})

const root: Operator = { user_id: 'r', username: 'martialroot', email: null, is_root: true, invited_by: null, created_at: '2026-11-18T10:00:00Z', last_sign_in_at: '2026-12-01T10:00:00Z', pending: false, mfa: true }
const ana: Operator = { user_id: 'a', username: 'ana', email: 'ana@correo.cl', is_root: false, invited_by: 'martialroot', created_at: '2026-12-01T10:00:00Z', last_sign_in_at: null, pending: true, mfa: false }

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><Operadores /></QueryClientProvider>)
}

describe('Operadores (platform owner only)', () => {
  beforeEach(() => { vi.clearAllMocks(); api.fetchOperators.mockResolvedValue([root, ana]) })

  it('lists the operators with their state; the owner cannot be removed', async () => {
    mount()
    const anaRow = (await screen.findByText('ana')).closest('li')!
    expect(within(anaRow).getByText('ana@correo.cl')).toBeTruthy()
    expect(within(anaRow).getByText('Invitación enviada')).toBeTruthy()
    expect(within(anaRow).getByRole('button', { name: /Quitar a ana/ })).toBeTruthy()
    const rootRow = screen.getByText('martialroot').closest('li')!
    expect(within(rootRow).getByText('Tú')).toBeTruthy()
    expect(within(rootRow).queryByRole('button', { name: /Quitar/ })).toBeNull()
  })

  it('invites by email and username in a pop-up', async () => {
    api.inviteOperator.mockResolvedValue(undefined)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Invitar administrador/ }))
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'Luis@Correo.cl ' } })
    fireEvent.change(screen.getByLabelText('Nombre de usuario'), { target: { value: 'luis' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enviar invitación' })) })
    expect(api.inviteOperator).toHaveBeenCalledWith({ email: 'luis@correo.cl', username: 'luis' })
  })

  it('checks the fields before sending', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Invitar administrador/ }))
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'nope' } })
    fireEvent.change(screen.getByLabelText('Nombre de usuario'), { target: { value: 'Lu' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enviar invitación' })) })
    expect(api.inviteOperator).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/correo/i)
  })

  it('shows the server error (e.g. the email already has an account)', async () => {
    api.inviteOperator.mockRejectedValue(new Error('Ese correo ya tiene una cuenta en Código Marcial.'))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Invitar administrador/ }))
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'ya@existe.cl' } })
    fireEvent.change(screen.getByLabelText('Nombre de usuario'), { target: { value: 'yaexiste' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enviar invitación' })) })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/ya tiene una cuenta/))
  })

  it('removes after confirming in a pop-up', async () => {
    api.removeOperator.mockResolvedValue(undefined)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Quitar a ana/ }))
    expect(api.removeOperator).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Quitar acceso' })) })
    expect(api.removeOperator).toHaveBeenCalledWith('a')
  })
})
