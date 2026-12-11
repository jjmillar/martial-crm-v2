import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ listCatalog: vi.fn(), listOrders: vi.fn(), placeOrder: vi.fn(), cancelOrder: vi.fn() }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))
vi.mock('../../lib/school', () => ({
  useSchool: () => ({ role: 'alumno', activeSchool: { id: 's1', name: 'Dojo Uno' }, student: { id: 'st1', school_id: 's1', full_name: 'Camila' } }),
}))
vi.mock('../../lib/avatars', () => ({ useAvatarUrl: () => null }))
vi.mock('../pagar/Checkout', () => ({
  PayDialog: ({ paymentId, open }: { paymentId: string | null; open: boolean }) => (open ? <p>Pagando {paymentId}</p> : null),
}))
import { StudentShop } from './StudentShop'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
})

const v = (id: string, label: string, stock: number | null, sort = 0) => ({ id, product_id: id.split('-')[0], school_id: 's1', label, stock, active: true, sort, created_at: '' })
const prod = (id: string, name: string, price: number, variants: ReturnType<typeof v>[]) => ({
  id, name, price, variants, school_id: 's1', description: null, photo_path: null, active: true, sort: 0, created_by: null, created_at: '', updated_at: '',
})
const gi = prod('gi', 'Gi blanco', 45000, [v('gi-a1', 'A1', 0), v('gi-a2', 'A2', 2, 1)])
const agua = prod('agua', 'Agua', 1000, [v('agua-u', '', null)])

const mount = () => render(<QueryClientProvider client={new QueryClient()}><StudentShop /></QueryClientProvider>)

describe('Tienda (student)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    api.listCatalog.mockResolvedValue([gi, agua])
    api.listOrders.mockResolvedValue([])
    api.placeOrder.mockResolvedValue({ orderId: 'o1', paymentId: 'pay1' })
  })

  it('shows the catalog with prices, and a sold-out size cannot be chosen', async () => {
    mount()
    const card = (await screen.findByRole('heading', { name: 'Gi blanco' })).closest('li')!
    expect(within(card).getByText('$45.000')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'A1' })).toBeDisabled()
    expect(within(card).getByRole('button', { name: 'A2' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(card).getByText('Quedan 2')).toBeInTheDocument()
  })

  it('adds to the cart, buys and opens the payment', async () => {
    mount()
    const card = (await screen.findByRole('heading', { name: 'Gi blanco' })).closest('li')!
    fireEvent.click(within(card).getByRole('button', { name: /Agregar/ }))
    const water = screen.getByRole('heading', { name: 'Agua' }).closest('li')!
    fireEvent.click(within(water).getByRole('button', { name: /Agregar/ }))
    fireEvent.click(within(water).getByRole('button', { name: /Agregar/ }))
    expect(screen.getByRole('region', { name: 'Carrito' })).toHaveTextContent('3 productos · $47.000')
    fireEvent.click(screen.getByRole('button', { name: /Ver carrito/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Comprar $47.000' }))
    await waitFor(() => expect(api.placeOrder).toHaveBeenCalledWith('st1', { 'gi-a2': 1, 'agua-u': 2 }))
    expect(await screen.findByText('Pagando pay1')).toBeInTheDocument()
  })

  it('stops adding at the stock', async () => {
    mount()
    const card = (await screen.findByRole('heading', { name: 'Gi blanco' })).closest('li')!
    fireEvent.click(within(card).getByRole('button', { name: /Agregar/ }))
    fireEvent.click(within(card).getByRole('button', { name: /Agregar/ }))
    expect(within(card).getByRole('button', { name: 'Máximo en el carrito' })).toBeDisabled()
  })

  it('shows the server error when stock ran out meanwhile', async () => {
    api.placeOrder.mockRejectedValue(new Error('No queda stock suficiente de un producto. Revisa las cantidades.'))
    mount()
    fireEvent.click(within((await screen.findByRole('heading', { name: 'Agua' })).closest('li')!).getByRole('button', { name: /Agregar/ }))
    fireEvent.click(screen.getByRole('button', { name: /Ver carrito/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Comprar $1.000' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/No queda stock/)
  })

  it('says when the school has nothing for sale', async () => {
    api.listCatalog.mockResolvedValue([])
    mount()
    expect(await screen.findByText('Tu escuela aún no tiene productos')).toBeInTheDocument()
  })

  it('lists my unpaid orders with Pagar', async () => {
    api.listOrders.mockResolvedValue([{
      id: 'o9', school_id: 's1', student_id: 'st1', payment_id: 'pay9', status: 'activo', delivered_at: null, delivered_by: null, cancelled_at: null, cancelled_by: null, created_by: null,
      created_at: '2026-12-10T15:00:00Z', items: [{ id: 'i', name: 'Gi blanco', variant_label: 'A2', unit_price: 45000, qty: 1 }],
      payment: { id: 'pay9', amount: 45000, paid_amount: 0, status: 'pendiente', kind: 'tienda', paid_at: null, method: 'transferencia' }, student: null,
    }])
    mount()
    const row = (await screen.findByText('Gi blanco A2 ×1')).closest('li')!
    expect(within(row).getByText('Por pagar')).toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: /Pagar/ }))
    expect(await screen.findByText('Pagando pay9')).toBeInTheDocument()
  })
})
