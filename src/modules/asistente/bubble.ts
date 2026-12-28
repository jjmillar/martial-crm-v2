// Where the desktop assistant bubble sits (odd/tasks/asistente-globo.md S1). Stored as fractions of the free space
// (0 = left/top edge … 1 = right/bottom edge), so a spot survives window resizes and never ends up off-screen.

export type Place = { fx: number; fy: number }
export const BUBBLE = 56
export const EDGE = 16
export const STORE_KEY = 'mcrm.asstFab'
const DEFAULT: Place = { fx: 1, fy: 1 }

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1)
const room = (vw: number, vh: number) => ({ w: Math.max(0, vw - BUBBLE - 2 * EDGE), h: Math.max(0, vh - BUBBLE - 2 * EDGE) })

export function loadPlace(raw: string | null): Place {
  try {
    const p = JSON.parse(raw ?? 'null') as Partial<Place> | null
    if (p && typeof p.fx === 'number' && typeof p.fy === 'number') return { fx: clamp01(p.fx), fy: clamp01(p.fy) }
  } catch { /* bad value: use the default */ }
  return DEFAULT
}

export function toXY(p: Place, vw: number, vh: number) {
  const { w, h } = room(vw, vh)
  return { x: EDGE + clamp01(p.fx) * w, y: EDGE + clamp01(p.fy) * h }
}

export function toPlace(x: number, y: number, vw: number, vh: number): Place {
  const { w, h } = room(vw, vh)
  return { fx: w ? clamp01((x - EDGE) / w) : 1, fy: h ? clamp01((y - EDGE) / h) : 1 }
}
