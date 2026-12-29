import { describe, expect, it } from 'vitest'
import {
  assignCategories, commonCategories, cryptoRand, hasResults, isBye, isComplete, makeDraw, matches, podium, roundName, setResult, shuffle, standings,
  type Category, type Draw, type Match, type Options, type Participant,
} from './engine'

// Seeded deterministic random (mulberry32) so draws are reproducible in tests.
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const OPTS: Options = { thirdPlace: false, points: { win: 3, draw: 1, loss: 0 }, groupSize: 3, advance: 2 }
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)
const person = (over: Partial<Participant>): Participant => ({
  id: 'x', kind: 'invitado', name: 'X', age: null, belt: null, beltRank: null, weight: null, gender: null, club: null, categoryId: null, ...over,
})
const cat = (over: Partial<Category>): Category => ({
  id: 'c', name: 'C', ageMin: null, ageMax: null, belts: [], weightMin: null, weightMax: null, gender: null, format: null, ...over,
})
const llave = (d: Draw) => d.matches.filter((m) => m.stage === 'llave')
const round = (d: Draw, r: number) => llave(d).filter((m) => m.round === r).sort((x, y) => x.slot - y.slot)
const lastRound = (d: Draw) => Math.max(...llave(d).map((m) => m.round))
const final = (d: Draw) => round(d, lastRound(d))[0]
/** Plays every playable knockout match: side a wins. */
function playOut(d: Draw, opts = OPTS): Draw {
  for (let guard = 0; guard < 100; guard++) {
    const m = d.matches.find((x) => x.stage !== 'grupo' && x.a && x.b && !x.winner)
    if (!m) return d
    d = setResult(d, m.id, { winner: m.a }, opts)
  }
  return d
}

describe('shuffle', () => {
  it('returns a permutation without touching the input', () => {
    const input = ids(10)
    const copy = [...input]
    const out = shuffle(input, seeded(1))
    expect(input).toEqual(copy)
    expect([...out].sort()).toEqual([...input].sort())
  })
  it('changes the order with the random source', () => {
    const a = shuffle(ids(10), seeded(1)), b = shuffle(ids(10), seeded(2))
    expect(a).not.toEqual(b)
    expect(a).not.toEqual(ids(10))
  })
  it('cryptoRand stays in [0, 1)', () => {
    for (let i = 0; i < 50; i++) { const r = cryptoRand(); expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThan(1) }
  })
})

describe('categories', () => {
  it('matches inclusive ranges, belts, gender; null rule = no limit', () => {
    const c = cat({ ageMin: 13, ageMax: 17, weightMin: 50, weightMax: 60, belts: ['Azul', 'Morado'], gender: 'F' })
    const ok = person({ age: 13, weight: 60, belt: 'azul', gender: 'F' })
    expect(matches(ok, c)).toBe(true)
    expect(matches({ ...ok, age: 18 }, c)).toBe(false)
    expect(matches({ ...ok, weight: 60.1 }, c)).toBe(false)
    expect(matches({ ...ok, belt: 'Blanco' }, c)).toBe(false)
    expect(matches({ ...ok, gender: 'M' }, c)).toBe(false)
    expect(matches(person({}), cat({}))).toBe(true)
  })
  it('a participant with unknown data does not match a category limited by it', () => {
    expect(matches(person({ age: null }), cat({ ageMax: 12 }))).toBe(false)
    expect(matches(person({ weight: null }), cat({ weightMin: 70 }))).toBe(false)
    expect(matches(person({ belt: null }), cat({ belts: ['Azul'] }))).toBe(false)
    expect(matches(person({ gender: null }), cat({ gender: 'M' }))).toBe(false)
  })
  it('assigns everyone to the first matching category, else none', () => {
    const cs = [cat({ id: 'kids', ageMax: 12 }), cat({ id: 'todos-f', gender: 'F' }), cat({ id: 'adultos', ageMin: 18 })]
    const ps = [person({ id: 'a', age: 10, gender: 'F' }), person({ id: 'b', age: 15, gender: 'F' }), person({ id: 'c', age: 15, gender: 'M' }),
      person({ id: 'd', age: 30, categoryId: 'kids' })]
    const before = JSON.stringify(ps)
    const out = assignCategories(ps, cs)
    expect(out.map((p) => p.categoryId)).toEqual(['kids', 'todos-f', null, 'adultos'])
    expect(JSON.stringify(ps)).toBe(before)
  })
  it('common sets: age, belt, weight', () => {
    const edad = commonCategories('edad')
    expect(edad.map((c) => [c.name, c.ageMin, c.ageMax])).toEqual([['Infantil', null, 12], ['Juvenil', 13, 17], ['Adulto', 18, 29], ['Master', 30, null]])
    const cint = commonCategories('cinturon', ['Blanco', 'Azul'])
    expect(cint.map((c) => [c.name, c.belts])).toEqual([['Blanco', ['Blanco']], ['Azul', ['Azul']]])
    const peso = commonCategories('peso')
    expect(peso.map((c) => c.name)).toEqual(['Liviano', 'Medio', 'Pesado'])
    expect(matches(person({ weight: 69.9 }), peso[0])).toBe(true)
    expect(matches(person({ weight: 70 }), peso[1])).toBe(true)
    expect(matches(person({ weight: 84.9 }), peso[1])).toBe(true)
    expect(matches(person({ weight: 85 }), peso[2])).toBe(true)
    expect(new Set([...edad, ...cint, ...peso].map((c) => c.id)).size).toBe(9)
  })
})

describe('direct elimination', () => {
  it('needs at least 2 participants', () => {
    expect(() => makeDraw(['p1'], 'eliminacion', OPTS, seeded(1))).toThrow('Se necesitan al menos 2 participantes')
  })
  it.each([[2, 2, 0, 1], [3, 4, 1, 2], [5, 8, 3, 3], [8, 8, 0, 3]])('%i participants: bracket %i, %i byes, %i rounds', (n, size, byes, rounds) => {
    const input = ids(n)
    const d = makeDraw(input, 'eliminacion', OPTS, seeded(n))
    expect(d.format).toBe('eliminacion')
    expect(input).toEqual(ids(n))
    const r1 = round(d, 1)
    expect(r1).toHaveLength(size / 2)
    expect(lastRound(d)).toBe(rounds)
    expect(r1.filter((m) => !m.a && !m.b)).toHaveLength(0) // never two byes
    const byeMatches = r1.filter((m) => isBye(m))
    expect(byeMatches).toHaveLength(byes)
    for (const m of byeMatches) expect(m.winner).toBe(m.a ?? m.b) // auto-advance
    const seeded1 = r1.flatMap((m) => [m.a, m.b]).filter(Boolean)
    expect([...seeded1].sort()).toEqual([...input].sort())
    // bye winners already sit in round 2
    if (rounds > 1) for (const m of byeMatches) expect(round(d, 2).some((x) => x.a === m.winner || x.b === m.winner)).toBe(true)
    expect(hasResults(d)).toBe(false)
    const done = playOut(d)
    expect(isComplete(done)).toBe(true)
    expect(final(done).winner).toBeTruthy()
    expect(podium(done, OPTS)[0]).toBe(final(done).winner)
  })
  it('random seeds give a different first round', () => {
    const a = round(makeDraw(ids(8), 'eliminacion', OPTS, seeded(1)), 1).map((m) => [m.a, m.b])
    const b = round(makeDraw(ids(8), 'eliminacion', OPTS, seeded(9)), 1).map((m) => [m.a, m.b])
    expect(a).not.toEqual(b)
  })
  it('round names', () => {
    expect(roundName(3, 3)).toBe('Final')
    expect(roundName(2, 3)).toBe('Semifinal')
    expect(roundName(2, 4)).toBe('Cuartos de final')
    expect(roundName(1, 4)).toBe('Octavos de final')
    expect(roundName(1, 5)).toBe('Ronda 1')
  })
  it('third place match is fed by the semifinal losers', () => {
    const opts = { ...OPTS, thirdPlace: true }
    expect(makeDraw(ids(3), 'eliminacion', opts, seeded(1)).matches.some((m) => m.stage === 'tercer')).toBe(false)
    let d = makeDraw(ids(4), 'eliminacion', opts, seeded(3))
    const third = () => d.matches.find((m) => m.stage === 'tercer')!
    expect(third()).toBeTruthy()
    const semis = round(d, 1)
    d = setResult(d, semis[0].id, { winner: semis[0].a }, opts)
    d = setResult(d, semis[1].id, { winner: semis[1].b }, opts)
    expect([third().a, third().b].sort()).toEqual([semis[0].b, semis[1].a].sort())
    expect(podium(d, opts)).toEqual([null, null, null])
    d = setResult(d, third().id, { winner: third().a }, opts)
    d = setResult(d, final(d).id, { winner: final(d).b }, opts)
    expect(podium(d, opts)).toEqual([final(d).b, final(d).a, third().a])
    expect(isComplete(d)).toBe(true)
  })
  it('without third place match the 3rd is empty', () => {
    const d = playOut(makeDraw(ids(4), 'eliminacion', OPTS, seeded(3)))
    expect(podium(d, OPTS)[2]).toBeNull()
  })
  it('propagates winners and clears what depended on a changed result', () => {
    const d0 = makeDraw(ids(4), 'eliminacion', OPTS, seeded(5))
    const [s1, s2] = round(d0, 1)
    let d = setResult(d0, s1.id, { winner: s1.a }, OPTS)
    expect(round(d0, 1)[0].winner).toBeNull() // immutable
    d = setResult(d, s2.id, { winner: s2.a }, OPTS)
    expect([final(d).a, final(d).b]).toEqual([s1.a, s2.a])
    d = setResult(d, final(d).id, { winner: s1.a }, OPTS)
    expect(hasResults(d)).toBe(true)
    // change semifinal 1: the final loses that side and its result
    d = setResult(d, s1.id, { winner: s1.b }, OPTS)
    expect(final(d).a).toBe(s1.b)
    expect(final(d).winner).toBeNull()
    // clear semifinal 1: the final's side a is empty again
    d = setResult(d, s1.id, { winner: null }, OPTS)
    expect(final(d).a).toBeNull()
    expect(final(d).b).toBe(s2.a)
  })
  it('rejects draws and foreign winners in the bracket, and matches without both sides', () => {
    const d = makeDraw(ids(4), 'eliminacion', OPTS, seeded(5))
    const s1 = round(d, 1)[0]
    expect(() => setResult(d, s1.id, { winner: null, draw: true }, OPTS)).toThrow()
    expect(() => setResult(d, s1.id, { winner: 'nadie' }, OPTS)).toThrow()
    expect(() => setResult(d, final(d).id, { winner: null, draw: false }, OPTS)).not.toThrow()
    expect(() => setResult(d, 'no-existe', { winner: null }, OPTS)).toThrow()
  })
})

const pairsOf = (ms: Match[]) => ms.map((m) => [m.a, m.b].sort().join('-'))

describe('league', () => {
  it.each([4, 5])('%i participants: everyone meets everyone exactly once', (n) => {
    const d = makeDraw(ids(n), 'liga', OPTS, seeded(n))
    const ms = d.matches
    expect(ms.every((m) => m.stage === 'grupo' && m.a && m.b && m.a !== m.b)).toBe(true)
    expect(ms).toHaveLength((n * (n - 1)) / 2)
    expect(new Set(pairsOf(ms)).size).toBe(ms.length)
    expect(Math.max(...ms.map((m) => m.round))).toBe(n % 2 === 0 ? n - 1 : n)
    // nobody plays twice on the same matchday
    for (const r of new Set(ms.map((m) => m.round))) {
      const players = ms.filter((m) => m.round === r).flatMap((m) => [m.a, m.b])
      expect(new Set(players).size).toBe(players.length)
    }
  })
  it('standings count points, wins, draws and losses; podium once all are played', () => {
    let d = makeDraw(ids(4), 'liga', OPTS, seeded(4))
    const find = (x: string, y: string) => d.matches.find((m) => [m.a, m.b].sort().join() === [x, y].sort().join())!
    // p1 beats everyone; p2 draws p3; p2 beats p4; p3 beats p4
    d = setResult(d, find('p1', 'p2').id, { winner: 'p1' }, OPTS)
    d = setResult(d, find('p1', 'p3').id, { winner: 'p1' }, OPTS)
    expect(podium(d, OPTS)).toEqual([null, null, null])
    d = setResult(d, find('p1', 'p4').id, { winner: 'p1' }, OPTS)
    d = setResult(d, find('p2', 'p3').id, { winner: null, draw: true }, OPTS)
    d = setResult(d, find('p2', 'p4').id, { winner: 'p2' }, OPTS)
    expect(isComplete(d)).toBe(false)
    d = setResult(d, find('p3', 'p4').id, { winner: 'p3' }, OPTS)
    const t = standings(d, OPTS)
    // p2 and p3 tie on everything (their match was a draw): either order
    expect(t[0]).toMatchObject({ id: 'p1', played: 3, won: 3, drawn: 0, lost: 0, points: 9 })
    expect([t[1].id, t[2].id].sort()).toEqual(['p2', 'p3'])
    for (const r of [t[1], t[2]]) expect(r).toMatchObject({ played: 3, won: 1, drawn: 1, lost: 1, points: 4 })
    expect(t[3]).toMatchObject({ id: 'p4', played: 3, won: 0, drawn: 0, lost: 3, points: 0 })
    expect(isComplete(d)).toBe(true)
    expect(podium(d, OPTS)).toEqual(t.slice(0, 3).map((r) => r.id))
  })
  it('head-to-head breaks a tie on points and wins', () => {
    let d = makeDraw(ids(3), 'liga', OPTS, seeded(2))
    const find = (x: string, y: string) => d.matches.find((m) => [m.a, m.b].sort().join() === [x, y].sort().join())!
    // cycle: p1>p2, p2>p3, p3>p1 → all 3 pts; then custom points make a 2-way tie
    d = setResult(d, find('p1', 'p2').id, { winner: 'p2' }, OPTS)
    d = setResult(d, find('p2', 'p3').id, { winner: 'p3' }, OPTS)
    d = setResult(d, find('p1', 'p3').id, { winner: null, draw: true }, OPTS)
    // p3: 1 win + 1 draw = 4, p2: 1 win = 3, p1: 1 draw = 1
    expect(standings(d, OPTS).map((r) => r.id)).toEqual(['p3', 'p2', 'p1'])
    // with 0 points per draw p3 and p2 tie on 3 points and 1 win: p3 beat p2
    const zero = { ...OPTS, points: { win: 3, draw: 0, loss: 0 } }
    expect(standings(d, zero).map((r) => r.id).slice(0, 2)).toEqual(['p3', 'p2'])
  })
})

describe('groups + elimination', () => {
  it('needs at least 4 participants', () => {
    expect(() => makeDraw(ids(3), 'grupos', OPTS, seeded(1))).toThrow()
  })
  it('7 participants: balanced random groups, knockout filled once groups finish, cleared when a group result changes', () => {
    let d = makeDraw(ids(7), 'grupos', OPTS, seeded(7))
    expect(d.groups).toHaveLength(3)
    const sizes = d.groups.map((g) => g.length)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
    expect(d.groups.flat().sort()).toEqual(ids(7).sort())
    const groupMatches = d.matches.filter((m) => m.stage === 'grupo')
    d.groups.forEach((g, gi) => {
      const ms = groupMatches.filter((m) => m.group === gi)
      expect(ms).toHaveLength((g.length * (g.length - 1)) / 2)
      for (const m of ms) expect(g.includes(m.a!) && g.includes(m.b!)).toBe(true)
    })
    // 3 groups × 2 = 6 entrants → bracket of 8, empty for now
    expect(round(d, 1)).toHaveLength(4)
    expect(llave(d).every((m) => !m.a && !m.b && !m.winner)).toBe(true)
    // play the groups: the first listed member of each pair wins (ids order)
    const gm = d.matches.filter((m) => m.stage === 'grupo')
    for (const m of gm.slice(0, -1)) d = setResult(d, m.id, { winner: [m.a!, m.b!].sort()[0] }, OPTS)
    expect(llave(d).every((m) => !m.a && !m.b)).toBe(true)
    const last = gm[gm.length - 1]
    d = setResult(d, last.id, { winner: [last.a!, last.b!].sort()[0] }, OPTS)
    const r1 = round(d, 1)
    const entrants = r1.flatMap((m) => [m.a, m.b]).filter(Boolean) as string[]
    expect(entrants).toHaveLength(6)
    const groupOf = (id: string) => d.groups.findIndex((g) => g.includes(id))
    const qualified = d.groups.flatMap((_, gi) => standings(d, OPTS, gi).slice(0, 2).map((r) => r.id))
    expect([...entrants].sort()).toEqual([...qualified].sort())
    // nobody meets someone of their own group in the first round; the 2 byes go to group winners
    for (const m of r1) if (m.a && m.b) expect(groupOf(m.a)).not.toBe(groupOf(m.b))
    const winners = d.groups.map((_, gi) => standings(d, OPTS, gi)[0].id)
    for (const m of r1.filter((x) => isBye(x))) expect(winners).toContain(m.winner)
    expect(r1.filter((x) => isBye(x))).toHaveLength(2)
    // play one knockout match, then change a group result: the knockout is rebuilt and loses its results
    const real = r1.find((m) => m.a && m.b)!
    d = setResult(d, real.id, { winner: real.a }, OPTS)
    expect(hasResults(d)).toBe(true)
    d = setResult(d, last.id, { winner: null }, OPTS)
    expect(llave(d).every((m) => !m.a && !m.b && !m.winner)).toBe(true)
    d = setResult(d, last.id, { winner: [last.a!, last.b!].sort()[0] }, OPTS)
    expect(round(d, 1).flatMap((m) => [m.a, m.b]).filter(Boolean)).toHaveLength(6)
    expect(llave(d).filter((m) => m.round > 1).every((m) => !m.winner)).toBe(true)
    // play out → podium from the knockout final
    d = playOut(d)
    expect(isComplete(d)).toBe(true)
    expect(podium(d, OPTS)[0]).toBe(final(d).winner)
  })
  it('a single group sends its top 2 to a final', () => {
    let d = makeDraw(ids(4), 'grupos', { ...OPTS, groupSize: 4, advance: 1 }, seeded(4))
    expect(d.groups).toHaveLength(1)
    expect(llave(d)).toHaveLength(1)
    for (const m of d.matches.filter((x) => x.stage === 'grupo')) d = setResult(d, m.id, { winner: [m.a!, m.b!].sort()[0] }, OPTS)
    const f = llave(d)[0]
    expect([f.a, f.b].sort()).toEqual(['p1', 'p2'])
  })
})
