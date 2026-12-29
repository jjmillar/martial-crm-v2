// Tournament engine (odd/tasks/herramientas.md S3): categories, random draws (direct elimination, league, groups +
// elimination), results with propagation, standings and podium. Pure and immutable: every function returns new data.

export type Gender = 'F' | 'M'
export type Format = 'eliminacion' | 'liga' | 'grupos'
export type Participant = {
  id: string; kind: 'alumno' | 'invitado'; studentId?: string | null; name: string; age: number | null; belt: string | null
  beltRank: number | null; weight: number | null; gender: Gender | null; club: string | null; categoryId: string | null
}
export type Category = {
  id: string; name: string; ageMin: number | null; ageMax: number | null; belts: string[]; weightMin: number | null
  weightMax: number | null; gender: Gender | null; format: Format | null /* null = tournament default */
}
export type Options = { thirdPlace: boolean; points: { win: number; draw: number; loss: number }; groupSize: number; advance: 1 | 2 }
export type Side = 'a' | 'b'
export type Match = {
  id: string; stage: 'grupo' | 'llave' | 'tercer'; group: number | null; round: number; slot: number; a: string | null; b: string | null
  winner: string | null; draw: boolean; next: { id: string; side: Side } | null; loserNext: { id: string; side: Side } | null
}
/** `advance`: how many of each group go to the knockout (groups format only; 2 when there is a single group). */
export type Draw = { format: Format; groups: string[][]; matches: Match[]; advance?: 1 | 2 }
export type Rand = () => number
export type Row = { id: string; played: number; won: number; drawn: number; lost: number; points: number }

export const DEFAULT_OPTIONS: Options = { thirdPlace: false, points: { win: 3, draw: 1, loss: 0 }, groupSize: 4, advance: 2 }
export const FORMATS: { id: Format; label: string }[] = [
  { id: 'eliminacion', label: 'Eliminación directa' },
  { id: 'liga', label: 'Liga (todos contra todos)' },
  { id: 'grupos', label: 'Grupos + eliminación' },
]

// ---- randomness -----------------------------------------------------------------------------------------------------

export const cryptoRand: Rand = () => {
  const a = new Uint32Array(1)
  globalThis.crypto.getRandomValues(a)
  return a[0] / 4294967296
}

/** Fisher–Yates on a copy. */
export function shuffle<T>(items: readonly T[], rand: Rand = cryptoRand): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function newId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const b = new Uint8Array(16)
  c.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

// ---- categories -----------------------------------------------------------------------------------------------------

const norm = (s: string) => s.trim().toLocaleLowerCase('es')
const inRange = (v: number | null, min: number | null, max: number | null) => {
  if (min == null && max == null) return true
  if (v == null) return false
  return (min == null || v >= min) && (max == null || v <= max)
}

/** Does the participant fit the category's rules? A rule left empty means no limit; unknown data never fits a limit. */
export function matches(p: Participant, c: Category): boolean {
  if (!inRange(p.age, c.ageMin, c.ageMax)) return false
  if (!inRange(p.weight, c.weightMin, c.weightMax)) return false
  if (c.belts.length > 0 && (p.belt == null || !c.belts.some((b) => norm(b) === norm(p.belt!)))) return false
  if (c.gender && p.gender !== c.gender) return false
  return true
}

/** Everyone goes to the first category (in order) whose rules they fit, else none. */
export function assignCategories(ps: Participant[], cs: Category[]): Participant[] {
  return ps.map((p) => ({ ...p, categoryId: cs.find((c) => matches(p, c))?.id ?? null }))
}

const category = (name: string, rules: Partial<Category>): Category => ({
  id: newId(), name, ageMin: null, ageMax: null, belts: [], weightMin: null, weightMax: null, gender: null, format: null, ...rules,
})

/** The usual sets to start from (every range can be edited afterwards). */
export function commonCategories(kind: 'edad' | 'cinturon' | 'peso', belts: string[] = []): Category[] {
  if (kind === 'edad') return [
    category('Infantil', { ageMax: 12 }), category('Juvenil', { ageMin: 13, ageMax: 17 }),
    category('Adulto', { ageMin: 18, ageMax: 29 }), category('Master', { ageMin: 30 }),
  ]
  if (kind === 'peso') return [
    category('Liviano', { weightMax: 69.9 }), category('Medio', { weightMin: 70, weightMax: 84.9 }), category('Pesado', { weightMin: 85 }),
  ]
  return belts.map((b) => category(b, { belts: [b] }))
}

// ---- draws ----------------------------------------------------------------------------------------------------------

const nextPow2 = (n: number) => { let s = 1; while (s < n) s *= 2; return s }

/** Standard seeding positions: 1 vs S, 2 vs S-1… spread so the top seeds meet last ([1,8,4,5,2,7,3,6] for 8). */
function seedOrder(size: number): number[] {
  let order = [1]
  while (order.length < size) {
    const len = order.length * 2
    order = order.flatMap((x) => [x, len + 1 - x])
  }
  return order
}

const blank = (stage: Match['stage'], group: number | null, round: number, slot: number): Match => ({
  id: newId(), stage, group, round, slot, a: null, b: null, winner: null, draw: false, next: null, loserNext: null,
})

/** Empty knockout for `size` entrants (power of two), wired round to round, plus an optional third-place match. */
function bracket(size: number, thirdPlace: boolean): Match[] {
  const rounds = Math.log2(size)
  const byRound: Match[][] = []
  for (let r = 1; r <= rounds; r++) byRound.push(Array.from({ length: size / 2 ** r }, (_, i) => blank('llave', null, r, i)))
  for (let r = 0; r < rounds - 1; r++) {
    byRound[r].forEach((m, i) => { m.next = { id: byRound[r + 1][Math.floor(i / 2)].id, side: i % 2 === 0 ? 'a' : 'b' } })
  }
  const all = byRound.flat()
  if (thirdPlace && rounds >= 2) {
    const third = blank('tercer', null, rounds, 0)
    byRound[rounds - 2].forEach((m, i) => { m.loserNext = { id: third.id, side: i % 2 === 0 ? 'a' : 'b' } })
    all.push(third)
  }
  return all
}

/** Round-robin matches (circle method): one matchday per round, nobody plays twice the same day. */
function roundRobin(ids: string[], group: number | null): Match[] {
  const list: (string | null)[] = [...ids]
  if (list.length % 2) list.push(null)
  const n = list.length
  const out: Match[] = []
  for (let r = 0; r < n - 1; r++) {
    let slot = 0
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i]
      if (a && b) out.push({ ...blank('grupo', group, r + 1, slot++), a, b })
    }
    list.splice(1, 0, list.pop()!) // rotate everyone but the first
  }
  return out
}

/** A first-round knockout match where one side had no rival: its winner went through without playing. */
export function isBye(m: Match): boolean {
  return m.stage !== 'grupo' && m.round === 1 && Boolean(m.winner) && (!m.a || !m.b)
}

/** Puts the seeded entrants in round 1 (nulls = byes) and sends the bye winners on. */
function fillFirstRound(ms: Match[], positioned: (string | null)[]) {
  const r1 = ms.filter((m) => m.stage === 'llave' && m.round === 1).sort((x, y) => x.slot - y.slot)
  r1.forEach((m, i) => {
    m.a = positioned[2 * i]; m.b = positioned[2 * i + 1]
    const lone = m.a && !m.b ? m.a : !m.a && m.b ? m.b : null
    if (lone) { m.winner = lone; if (m.next) place(ms, m.next, lone) }
  })
}

const byId = (ms: Match[], id: string) => {
  const m = ms.find((x) => x.id === id)
  if (!m) throw new Error('Ese combate no existe.')
  return m
}
function place(ms: Match[], to: { id: string; side: Side }, who: string | null) {
  const m = byId(ms, to.id)
  m[to.side] = who
}

/** Empties one side of a match; if it had a result, that result and everything that came from it go too. */
function clearSide(ms: Match[], to: { id: string; side: Side }) {
  const m = byId(ms, to.id)
  m[to.side] = null
  if (m.winner || m.draw) {
    m.winner = null; m.draw = false
    if (m.next) clearSide(ms, m.next)
    if (m.loserNext) clearSide(ms, m.loserNext)
  }
}

export function makeDraw(ids: string[], format: Format, opts: Options, rand: Rand = cryptoRand): Draw {
  if (ids.length < 2) throw new Error('Se necesitan al menos 2 participantes')
  const order = shuffle(ids, rand)
  if (format === 'liga') {
    // shuffle matchdays too, then renumber them
    const ms = roundRobin(order, null)
    const days = shuffle([...new Set(ms.map((m) => m.round))], rand)
    return { format, groups: [order], matches: ms.map((m) => ({ ...m, round: days.indexOf(m.round) + 1 })).sort((x, y) => x.round - y.round || x.slot - y.slot) }
  }
  if (format === 'eliminacion') {
    const size = nextPow2(order.length)
    const ms = bracket(size, opts.thirdPlace && order.length >= 4)
    fillFirstRound(ms, seedOrder(size).map((s) => order[s - 1] ?? null))
    return { format, groups: [], matches: ms }
  }
  if (order.length < 4) throw new Error('Grupos + eliminación necesita al menos 4 participantes')
  const size = Math.min(6, Math.max(3, Math.round(opts.groupSize) || 4))
  const count = Math.ceil(order.length / size)
  const groups: string[][] = Array.from({ length: count }, () => [])
  order.forEach((id, i) => groups[i % count].push(id))
  const advance: 1 | 2 = count === 1 ? 2 : opts.advance
  const entrants = advance * count
  const ms = [...groups.flatMap((g, gi) => roundRobin(g, gi)), ...bracket(nextPow2(entrants), opts.thirdPlace && entrants >= 4)]
  return { format, groups, matches: ms, advance }
}

// ---- results --------------------------------------------------------------------------------------------------------

const done = (m: Match) => Boolean(m.winner) || m.draw
const clone = (d: Draw): Draw => ({ ...d, groups: d.groups.map((g) => [...g]), matches: d.matches.map((m) => ({ ...m, next: m.next && { ...m.next }, loserNext: m.loserNext && { ...m.loserNext } })) })

/**
 * Sets (or clears, with winner null) a match's result. The winner moves on (and the loser to the third-place match);
 * a changed result clears whatever depended on the old one. Draws only in leagues and groups. In "grupos", once every
 * group match has a result the knockout is filled from the tables; if the qualifiers change, it's rebuilt from scratch.
 */
export function setResult(d: Draw, matchId: string, result: { winner: string | null; draw?: boolean }, opts: Options = DEFAULT_OPTIONS): Draw {
  const out = clone(d)
  const m = byId(out.matches, matchId)
  const draw = Boolean(result.draw)
  const winner = draw ? null : result.winner
  if (draw && m.stage !== 'grupo') throw new Error('En una llave no hay empate: elige un ganador.')
  if ((winner || draw) && (!m.a || !m.b)) throw new Error('Este combate todavía no tiene a sus dos participantes.')
  if (winner && winner !== m.a && winner !== m.b) throw new Error('El ganador tiene que ser uno de los dos participantes.')

  const oldWinner = m.winner
  const oldLoser = oldWinner ? (oldWinner === m.a ? m.b : m.a) : null
  m.winner = winner; m.draw = draw
  const loser = winner ? (winner === m.a ? m.b : m.a) : null
  if (m.next && oldWinner !== winner) {
    if (oldWinner) clearSide(out.matches, m.next)
    if (winner) place(out.matches, m.next, winner)
  }
  if (m.loserNext && oldLoser !== loser) {
    if (oldLoser) clearSide(out.matches, m.loserNext)
    if (loser) place(out.matches, m.loserNext, loser)
  }
  if (out.format === 'grupos' && m.stage === 'grupo') syncKnockout(out, opts)
  return out
}

/** Groups format: the knockout's first round follows the group tables (or stays empty until every group is played). */
function syncKnockout(d: Draw, opts: Options) {
  const ko = d.matches.filter((m) => m.stage !== 'grupo')
  const r1 = ko.filter((m) => m.stage === 'llave' && m.round === 1).sort((x, y) => x.slot - y.slot)
  const reset = () => { for (const m of ko) { m.a = null; m.b = null; m.winner = null; m.draw = false } }
  if (!d.matches.filter((m) => m.stage === 'grupo').every(done)) {
    if (ko.some((m) => m.a || m.b)) reset()
    return
  }
  const advance = d.advance ?? (d.groups.length === 1 ? 2 : opts.advance)
  const tables = d.groups.map((_, gi) => standings(d, opts, gi).map((r) => r.id))
  // seeds: every group winner first, then the runners-up, in group order
  const seeds: string[] = []
  for (let k = 0; k < advance; k++) for (const t of tables) if (t[k]) seeds.push(t[k])
  const size = r1.length * 2
  const positioned = seedOrder(size).map((s) => seeds[s - 1] ?? null)
  avoidSameGroup(positioned, d.groups)
  if (r1.every((m, i) => m.a === positioned[2 * i] && m.b === positioned[2 * i + 1])) return
  reset()
  fillFirstRound(d.matches, positioned)
}

/** Swaps second-seeded sides between first-round matches so nobody starts against someone of their own group. */
function avoidSameGroup(pos: (string | null)[], groups: string[][]) {
  const g = (id: string | null) => (id ? groups.findIndex((x) => x.includes(id)) : -1)
  const clash = (i: number) => pos[2 * i] != null && pos[2 * i + 1] != null && g(pos[2 * i]) === g(pos[2 * i + 1])
  const pairs = pos.length / 2
  for (let i = 0; i < pairs; i++) {
    if (!clash(i)) continue
    for (let j = 0; j < pairs; j++) {
      if (j === i || pos[2 * j + 1] == null) continue
      ;[pos[2 * i + 1], pos[2 * j + 1]] = [pos[2 * j + 1], pos[2 * i + 1]]
      if (!clash(i) && !clash(j)) break
      ;[pos[2 * i + 1], pos[2 * j + 1]] = [pos[2 * j + 1], pos[2 * i + 1]]
    }
  }
}

export function hasResults(d: Draw): boolean {
  return d.matches.some((m) => m.draw || (m.winner && !isBye(m)))
}

export function isComplete(d: Draw): boolean {
  return d.matches.length > 0 && d.matches.every(done)
}

// ---- tables and podium ----------------------------------------------------------------------------------------------

/** League table (all of a league, or one group): points, then wins, then who won their match, then draw order. */
export function standings(d: Draw, opts: Options, group?: number): Row[] {
  const ids = group == null ? d.groups.flat() : d.groups[group] ?? []
  const ms = d.matches.filter((m) => m.stage === 'grupo' && (group == null || m.group === group))
  const rows = new Map<string, Row>(ids.map((id) => [id, { id, played: 0, won: 0, drawn: 0, lost: 0, points: 0 }]))
  for (const m of ms) {
    if (!done(m) || !m.a || !m.b) continue
    const a = rows.get(m.a), b = rows.get(m.b)
    if (!a || !b) continue
    a.played++; b.played++
    if (m.draw) { a.drawn++; b.drawn++; a.points += opts.points.draw; b.points += opts.points.draw; continue }
    const [w, l] = m.winner === m.a ? [a, b] : [b, a]
    w.won++; l.lost++; w.points += opts.points.win; l.points += opts.points.loss
  }
  const headToHead = (x: string, y: string) => {
    const m = ms.find((k) => !k.draw && k.winner && ((k.a === x && k.b === y) || (k.a === y && k.b === x)))
    return m ? (m.winner === x ? -1 : 1) : 0
  }
  return [...rows.values()].sort((x, y) => y.points - x.points || y.won - x.won || headToHead(x.id, y.id) || ids.indexOf(x.id) - ids.indexOf(y.id))
}

/** [1st, 2nd, 3rd]; null where not decided yet. */
export function podium(d: Draw, opts: Options): (string | null)[] {
  if (d.format === 'liga') {
    if (!isComplete(d)) return [null, null, null]
    const t = standings(d, opts).map((r) => r.id)
    return [t[0] ?? null, t[1] ?? null, t[2] ?? null]
  }
  const ko = d.matches.filter((m) => m.stage === 'llave')
  const last = Math.max(...ko.map((m) => m.round))
  const final = ko.find((m) => m.round === last)
  const third = d.matches.find((m) => m.stage === 'tercer')
  if (!final?.winner) return [null, null, third?.winner ?? null]
  return [final.winner, final.winner === final.a ? final.b : final.a, third?.winner ?? null]
}

/** "Final", "Semifinal", "Cuartos de final", "Octavos de final", else "Ronda N". */
export function roundName(round: number, totalRounds: number): string {
  const left = totalRounds - round
  return ['Final', 'Semifinal', 'Cuartos de final', 'Octavos de final'][left] ?? `Ronda ${round}`
}
