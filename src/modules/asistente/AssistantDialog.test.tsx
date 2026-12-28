import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantDialog } from './AssistantDialog'

const ask = vi.fn()
const forget = vi.fn()
const navigate = vi.fn()
const school = { role: 'admin', activeSchool: { id: 'sc1', name: 'Dojo Uno' }, student: null }
vi.mock('./api', () => ({ ask: (...a: unknown[]) => ask(...a), forget: (...a: unknown[]) => forget(...a) }))
vi.mock('../../lib/school', () => ({ useSchool: () => school }))
vi.mock('../../lib/nav', () => ({ useNavigate: () => navigate }))

const rows = Array.from({ length: 14 }, (_, i) => [`Alumno ${i + 1}`, 'Mensualidad', '$30.000', '10-12-2026', 'Vencido'])
beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  sessionStorage.clear(); ask.mockReset(); forget.mockReset(); navigate.mockReset() })
const open = (props: Partial<Parameters<typeof AssistantDialog>[0]> = {}) => render(<AssistantDialog open onClose={vi.fn()} {...props} />)

describe('Asistente', () => {
  it('opens with suggestions for the role', () => {
    open()
    expect(screen.getByRole('heading', { name: 'Asistente' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '¿Quién tiene pagos vencidos?' })).toBeTruthy()
  })

  it('asks, then shows the answer, the report (10 rows + Mostrar más) and the link', async () => {
    ask.mockResolvedValue({
      thread_id: 't1',
      reply: { text: 'Hay **14** pagos vencidos.', tables: [{ title: 'Pagos vencidos (14)', columns: ['Alumno', 'Concepto', 'Saldo', 'Vence', 'Estado'], rows }], links: [{ label: 'Contabilidad', path: '/app/contabilidad' }] },
    })
    open()
    fireEvent.click(screen.getByRole('button', { name: '¿Quién tiene pagos vencidos?' }))
    expect(await screen.findByText('14', { selector: 'strong' })).toBeTruthy()
    expect(ask).toHaveBeenCalledWith({ schoolId: 'sc1', studentId: null, threadId: null, message: '¿Quién tiene pagos vencidos?' })
    expect(screen.getByRole('heading', { name: 'Pagos vencidos (14)' })).toBeTruthy()
    expect(screen.getAllByText(/^Alumno \d+$/)).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: /Mostrar más/ }))
    expect(screen.getAllByText(/^Alumno \d+$/)).toHaveLength(14)
    expect(screen.getByRole('button', { name: /Descargar CSV/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Llévame a Contabilidad/ }))
    expect(navigate).toHaveBeenCalledWith('/app/contabilidad')
  })

  it('keeps the conversation: the next question goes with the same thread', async () => {
    ask.mockResolvedValueOnce({ thread_id: 't1', reply: { text: 'Uno.', tables: [], links: [] } })
    ask.mockResolvedValueOnce({ thread_id: 't1', reply: { text: 'Dos.', tables: [], links: [] } })
    open()
    const box = screen.getByRole('textbox', { name: 'Tu pregunta' })
    fireEvent.change(box, { target: { value: 'primera' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    await screen.findByText('Uno.')
    fireEvent.change(box, { target: { value: 'segunda' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await screen.findByText('Dos.')
    expect(ask).toHaveBeenLastCalledWith(expect.objectContaining({ threadId: 't1', message: 'segunda' }))
  })

  it('shows errors and lets you start over', async () => {
    ask.mockRejectedValueOnce(new Error('Llegaste al límite de preguntas por ahora.'))
    open()
    fireEvent.click(screen.getByRole('button', { name: '¿Cómo va el mes?' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/límite/)
    ask.mockResolvedValueOnce({ thread_id: 't9', reply: { text: 'Bien.', tables: [], links: [] } })
    fireEvent.click(screen.getByRole('button', { name: '¿Cómo va el mes?' }))
    await screen.findByText('Bien.')
    fireEvent.click(screen.getByRole('button', { name: 'Nueva conversación' }))
    await waitFor(() => expect(screen.queryByText('Bien.')).toBeNull())
    expect(forget).toHaveBeenCalledWith('t9')
  })

  it('the robot speaks in speech bubbles: one robot per turn, none in the title', async () => {
    let done: (v: unknown) => void = () => {}
    ask.mockReturnValue(new Promise((r) => { done = r }))
    const { container } = open()
    expect(container.querySelector('.asst__head .asst-avatar')).toBeNull()
    expect(container.querySelectorAll('.asst-avatar')).toHaveLength(1)
    expect(container.querySelector('.asst__empty .asst__turn .asst__say')?.textContent).toMatch(/no cambio nada/)
    fireEvent.click(screen.getByRole('button', { name: '¿Cómo va el mes?' }))
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(container.querySelector('.asst__busy .asst-avatar')).toBeTruthy()
    expect(container.querySelector('.asst__busy .asst__say')).toBeTruthy()
    done({ thread_id: 't3', reply: { text: 'Va bien.', tables: [], links: [] } })
    await screen.findByText('Va bien.')
    expect(container.querySelector('.asst__turn .asst__say')?.textContent).toMatch('Va bien.')
    expect(container.querySelectorAll('.asst-avatar')).toHaveLength(1)
    for (const h of container.querySelectorAll('.asst-avatar .asst-mark')) expect(h.getAttribute('aria-hidden')).toBe('true')
  })

  it('a first question from Inicio is sent when it opens', async () => {
    ask.mockResolvedValue({ thread_id: 't2', reply: { text: 'Hecho.', tables: [], links: [] } })
    open({ initialQuestion: 'resumen del mes' })
    await screen.findByText('Hecho.')
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ message: 'resumen del mes' }))
  })
})
