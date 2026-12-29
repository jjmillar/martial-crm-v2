import { DEFAULT_OPTIONS, FORMATS, newId, type Category, type Draw, type Format, type Gender, type Options, type Participant } from './engine'

// The tournament document saved in tournaments.data (odd/tasks/herramientas.md S3) and small helpers around it.

export type TournamentDoc = {
  format: Format
  artId: string | null
  options: Options
  categories: Category[]
  participants: Participant[]
  /** categoryId → its draw */
  draws: Record<string, Draw>
}

export const LIMITS = { name: 80, participants: 400, categories: 60, guestName: 60, club: 60 } as const

export function newDoc(format: Format = 'eliminacion'): TournamentDoc {
  return { format, artId: null, options: { ...DEFAULT_OPTIONS, points: { ...DEFAULT_OPTIONS.points } }, categories: [], participants: [], draws: {} }
}

/** Whatever is stored, the editor gets a complete document (old or hand-edited rows never break the page). */
export function normalizeDoc(raw: unknown): TournamentDoc {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<TournamentDoc>
  const base = newDoc()
  const format = FORMATS.some((f) => f.id === d.format) ? d.format! : base.format
  return {
    format,
    artId: typeof d.artId === 'string' ? d.artId : null,
    options: { ...base.options, ...(d.options ?? {}), points: { ...base.options.points, ...(d.options?.points ?? {}) } },
    categories: Array.isArray(d.categories) ? d.categories : [],
    participants: Array.isArray(d.participants) ? d.participants : [],
    draws: d.draws && typeof d.draws === 'object' ? d.draws : {},
  }
}

export const formatOf = (doc: TournamentDoc, c: Category): Format => c.format ?? doc.format
export const formatLabel = (f: Format) => FORMATS.find((x) => x.id === f)?.label ?? f

/** Age on the tournament day (null without a birth date). */
export function ageOn(birth: string | null | undefined, day: string | null | undefined): number | null {
  if (!birth) return null
  const b = new Date(`${birth}T12:00:00`), d = day ? new Date(`${day}T12:00:00`) : new Date()
  if (Number.isNaN(b.getTime()) || Number.isNaN(d.getTime())) return null
  let age = d.getFullYear() - b.getFullYear()
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) age--
  return age >= 0 && age < 120 ? age : null
}

export function genderFromDb(g: string | null | undefined): Gender | null {
  return g === 'femenino' ? 'F' : g === 'masculino' ? 'M' : null
}

export type RosterStudent = {
  id: string; name: string; birthDate: string | null; weight: number | null; gender: string | null
  belt: string | null; beltRank: number | null
}

/** A school student as a participant: a snapshot of today's data (later changes in their record don't move them). */
export function fromStudent(s: RosterStudent, day: string | null): Participant {
  return {
    id: newId(), kind: 'alumno', studentId: s.id, name: s.name, age: ageOn(s.birthDate, day), belt: s.belt, beltRank: s.beltRank,
    weight: s.weight, gender: genderFromDb(s.gender), club: null, categoryId: null,
  }
}

export function newCategory(name = 'Nueva categoría'): Category {
  return { id: newId(), name, ageMin: null, ageMax: null, belts: [], weightMin: null, weightMax: null, gender: null, format: null }
}

const kg = (n: number) => String(n).replace('.', ',')
const range = (min: number | null, max: number | null, unit: string, fmt: (n: number) => string = String) =>
  min != null && max != null ? `${fmt(min)}–${fmt(max)} ${unit}` : min != null ? `${fmt(min)} ${unit} o más` : max != null ? `hasta ${fmt(max)} ${unit}` : null

/** "13–17 años · Azul, Morado · hasta 69,9 kg · Mujeres", or "Sin reglas: entra cualquiera". */
export function rulesText(c: Category): string {
  const parts = [
    range(c.ageMin, c.ageMax, 'años'),
    c.belts.length ? c.belts.join(', ') : null,
    range(c.weightMin, c.weightMax, 'kg', kg),
    c.gender === 'F' ? 'Mujeres' : c.gender === 'M' ? 'Hombres' : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Sin reglas: entra cualquiera'
}

export function participantText(p: Participant): string {
  return [
    p.kind === 'invitado' ? (p.club ? `Invitado · ${p.club}` : 'Invitado') : null,
    p.age != null ? `${p.age} años` : null,
    p.belt,
    p.weight != null ? `${kg(p.weight)} kg` : null,
    p.gender === 'F' ? 'Mujer' : p.gender === 'M' ? 'Hombre' : null,
  ].filter(Boolean).join(' · ')
}

/** Everyone in a draw. */
export function entrants(d: Draw): Set<string> {
  const s = new Set<string>(d.groups.flat())
  for (const m of d.matches) { if (m.a) s.add(m.a); if (m.b) s.add(m.b) }
  return s
}

/** The draw no longer matches who is in the category (someone moved, joined or left): it needs a new draw. */
export function isStale(d: Draw, ids: string[]): boolean {
  if (d.format === 'grupos' || d.format === 'liga') {
    const inDraw = new Set(d.groups.flat())
    return inDraw.size !== ids.length || ids.some((id) => !inDraw.has(id))
  }
  const firstRound = new Set<string>()
  for (const m of d.matches) if (m.stage === 'llave' && m.round === 1) { if (m.a) firstRound.add(m.a); if (m.b) firstRound.add(m.b) }
  return firstRound.size !== ids.length || ids.some((id) => !firstRound.has(id))
}

/** Size guard before saving (the database refuses documents over 1 MB). */
export const docTooBig = (doc: TournamentDoc) => JSON.stringify(doc).length > 900_000
