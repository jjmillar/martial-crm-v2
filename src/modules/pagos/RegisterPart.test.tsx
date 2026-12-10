import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ registerPart: vi.fn() }))
vi.mock('../pagar/api', async (orig) => ({ ...(await orig<typeof import('../pagar/api')>()), ...api }))
import { RegisterPartDialog } from './RegisterPart'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})
const onDone = vi.fn()
const mount = (balance = 20000) => render(
  <QueryClientProvider client={new QueryClient()}>
    <RegisterPartDialog open paymentId="p1" balance={balance} onClose={() => {}} onDone={onDone} />
  </QueryClientProvider>,
)

describe('Registrar abono (school)', () => {
  beforeEach(() => { vi.clearAllMocks(); api.registerPart.mockResolvedValue(undefined) })

  it('offers only transfer and cash, and starts with the whole balance', () => {
    mount()
    expect(screen.getByRole('button', { name: 'Transferencia' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Efectivo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tarjeta|Otro/ })).toBeNull()
    expect(screen.getByLabelText(/Monto del abono/)).toHaveValue('$20.000')
    expect(screen.getByText(/Falta \$20\.000/)).toBeInTheDocument()
  })

  it('registers a cash part with a note', async () => {
    mount()
    fireEvent.change(screen.getByLabelText(/Monto del abono/), { target: { value: '8000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Efectivo' }))
    fireEvent.change(screen.getByLabelText(/Nota/), { target: { value: 'Pagó en recepción' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar abono de $8.000' }))
    await waitFor(() => expect(api.registerPart).toHaveBeenCalledWith('p1', 8000, 'efectivo', 'Pagó en recepción'))
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('Abono de $8.000 registrado. Falta $12.000.'))
  })

  it('says when the part pays it all', async () => {
    mount(5000)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar abono de $5.000' }))
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('Abono de $5.000 registrado. El pago quedó pagado.'))
  })

  it('refuses more than the balance, without calling the server', () => {
    mount()
    fireEvent.change(screen.getByLabelText(/Monto del abono/), { target: { value: '25000' } })
    expect(screen.getByText('No puede superar el saldo de $20.000.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Registrar abono/ })).toBeDisabled()
    expect(api.registerPart).not.toHaveBeenCalled()
  })

  it('shows the server error', async () => {
    api.registerPart.mockRejectedValue(new Error('El alumno avisó un pago que está en revisión: apruébalo o recházalo primero (Tareas).'))
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar abono de $20.000' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/en revisión/)
  })
})
