import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Torneos } from './Torneos'
import { newDoc, type RosterStudent, type TournamentDoc } from './doc'
import type { TournamentRow } from './api'

const db = { rows: [] as TournamentRow[], roster: [] as RosterStudent[] }
const api = { create: vi.fn(), save: vi.fn(), remove: vi.fn() }
vi.mock('./api', async (orig) => ({
  ...(await orig<typeof import('./api')>()),
  listTournaments: async () => db.rows,
  listRoster: async () => db.roster,
  createTournament: (...a: unknown[]) => api.create(...a),
  saveTournament: (...a: unknown[]) => api.save(...a),
  deleteTournament: (...a: unknown[]) => api.remove(...a),
}))
vi.mock('../../artes/api', async (orig) => ({
  ...(await orig<typeof import('../../artes/api')>()),
  listArts: async () => [{ id: 'bjj', school_id: 's1', name: 'BJJ', template_key: 'bjj', position: 0, active: true, belts: [
    { id: 'b1', name: 'Blanco', position: 0, track: 'adultos' }, { id: 'b2', name: 'Azul', position: 1, track: 'adultos' },
  ] }],
}))

const row = (doc: TournamentDoc, id = 't1', created_by = 'u1'): TournamentRow => ({ id, name: 'Copa Verano', held_on: '2027-01-15', created_by, updated_at: '2026-12-29T10:00:00Z', data: doc })
const guest = (name: string, age: number, extra: Partial<TournamentDoc['participants'][number]> = {}) => ({
  id: `p-${name}`, kind: 'invitado' as const, name, age, belt: null, beltRank: null, weight: null, gender: null, club: null, categoryId: null, ...extra,
})
const wrap = (props: Partial<{ canManage: boolean }> = {}) =>
  render(<QueryClientProvider client={new QueryClient()}><Torneos schoolId="s1" userId="u1" canManage={false} {...props} /></QueryClientProvider>)
const lastSaved = (): TournamentDoc => api.save.mock.calls.at(-1)![1].data

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
  db.rows = []; db.roster = []
  localStorage.clear(); sessionStorage.clear()
  for (const f of Object.values(api)) { f.mockReset(); f.mockResolvedValue(undefined) }
  api.create.mockResolvedValue('t-new')
})

describe('Herramientas → Torneos', () => {
  it('creates a tournament with a name, date and format', async () => {
    wrap()
    expect(await screen.findByText(/Todavía no hay torneos/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Nuevo torneo/ }))
    fireEvent.change(screen.getByLabelText('Nombre del torneo'), { target: { value: 'Copa Kids' } })
    fireEvent.change(screen.getByLabelText('Formato'), { target: { value: 'liga' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear torneo' }))
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('s1', 'Copa Kids', expect.any(String), expect.objectContaining({ format: 'liga', participants: [] })))
  })

  it('adds a guest created right there and a student from the school', async () => {
    db.rows = [row(newDoc())]
    db.roster = [{ id: 'st1', name: 'Ana Pérez', birthDate: '2015-03-01', weight: 32.5, gender: 'femenino', belt: 'Blanco', beltRank: 0 }]
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir: Copa Verano' }))
    fireEvent.click(screen.getByRole('button', { name: /Agregar invitado/ }))
    const dlg = screen.getByRole('dialog', { name: 'Agregar invitado' })
    fireEvent.change(within(dlg).getByLabelText('Nombre'), { target: { value: 'Pedro Invitado' } })
    fireEvent.change(within(dlg).getByLabelText('Edad'), { target: { value: '25' } })
    fireEvent.change(within(dlg).getByLabelText('Club'), { target: { value: 'Dojo Sur' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByText('Pedro Invitado')).toBeTruthy()
    expect(screen.getByText(/Invitado · Dojo Sur · 25 años/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Buscar alumno'), { target: { value: 'ana' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar: Ana Pérez' }))
    expect(screen.getByText(/11 años · Blanco · 32,5 kg · Mujer/)).toBeTruthy()
    await waitFor(() => expect(lastSaved().participants.map((p) => p.name)).toEqual(['Pedro Invitado', 'Ana Pérez']), { timeout: 2500 })
    expect(lastSaved().participants[1]).toMatchObject({ kind: 'alumno', studentId: 'st1', age: 11, gender: 'F' })
  })

  it('creates the usual age categories and places everyone with "Repartir"', async () => {
    db.rows = [row({ ...newDoc(), participants: [guest('Niña', 10), guest('Adulto', 25), guest('Sin edad', null as unknown as number)] })]
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir: Copa Verano' }))
    fireEvent.click(screen.getByRole('button', { name: 'Por edad' }))
    for (const n of ['Infantil', 'Juvenil', 'Adulto', 'Master']) expect(screen.getAllByText(n).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Repartir en categorías/ }))
    expect(screen.getByText(/1 sin categoría/)).toBeTruthy()
    await waitFor(() => {
      const d = lastSaved()
      const cat = (n: string) => d.categories.find((c) => c.name === n)!.id
      expect(d.participants.map((p) => p.categoryId)).toEqual([cat('Infantil'), cat('Adulto'), null])
    }, { timeout: 2500 })
  })

  it('draws a bracket at random, records winners up to the podium', async () => {
    const doc = newDoc()
    doc.categories = [{ id: 'c1', name: 'Absoluto', ageMin: null, ageMax: null, belts: [], weightMin: null, weightMax: null, gender: null, format: null }]
    doc.participants = ['Ana', 'Bea', 'Caro', 'Dani'].map((n) => guest(n, 20, { categoryId: 'c1' }))
    db.rows = [row(doc)]
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir: Copa Verano' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sortear: Absoluto' }))
    const draw = screen.getByRole('region', { name: 'Llaves: Absoluto' })
    expect(within(draw).getByText('Semifinal')).toBeTruthy()
    expect(within(draw).getByText('Final')).toBeTruthy()
    // win both semifinals with the first name of each match, then the final
    for (const m of within(draw).getAllByRole('group', { name: /^Semifinal/ })) fireEvent.click(within(m).getAllByRole('button')[0])
    const final = within(draw).getByRole('group', { name: /^Final/ })
    const finalist = within(final).getAllByRole('button')[0].textContent!
    fireEvent.click(within(final).getAllByRole('button')[0])
    expect(within(draw).getByText(/1° lugar/).closest('li')!.textContent).toContain(finalist)
    expect((screen.queryByRole('button', { name: 'Sortear: Absoluto' }))).toBeNull()
    await waitFor(() => expect(lastSaved().draws.c1.matches.some((m) => m.winner)).toBe(true), { timeout: 2500 })
  })

  it('a league shows the table and allows draws', async () => {
    const doc = newDoc('liga')
    doc.categories = [{ id: 'c1', name: 'Kids', ageMin: null, ageMax: null, belts: [], weightMin: null, weightMax: null, gender: null, format: null }]
    doc.participants = ['Ana', 'Bea', 'Caro'].map((n) => guest(n, 10, { categoryId: 'c1' }))
    db.rows = [row(doc)]
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir: Copa Verano' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sortear: Kids' }))
    const draw = screen.getByRole('region', { name: 'Llaves: Kids' })
    expect(within(draw).getAllByRole('group', { name: /^Fecha/ })).toHaveLength(3)
    fireEvent.click(within(within(draw).getAllByRole('group', { name: /^Fecha/ })[0]).getByRole('button', { name: 'Empate' }))
    const table = within(draw).getByRole('table')
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    expect(within(table).getAllByText('1').length).toBeGreaterThan(0)
  })

  it('only the creator or an admin can delete a tournament', async () => {
    db.rows = [row(newDoc(), 't1', 'u2')]
    const { unmount } = wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir: Copa Verano' }))
    expect(screen.queryByRole('button', { name: 'Eliminar torneo' })).toBeNull()
    unmount(); sessionStorage.clear()
    wrap({ canManage: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir: Copa Verano' }))
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar torneo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('t1'))
  })
})
