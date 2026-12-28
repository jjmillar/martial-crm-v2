import { describe, expect, it } from 'vitest'
import { BUBBLE, EDGE, loadPlace, toPlace, toXY } from './bubble'

describe('assistant bubble place', () => {
  it('defaults to the bottom-right corner', () => {
    expect(loadPlace(null)).toEqual({ fx: 1, fy: 1 })
    expect(loadPlace('not json')).toEqual({ fx: 1, fy: 1 })
    expect(toXY({ fx: 1, fy: 1 }, 1440, 900)).toEqual({ x: 1440 - BUBBLE - EDGE, y: 900 - BUBBLE - EDGE })
  })

  it('keeps the bubble inside the window', () => {
    expect(toPlace(-500, 5000, 1440, 900)).toEqual({ fx: 0, fy: 1 })
    expect(toXY(loadPlace('{"fx":7,"fy":-2}'), 1440, 900)).toEqual({ x: 1440 - BUBBLE - EDGE, y: EDGE })
  })

  it('round-trips a dragged spot and scales it with the window', () => {
    const p = toPlace(700, 400, 1440, 900)
    const back = toXY(p, 1440, 900)
    expect(Math.round(back.x)).toBe(700)
    expect(Math.round(back.y)).toBe(400)
    const small = toXY(p, 1024, 700)
    expect(small.x).toBeLessThanOrEqual(1024 - BUBBLE - EDGE)
    expect(small.y).toBeLessThanOrEqual(700 - BUBBLE - EDGE)
  })
})
