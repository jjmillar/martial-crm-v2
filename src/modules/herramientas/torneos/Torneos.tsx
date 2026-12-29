import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { Icon } from '../../../ui/Icon'
import { Modal } from '../../../ui/Modal'
import { Toggle } from '../../../ui/Toggle'
import { ShowMore } from '../../../ui/ShowMore'
import { useShowMore } from '../../../ui/useShowMore'
import { usePersisted } from '../../../lib/persist'
import { artsKey, listArts, type Art } from '../../artes/api'
import { FORMATS, assignCategories, commonCategories, hasResults, makeDraw, newId, setResult, type Category, type Format, type Gender, type Participant } from './engine'
import {
  LIMITS, entrants, formatLabel, formatOf, fromStudent, isStale, newCategory, newDoc, participantText, rulesText, type TournamentDoc,
} from './doc'
import { createTournament, deleteTournament, listRoster, listTournaments, nameError, rosterKey, saveTournament, tournamentsKey, type TournamentRow } from './api'
import { DrawView } from './DrawView'
import { useFullscreen } from '../useFullscreen'

// Herramientas → Torneos (odd/tasks/herramientas.md S3). The list of the school's tournaments; opening one shows it in
// place as one page: data, categories, participants (students and guests), and the draw of each category.

type Props = { schoolId: string; userId: string | null; canManage: boolean }

const today = () => new Date().toLocaleDateString('sv-SE')
const dateFmt = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium' })
const showDate = (d: string | null) => (d ? dateFmt.format(new Date(`${d}T12:00:00`)) : 'Sin fecha')

export function Torneos({ schoolId, userId, canManage }: Props) {
  const list = useQuery({ queryKey: tournamentsKey(schoolId), queryFn: () => listTournaments(schoolId) })
  const [openId, setOpenId] = usePersisted<string | null>(`tools.tournament.${schoolId}`, null, 'session')
  const open = openId ? list.data?.find((t) => t.id === openId) : undefined

  if (open) {
    return <Editor key={open.id} row={open} schoolId={schoolId} canDelete={canManage || (userId !== null && open.created_by === userId)} onClose={() => setOpenId(null)} />
  }
  return <TournamentList schoolId={schoolId} list={list} onOpen={setOpenId} />
}

// ---- List + new ----------------------------------------------------------------------------------------------------------

function TournamentList({ schoolId, list, onOpen }: { schoolId: string; list: UseQueryResult<TournamentRow[]>; onOpen: (id: string) => void }) {
  const qc = useQueryClient()
  const { shown, more } = useShowMore('tools.tournaments', 10)
  const [form, setForm] = useState<{ name: string; date: string; format: Format } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: (f: { name: string; date: string; format: Format }) => createTournament(schoolId, f.name, f.date, newDoc(f.format)),
    onMutate: () => setError(null),
    onSuccess: async (id) => { setForm(null); await qc.invalidateQueries({ queryKey: tournamentsKey(schoolId) }); onOpen(id) },
    onError: (e: Error) => setError(e.message),
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    const p = nameError(form.name)
    if (p) return setError(p)
    create.mutate(form)
  }
  const rows = list.data ?? []
  return (
    <div className="trn">
      <p className="hint">Llaves, ligas o grupos con tus alumnos e invitados. El sorteo es al azar y se guarda para todo el equipo.</p>
      {form === null ? (
        <button type="button" className="btn trn__new" onClick={() => { setError(null); setForm({ name: '', date: today(), format: 'eliminacion' }) }}>
          <Icon name="plus" size={16} /> Nuevo torneo
        </button>
      ) : (
        <form className="trn__create" onSubmit={submit} noValidate>
          <div className="field field--wide">
            <label htmlFor="trn-new-name">Nombre del torneo</label>
            <input id="trn-new-name" className="input" autoFocus maxLength={LIMITS.name} placeholder="Ej: Copa de Verano 2027" value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="trn-new-date">Fecha</label>
            <input id="trn-new-date" className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="trn-new-format">Formato</label>
            <select id="trn-new-format" className="input" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as Format })}>
              {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </div>
          <span className="form-actions">
            <button type="submit" className="btn" disabled={create.isPending}>{create.isPending ? 'Creando…' : 'Crear torneo'}</button>
            <button type="button" className="btn btn--ghost" onClick={() => { setForm(null); setError(null) }}>Cancelar</button>
          </span>
        </form>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {list.isLoading && <p className="hint">Cargando…</p>}
      {list.isError && <p className="alert">No se pudieron cargar los torneos.</p>}
      {list.isSuccess && rows.length === 0 && <p className="hint">Todavía no hay torneos.</p>}
      {rows.length > 0 && (
        <ul className="tmr__list">
          {rows.slice(0, shown).map((t) => (
            <li key={t.id} className="tmr__item">
              <span className="tmr__item-text">
                <strong>{t.name}</strong>
                <span className="hint">{showDate(t.held_on)} · {t.data.participants.length} participantes · {t.data.categories.length} {t.data.categories.length === 1 ? 'categoría' : 'categorías'}</span>
              </span>
              <button type="button" className="btn btn--ghost btn--sm" aria-label={`Abrir: ${t.name}`} onClick={() => onOpen(t.id)}>Abrir</button>
            </li>
          ))}
        </ul>
      )}
      <ShowMore shown={shown} total={rows.length} onMore={more} noun="torneos" />
    </div>
  )
}

// ---- Editor --------------------------------------------------------------------------------------------------------------

function Editor({ row, schoolId, canDelete, onClose }: { row: TournamentRow; schoolId: string; canDelete: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [doc, setDoc] = useState<TournamentDoc>(row.data)
  const [name, setName] = useState(row.name)
  const [heldOn, setHeldOn] = useState(row.held_on ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const arts = useQuery({ queryKey: artsKey(schoolId), queryFn: () => listArts(schoolId) })
  const art = arts.data?.find((a) => a.id === doc.artId) ?? null

  // Autosave: every change is saved shortly after the last edit (and right away when leaving).
  const save = useMutation({
    mutationFn: (v: { name: string; held_on: string | null; data: TournamentDoc }) => saveTournament(row.id, v),
    onSuccess: (_r, v) => {
      qc.setQueryData<TournamentRow[]>(tournamentsKey(schoolId), (old) => old?.map((t) => (t.id === row.id ? { ...t, ...v } : t)))
    },
  })
  const pending = useRef<{ name: string; held_on: string | null; data: TournamentDoc } | null>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (nameError(name)) return
    pending.current = { name, held_on: heldOn || null, data: doc }
    const t = setTimeout(() => { if (pending.current) { save.mutate(pending.current); pending.current = null } }, 600)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save.mutate is stable enough; only content changes trigger a save
  }, [doc, name, heldOn])
  const leave = () => { if (pending.current) save.mutate(pending.current); onClose() }

  const remove = useMutation({
    mutationFn: () => deleteTournament(row.id),
    onSuccess: async () => { pending.current = null; await qc.invalidateQueries({ queryKey: tournamentsKey(schoolId) }); onClose() },
    onError: (e: Error) => setError(e.message),
  })

  const update = (fn: (d: TournamentDoc) => TournamentDoc) => setDoc((d) => fn(d))
  const status = save.isPending ? 'Guardando…' : save.isError ? (save.error as Error).message : save.isSuccess ? 'Guardado' : null
  const formats = new Set([doc.format, ...doc.categories.map((c) => formatOf(doc, c))])

  return (
    <div className="trn trn--open">
      <div className="trn__bar">
        <button type="button" className="btn btn--ghost btn--sm" onClick={leave}><Icon name="back" size={16} /> Torneos</button>
        {status && <span className={save.isError ? 'alert' : 'hint'} role="status">{status}</span>}
      </div>

      <section className="trn__sec" aria-labelledby="trn-data-h">
        <h4 className="trn__h" id="trn-data-h">Datos</h4>
        <div className="trn__grid">
          <div className="field field--wide">
            <label htmlFor="trn-name">Nombre del torneo</label>
            <input id="trn-name" className="input" maxLength={LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="trn-date">Fecha</label>
            <input id="trn-date" className="input" type="date" value={heldOn} onChange={(e) => setHeldOn(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="trn-format">Formato</label>
            <select id="trn-format" className="input" value={doc.format} onChange={(e) => update((d) => ({ ...d, format: e.target.value as Format }))}>
              {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="trn-art">Arte marcial</label>
            <select id="trn-art" className="input" value={doc.artId ?? ''} onChange={(e) => update((d) => ({ ...d, artId: e.target.value || null }))}>
              <option value="">Sin arte (cinturón de la ficha)</option>
              {arts.data?.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        </div>
        {nameError(name) && <p className="alert" role="alert">{nameError(name)}</p>}
        <div className="trn__opts">
          {(formats.has('eliminacion') || formats.has('grupos')) && (
            <Toggle checked={doc.options.thirdPlace} onChange={(v) => update((d) => ({ ...d, options: { ...d.options, thirdPlace: v } }))}
              label="Pelea por el 3er lugar" hint="Sin ella, los dos que pierden en semifinal comparten el 3er lugar" />
          )}
          {(formats.has('liga') || formats.has('grupos')) && (
            <div className="trn__points" role="group" aria-label="Puntos por partido">
              {(['win', 'draw', 'loss'] as const).map((k) => (
                <div key={k} className="field">
                  <label htmlFor={`trn-pts-${k}`}>{k === 'win' ? 'Puntos por victoria' : k === 'draw' ? 'Por empate' : 'Por derrota'}</label>
                  <input id={`trn-pts-${k}`} className="input" type="number" min={0} max={10} value={doc.options.points[k]}
                    onChange={(e) => update((d) => ({ ...d, options: { ...d.options, points: { ...d.options.points, [k]: clampInt(e.target.value, 0, 10) } } }))} />
                </div>
              ))}
            </div>
          )}
          {formats.has('grupos') && (
            <div className="trn__points">
              <div className="field">
                <label htmlFor="trn-gsize">Participantes por grupo</label>
                <input id="trn-gsize" className="input" type="number" min={3} max={6} value={doc.options.groupSize}
                  onChange={(e) => update((d) => ({ ...d, options: { ...d.options, groupSize: clampInt(e.target.value, 3, 6) } }))} />
              </div>
              <div className="field">
                <label htmlFor="trn-adv">Pasan de cada grupo</label>
                <select id="trn-adv" className="input" value={doc.options.advance}
                  onChange={(e) => update((d) => ({ ...d, options: { ...d.options, advance: Number(e.target.value) as 1 | 2 } }))}>
                  <option value={1}>El primero</option>
                  <option value={2}>Los dos primeros</option>
                </select>
              </div>
            </div>
          )}
        </div>
      </section>

      <Categories doc={doc} art={art} update={update} />
      <Participants doc={doc} art={art} schoolId={schoolId} heldOn={heldOn || null} update={update} />
      <Draws doc={doc} update={update} />

      <section className="trn__sec trn__danger">
        {error && <p className="alert" role="alert">{error}</p>}
        {canDelete && !confirmDelete && (
          <button type="button" className="btn btn--ghost" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={16} /> Eliminar torneo</button>
        )}
        {confirmDelete && (
          <div className="tmr__confirm" role="group" aria-label="Confirmar eliminación">
            <p className="hint">¿Eliminar «{name}»? Se borran sus categorías, participantes y resultados para todo el equipo.</p>
            <span className="form-actions">
              <button type="button" className="btn btn--danger" disabled={remove.isPending} onClick={() => remove.mutate()}>Sí, eliminar</button>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirmDelete(false)}>Cancelar</button>
            </span>
          </div>
        )}
      </section>
    </div>
  )
}

function clampInt(v: string, min: number, max: number) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
}
const numOrNull = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v.replace(',', '.'))) ? null : Number(v.replace(',', '.')))

/** The art's belt names in order (adults first, then kids), without repeats. */
function beltNames(art: Art | null): string[] {
  if (!art) return []
  const sorted = [...art.belts].sort((a, b) => (a.track === b.track ? a.position - b.position : a.track === 'adultos' ? -1 : 1))
  return [...new Set(sorted.map((b) => b.name))]
}

type Update = (fn: (d: TournamentDoc) => TournamentDoc) => void

// ---- Categories ----------------------------------------------------------------------------------------------------------

function Categories({ doc, art, update }: { doc: TournamentDoc; art: Art | null; update: Update }) {
  const [editing, setEditing] = useState<{ cat: Category; isNew: boolean } | null>(null)
  const belts = beltNames(art)
  const count = (id: string) => doc.participants.filter((p) => p.categoryId === id).length
  const add = (cs: Category[]) => update((d) => ({ ...d, categories: [...d.categories, ...cs].slice(0, LIMITS.categories) }))
  const saveCat = (c: Category) => update((d) => {
    const exists = d.categories.some((x) => x.id === c.id)
    const draws = { ...d.draws }
    if (exists && formatOf(d, d.categories.find((x) => x.id === c.id)!) !== formatOf(d, c)) delete draws[c.id] // format changed: draw again
    return { ...d, draws, categories: exists ? d.categories.map((x) => (x.id === c.id ? c : x)) : [...d.categories, c] }
  })
  const removeCat = (id: string) => update((d) => {
    const draws = { ...d.draws }
    delete draws[id]
    return { ...d, draws, categories: d.categories.filter((c) => c.id !== id), participants: d.participants.map((p) => (p.categoryId === id ? { ...p, categoryId: null } : p)) }
  })

  return (
    <section className="trn__sec" aria-labelledby="trn-cat-h">
      <h4 className="trn__h" id="trn-cat-h">Categorías <span className="hint">{doc.categories.length}</span></h4>
      <p className="hint">Cada categoría tiene sus reglas (edad, cinturón, peso, género); las que dejes vacías no ponen límite. Empieza con un set y ajústalo.</p>
      <div className="pick-chips" role="group" aria-label="Categorías comunes">
        <button type="button" className="pick-chip" onClick={() => add(commonCategories('edad'))}>Por edad</button>
        <button type="button" className="pick-chip" disabled={!belts.length} title={belts.length ? undefined : 'Elige el arte marcial del torneo'} onClick={() => add(commonCategories('cinturon', belts))}>Por cinturón</button>
        <button type="button" className="pick-chip" onClick={() => add(commonCategories('peso'))}>Por peso</button>
        <button type="button" className="pick-chip" onClick={() => setEditing({ cat: newCategory(doc.categories.length ? 'Nueva categoría' : 'Absoluto'), isNew: true })}>
          <Icon name="plus" size={14} /> Otra categoría
        </button>
      </div>
      {doc.categories.length === 0 && <p className="hint">Sin categorías todavía. Para que todos compitan juntos, crea una sola («Otra categoría») sin reglas.</p>}
      {doc.categories.length > 0 && (
        <ul className="tmr__list">
          {doc.categories.map((c) => (
            <li key={c.id} className="tmr__item">
              <span className="tmr__item-text">
                <strong>{c.name}</strong>
                <span className="hint">{rulesText(c)} · {count(c.id)} {count(c.id) === 1 ? 'participante' : 'participantes'}{c.format ? ` · ${formatLabel(c.format)}` : ''}</span>
              </span>
              <span className="tmr__item-tools">
                <button type="button" className="icon-btn" aria-label={`Editar categoría: ${c.name}`} onClick={() => setEditing({ cat: c, isNew: false })}><Icon name="edit" size={18} /></button>
                <button type="button" className="icon-btn" aria-label={`Quitar categoría: ${c.name}`} onClick={() => removeCat(c.id)}><Icon name="trash" size={18} /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} labelledBy="trn-cat-dlg">
        {editing && <CategoryForm key={editing.cat.id} cat={editing.cat} belts={belts} defaultFormat={doc.format} title={editing.isNew ? 'Nueva categoría' : 'Editar categoría'}
          onCancel={() => setEditing(null)} onSave={(c) => { saveCat(c); setEditing(null) }} />}
      </Modal>
    </section>
  )
}

function CategoryForm({ cat, belts, defaultFormat, title, onSave, onCancel }: {
  cat: Category; belts: string[]; defaultFormat: Format; title: string; onSave: (c: Category) => void; onCancel: () => void
}) {
  const [c, setC] = useState(cat)
  const [beltText, setBeltText] = useState(cat.belts.join(', '))
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<Category>) => setC({ ...c, ...patch })
  const num = (v: number | null) => (v == null ? '' : String(v))
  function submit(e: FormEvent) {
    e.preventDefault()
    const name = c.name.trim()
    if (name.length < 1 || name.length > 60) return setError('Ponle un nombre a la categoría (hasta 60 letras).')
    if (c.ageMin != null && c.ageMax != null && c.ageMin > c.ageMax) return setError('La edad «desde» es mayor que «hasta».')
    if (c.weightMin != null && c.weightMax != null && c.weightMin > c.weightMax) return setError('El peso «desde» es mayor que «hasta».')
    const chosen = belts.length ? c.belts : beltText.split(',').map((b) => b.trim()).filter(Boolean).slice(0, 30)
    onSave({ ...c, name, belts: chosen })
  }
  return (
    <form className="trn__dlg" onSubmit={submit} noValidate>
      <div className="modal__head">
        <h2 className="modal__title" id="trn-cat-dlg">{title}</h2>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <div className="field">
        <label htmlFor="cat-name">Nombre</label>
        <input id="cat-name" className="input" maxLength={60} value={c.name} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="trn__pair">
        <div className="field"><label htmlFor="cat-amin">Edad desde</label><input id="cat-amin" className="input" type="number" min={0} max={99} value={num(c.ageMin)} onChange={(e) => set({ ageMin: numOrNull(e.target.value) })} /></div>
        <div className="field"><label htmlFor="cat-amax">Edad hasta</label><input id="cat-amax" className="input" type="number" min={0} max={99} value={num(c.ageMax)} onChange={(e) => set({ ageMax: numOrNull(e.target.value) })} /></div>
        <div className="field"><label htmlFor="cat-wmin">Peso desde (kg)</label><input id="cat-wmin" className="input" inputMode="decimal" value={num(c.weightMin)} onChange={(e) => set({ weightMin: numOrNull(e.target.value) })} /></div>
        <div className="field"><label htmlFor="cat-wmax">Peso hasta (kg)</label><input id="cat-wmax" className="input" inputMode="decimal" value={num(c.weightMax)} onChange={(e) => set({ weightMax: numOrNull(e.target.value) })} /></div>
      </div>
      <div className="trn__pair">
        <div className="field">
          <label htmlFor="cat-gender">Género</label>
          <select id="cat-gender" className="input" value={c.gender ?? ''} onChange={(e) => set({ gender: (e.target.value || null) as Gender | null })}>
            <option value="">Todos</option><option value="F">Mujeres</option><option value="M">Hombres</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="cat-format">Formato</label>
          <select id="cat-format" className="input" value={c.format ?? ''} onChange={(e) => set({ format: (e.target.value || null) as Format | null })}>
            <option value="">Como el torneo ({formatLabel(defaultFormat)})</option>
            {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </div>
      </div>
      {belts.length > 0 ? (
        <div className="field">
          <span className="trn__label">Cinturones <span className="hint">ninguno marcado = todos</span></span>
          <div className="pick-chips" role="group" aria-label="Cinturones">
            {belts.map((b) => {
              const on = c.belts.includes(b)
              return <button key={b} type="button" className="pick-chip" aria-pressed={on} onClick={() => set({ belts: on ? c.belts.filter((x) => x !== b) : [...c.belts, b] })}>{b}</button>
            })}
          </div>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="cat-belts">Cinturones <span className="hint">separados por coma; vacío = todos</span></label>
          <input id="cat-belts" className="input" placeholder="Ej: Blanco, Azul" value={beltText} onChange={(e) => setBeltText(e.target.value)} />
        </div>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      <span className="form-actions">
        <button type="submit" className="btn">Guardar</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancelar</button>
      </span>
    </form>
  )
}

// ---- Participants --------------------------------------------------------------------------------------------------------

function Participants({ doc, art, schoolId, heldOn, update }: { doc: TournamentDoc; art: Art | null; schoolId: string; heldOn: string | null; update: Update }) {
  const [q, setQ] = useState('')
  const [guestOpen, setGuestOpen] = useState(false)
  const { shown, more } = useShowMore('tools.tournament.people', 10)
  const roster = useQuery({ queryKey: rosterKey(schoolId, doc.artId), queryFn: () => listRoster(schoolId, doc.artId) })
  const taken = new Set(doc.participants.map((p) => p.studentId).filter(Boolean))
  const term = q.trim().toLocaleLowerCase('es')
  const found = term.length >= 2 ? (roster.data ?? []).filter((s) => !taken.has(s.id) && s.name.toLocaleLowerCase('es').includes(term)).slice(0, 8) : []
  const full = doc.participants.length >= LIMITS.participants
  const unassigned = doc.participants.filter((p) => !p.categoryId || !doc.categories.some((c) => c.id === p.categoryId)).length

  const add = (p: Participant) => update((d) => (d.participants.length >= LIMITS.participants ? d : { ...d, participants: [...d.participants, p] }))
  const setCat = (id: string, categoryId: string | null) => update((d) => ({ ...d, participants: d.participants.map((p) => (p.id === id ? { ...p, categoryId } : p)) }))
  const remove = (id: string) => update((d) => ({ ...d, participants: d.participants.filter((p) => p.id !== id) }))

  return (
    <section className="trn__sec" aria-labelledby="trn-people-h">
      <h4 className="trn__h" id="trn-people-h">Participantes <span className="hint">{doc.participants.length}</span></h4>
      <div className="trn__add">
        <div className="field trn__search">
          <label htmlFor="trn-q">Buscar alumno</label>
          <input id="trn-q" className="input" type="search" placeholder="Nombre del alumno" value={q} disabled={full} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button type="button" className="btn btn--ghost" disabled={full} onClick={() => setGuestOpen(true)}><Icon name="plus" size={16} /> Agregar invitado</button>
        <button type="button" className="btn" disabled={!doc.categories.length || !doc.participants.length}
          onClick={() => update((d) => ({ ...d, participants: assignCategories(d.participants, d.categories) }))}>
          <Icon name="users" size={16} /> Repartir en categorías
        </button>
      </div>
      {full && <p className="hint">Llegaste al máximo de {LIMITS.participants} participantes en un torneo.</p>}
      {term.length >= 2 && (
        <ul className="trn__found" aria-label="Alumnos encontrados">
          {roster.isLoading && <li className="hint">Buscando…</li>}
          {roster.isSuccess && found.length === 0 && <li className="hint">No hay alumnos activos con ese nombre (o ya están en el torneo).</li>}
          {found.map((s) => (
            <li key={s.id}>
              <button type="button" className="trn__found-btn" aria-label={`Agregar: ${s.name}`} onClick={() => { add(fromStudent(s, heldOn)); setQ('') }}>
                <Icon name="plus" size={16} /> <strong>{s.name}</strong>
                <span className="hint">{participantText(fromStudent(s, heldOn)) || 'Sin datos de edad, cinturón ni peso'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {doc.categories.length > 0 && unassigned > 0 && <p className="alert alert--warn" role="status">{unassigned} sin categoría: no entran al sorteo hasta que tengan una.</p>}
      {doc.participants.length === 0 && <p className="hint">Busca alumnos de la escuela o agrega invitados de otros clubes.</p>}
      {doc.participants.length > 0 && (
        <ul className="tmr__list">
          {doc.participants.slice(0, shown).map((p) => (
            <li key={p.id} className="tmr__item trn__person">
              <span className="tmr__item-text">
                <strong>{p.name}</strong>
                <span className="hint">{participantText(p) || 'Sin datos'}</span>
              </span>
              <span className="tmr__item-tools">
                <select className="input trn__cat" aria-label={`Categoría de ${p.name}`} value={doc.categories.some((c) => c.id === p.categoryId) ? p.categoryId! : ''}
                  onChange={(e) => setCat(p.id, e.target.value || null)}>
                  <option value="">Sin categoría</option>
                  {doc.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button type="button" className="icon-btn" aria-label={`Quitar: ${p.name}`} onClick={() => remove(p.id)}><Icon name="trash" size={18} /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ShowMore shown={shown} total={doc.participants.length} onMore={more} noun="participantes" />
      <Modal open={guestOpen} onClose={() => setGuestOpen(false)} labelledBy="trn-guest-h">
        {guestOpen && <GuestForm belts={beltNames(art)} onCancel={() => setGuestOpen(false)} onAdd={(p) => { add(p); setGuestOpen(false) }} />}
      </Modal>
    </section>
  )
}

function GuestForm({ belts, onAdd, onCancel }: { belts: string[]; onAdd: (p: Participant) => void; onCancel: () => void }) {
  const [f, setF] = useState({ name: '', age: '', belt: '', weight: '', gender: '', club: '' })
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  function submit(e: FormEvent) {
    e.preventDefault()
    const name = f.name.trim()
    if (name.length < 2) return setError('Escribe el nombre del invitado.')
    const age = numOrNull(f.age), weight = numOrNull(f.weight)
    if (age != null && (age < 2 || age > 99 || !Number.isInteger(age))) return setError('La edad va de 2 a 99 años.')
    if (weight != null && (weight <= 0 || weight >= 400)) return setError('Revisa el peso (en kg).')
    onAdd({
      id: newId(), kind: 'invitado', studentId: null, name: name.slice(0, LIMITS.guestName), age, belt: f.belt.trim() || null,
      beltRank: belts.includes(f.belt) ? belts.indexOf(f.belt) : null, weight, gender: (f.gender || null) as Gender | null,
      club: f.club.trim().slice(0, LIMITS.club) || null, categoryId: null,
    })
  }
  return (
    <form className="trn__dlg" onSubmit={submit} noValidate>
      <div className="modal__head">
        <h2 className="modal__title" id="trn-guest-h">Agregar invitado</h2>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <p className="hint">Queda solo en este torneo: no se crea como alumno de la escuela.</p>
      <div className="field"><label htmlFor="g-name">Nombre</label><input id="g-name" className="input" autoFocus maxLength={LIMITS.guestName} value={f.name} onChange={(e) => set({ name: e.target.value })} /></div>
      <div className="trn__pair">
        <div className="field"><label htmlFor="g-age">Edad</label><input id="g-age" className="input" type="number" min={2} max={99} value={f.age} onChange={(e) => set({ age: e.target.value })} /></div>
        <div className="field"><label htmlFor="g-weight">Peso (kg)</label><input id="g-weight" className="input" inputMode="decimal" value={f.weight} onChange={(e) => set({ weight: e.target.value })} /></div>
        <div className="field">
          <label htmlFor="g-belt">Cinturón</label>
          {belts.length ? (
            <select id="g-belt" className="input" value={f.belt} onChange={(e) => set({ belt: e.target.value })}>
              <option value="">Sin cinturón</option>
              {belts.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          ) : <input id="g-belt" className="input" maxLength={40} value={f.belt} onChange={(e) => set({ belt: e.target.value })} />}
        </div>
        <div className="field">
          <label htmlFor="g-gender">Género</label>
          <select id="g-gender" className="input" value={f.gender} onChange={(e) => set({ gender: e.target.value })}>
            <option value="">Sin indicar</option><option value="F">Mujer</option><option value="M">Hombre</option>
          </select>
        </div>
      </div>
      <div className="field"><label htmlFor="g-club">Club</label><input id="g-club" className="input" maxLength={LIMITS.club} placeholder="Opcional" value={f.club} onChange={(e) => set({ club: e.target.value })} /></div>
      {error && <p className="alert" role="alert">{error}</p>}
      <span className="form-actions">
        <button type="submit" className="btn">Agregar</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancelar</button>
      </span>
    </form>
  )
}

// ---- Draws ---------------------------------------------------------------------------------------------------------------

function Draws({ doc, update }: { doc: TournamentDoc; update: Update }) {
  const people = useMemo(() => new Map(doc.participants.map((p) => [p.id, p])), [doc.participants])
  const idsOf = (c: Category) => doc.participants.filter((p) => p.categoryId === c.id).map((p) => p.id)
  const [error, setError] = useState<{ cat: string; text: string } | null>(null)

  function draw(c: Category) {
    try {
      setError(null)
      const d = makeDraw(idsOf(c), formatOf(doc, c), doc.options)
      update((x) => ({ ...x, draws: { ...x.draws, [c.id]: d } }))
    } catch (e) { setError({ cat: c.id, text: (e as Error).message }) }
  }
  const pendingCats = doc.categories.filter((c) => {
    const d = doc.draws[c.id], n = idsOf(c).length
    return n >= 2 && (!d || (!hasResults(d) && isStale(d, idsOf(c))))
  })

  return (
    <section className="trn__sec" aria-labelledby="trn-draw-h">
      <h4 className="trn__h" id="trn-draw-h">Sorteo y llaves</h4>
      {doc.categories.length === 0 ? <p className="hint">Crea las categorías y asigna participantes para sortear.</p> : (
        <>
          <p className="hint">El orden es al azar. Puedes volver a sortear hasta anotar el primer resultado. Para anotar, toca al ganador; tócalo de nuevo para borrarlo.</p>
          {pendingCats.length > 1 && (
            <button type="button" className="btn trn__all" onClick={() => pendingCats.forEach(draw)}><Icon name="shuffle" size={16} /> Sortear todas ({pendingCats.length})</button>
          )}
          {doc.categories.map((c) => (
            <CategoryDraw key={c.id} c={c} doc={doc} ids={idsOf(c)} people={people} error={error?.cat === c.id ? error.text : null}
              onDraw={() => draw(c)} onClear={() => update((x) => { const draws = { ...x.draws }; delete draws[c.id]; return { ...x, draws } })}
              onResult={(matchId, result) => {
                try {
                  setError(null)
                  const next = setResult(doc.draws[c.id], matchId, result, doc.options)
                  update((x) => ({ ...x, draws: { ...x.draws, [c.id]: next } }))
                } catch (e) { setError({ cat: c.id, text: (e as Error).message }) }
              }} />
          ))}
        </>
      )}
    </section>
  )
}

function CategoryDraw({ c, doc, ids, people, error, onDraw, onClear, onResult }: {
  c: Category; doc: TournamentDoc; ids: string[]; people: Map<string, Participant>; error: string | null
  onDraw: () => void; onClear: () => void; onResult: (matchId: string, r: { winner: string | null; draw?: boolean }) => void
}) {
  const box = useRef<HTMLElement>(null)
  const full = useFullscreen(box)
  const [confirm, setConfirm] = useState(false)
  const d = doc.draws[c.id]
  const results = d ? hasResults(d) : false
  const stale = d ? isStale(d, ids) : false
  const missing = d ? [...entrants(d)].filter((id) => !people.has(id)).length : 0
  return (
    <section ref={box} className={`tdraw${full.on ? ' is-max' : ''}`} aria-label={`Llaves: ${c.name}`}>
      <div className="tdraw__head">
        <span className="tmr__item-text">
          <strong>{c.name}</strong>
          <span className="hint">{formatLabel(formatOf(doc, c))} · {ids.length} {ids.length === 1 ? 'participante' : 'participantes'}</span>
        </span>
        <span className="tmr__item-tools">
          {!d && <button type="button" className="btn btn--sm" aria-label={`Sortear: ${c.name}`} disabled={ids.length < 2} onClick={onDraw}><Icon name="shuffle" size={16} /> Sortear</button>}
          {d && !results && <button type="button" className="btn btn--ghost btn--sm" aria-label={`Volver a sortear: ${c.name}`} onClick={onDraw}><Icon name="shuffle" size={16} /> Volver a sortear</button>}
          {d && results && !confirm && <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(true)}>Borrar sorteo</button>}
          {d && (
            <button type="button" className="icon-btn" aria-label={full.on ? 'Salir de pantalla completa' : `Pantalla completa: ${c.name}`} onClick={full.toggle}>
              <Icon name={full.on ? 'shrink' : 'expand'} size={18} />
            </button>
          )}
        </span>
      </div>
      {ids.length < 2 && !d && <p className="hint">Necesita al menos 2 participantes.</p>}
      {confirm && (
        <div className="tmr__confirm" role="group" aria-label="Confirmar">
          <p className="hint">¿Borrar el sorteo y los resultados de {c.name}? Después puedes sortear de nuevo.</p>
          <span className="form-actions">
            <button type="button" className="btn btn--danger" onClick={() => { setConfirm(false); onClear() }}>Sí, borrar</button>
            <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)}>Cancelar</button>
          </span>
        </div>
      )}
      {d && (stale || missing > 0) && <p className="alert alert--warn" role="status">La lista de esta categoría cambió después del sorteo: {results ? 'borra el sorteo y' : ''} vuelve a sortear para incluir a todos.</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      {d && <DrawView draw={d} opts={doc.options} people={people} onResult={onResult} />}
    </section>
  )
}
