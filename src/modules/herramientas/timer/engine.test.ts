import { describe, expect, it } from 'vitest'
import { PRESETS, fmt, parseDuration, position, routineError, timeline, totalSeconds, type Routine } from './engine'

const boxeo: Routine = { prep: 10, rounds: 3, rest: 60, blocks: [{ name: 'Round', seconds: 180, kind: 'trabajo' }] }

describe('timeline', () => {
  it('expands prep, rounds and rests (no rest after the last round)', () => {
    const t = timeline(boxeo)
    expect(t.map((s) => [s.kind, s.seconds, s.round])).toEqual([
      ['preparacion', 10, 0],
      ['trabajo', 180, 1], ['descanso', 60, 1],
      ['trabajo', 180, 2], ['descanso', 60, 2],
      ['trabajo', 180, 3],
    ])
    expect(t[0].label).toBe('Preparación')
    expect(t[2].label).toBe('Descanso')
    expect(t[3].startMs).toBe((10 + 180 + 60) * 1000)
    expect(totalSeconds(boxeo)).toBe(10 + 3 * 180 + 2 * 60)
  })

  it('keeps every block of a circuit with its own name and kind, and skips zero prep/rest', () => {
    const r: Routine = { prep: 0, rounds: 2, rest: 0, blocks: [
      { name: 'Burpees', seconds: 30, kind: 'trabajo' }, { name: 'Pausa', seconds: 10, kind: 'descanso' }, { name: 'Sentadillas', seconds: 30, kind: 'trabajo' },
    ] }
    const t = timeline(r)
    expect(t.map((s) => s.label)).toEqual(['Burpees', 'Pausa', 'Sentadillas', 'Burpees', 'Pausa', 'Sentadillas'])
    expect(t[4].kind).toBe('descanso')
    expect(t[4].round).toBe(2)
  })
})

describe('position', () => {
  const t = timeline(boxeo)
  it('finds the step and the time left at an elapsed time', () => {
    expect(position(t, 0)).toMatchObject({ index: 0, remainingMs: 10_000, done: false })
    expect(position(t, 10_000)).toMatchObject({ index: 1, remainingMs: 180_000 })
    expect(position(t, 10_500)).toMatchObject({ index: 1, remainingMs: 179_500 })
    expect(position(t, 250_000)).toMatchObject({ index: 3 })
  })
  it('is done at or after the end', () => {
    const end = totalSeconds(boxeo) * 1000
    expect(position(t, end)).toMatchObject({ index: t.length - 1, remainingMs: 0, done: true })
    expect(position(t, end + 5000).done).toBe(true)
  })
  it('totalLeftMs counts down the whole routine', () => {
    expect(position(t, 1000).totalLeftMs).toBe(totalSeconds(boxeo) * 1000 - 1000)
  })
})

describe('validation', () => {
  it('accepts the presets', () => {
    for (const p of PRESETS) expect(routineError(p.routine), p.name).toBeNull()
    expect(PRESETS.map((p) => p.name)).toEqual(['Boxeo', 'Tabata', 'Rolas BJJ', 'Circuito'])
  })
  it('names the problem', () => {
    expect(routineError({ ...boxeo, rounds: 0 })).toMatch(/rounds/i)
    expect(routineError({ ...boxeo, rounds: 51 })).toMatch(/rounds/i)
    expect(routineError({ ...boxeo, prep: 61 })).toMatch(/preparación/i)
    expect(routineError({ ...boxeo, rest: 601 })).toMatch(/descanso/i)
    expect(routineError({ ...boxeo, blocks: [] })).toMatch(/bloque/i)
    expect(routineError({ ...boxeo, blocks: Array(13).fill(boxeo.blocks[0]) })).toMatch(/12/)
    expect(routineError({ ...boxeo, blocks: [{ name: '', seconds: 30, kind: 'trabajo' }] })).toMatch(/nombre/i)
    expect(routineError({ ...boxeo, blocks: [{ name: 'X', seconds: 4, kind: 'trabajo' }] })).toMatch(/5 segundos/)
    expect(routineError({ ...boxeo, blocks: [{ name: 'X', seconds: 3601, kind: 'trabajo' }] })).toMatch(/60 minutos/)
  })
})

describe('format', () => {
  it('shows m:ss rounding up partial seconds', () => {
    expect(fmt(180_000)).toBe('3:00')
    expect(fmt(179_001)).toBe('3:00')
    expect(fmt(59_000)).toBe('0:59')
    expect(fmt(0)).toBe('0:00')
    expect(fmt(3_725_000)).toBe('1:02:05')
  })
  it('parses durations', () => {
    expect(parseDuration('3:00')).toBe(180)
    expect(parseDuration('0:20')).toBe(20)
    expect(parseDuration('45')).toBe(45)
    expect(parseDuration('1:02:05')).toBe(3725)
    expect(parseDuration('abc')).toBeNull()
    expect(parseDuration('1:75')).toBeNull()
  })
})
