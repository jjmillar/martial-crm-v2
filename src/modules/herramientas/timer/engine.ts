// Round timer (odd/tasks/herramientas.md S2). A routine is a preparation, N rounds of blocks and a rest between rounds;
// it expands into a flat timeline of steps. The runner keeps only "elapsed ms" (from the clock) and asks where it is.

export type BlockKind = 'trabajo' | 'descanso'
export type Block = { name: string; seconds: number; kind: BlockKind }
export type Routine = { prep: number; rounds: number; rest: number; blocks: Block[] }
export type StepKind = 'preparacion' | BlockKind
export type Step = { label: string; kind: StepKind; seconds: number; round: number; startMs: number }

export const LIMITS = { prep: 60, rounds: 50, rest: 600, blocks: 12, blockMin: 5, blockMax: 3600, name: 30 } as const

export const PRESETS: { id: string; name: string; hint: string; routine: Routine }[] = [
  { id: 'boxeo', name: 'Boxeo', hint: '3 rounds de 3:00, descanso 1:00', routine: { prep: 10, rounds: 3, rest: 60, blocks: [{ name: 'Round', seconds: 180, kind: 'trabajo' }] } },
  { id: 'tabata', name: 'Tabata', hint: '8 × 0:20 de trabajo y 0:10 de pausa', routine: { prep: 10, rounds: 8, rest: 10, blocks: [{ name: 'Trabajo', seconds: 20, kind: 'trabajo' }] } },
  { id: 'bjj', name: 'Rolas BJJ', hint: '5 rolas de 5:00, descanso 1:00', routine: { prep: 10, rounds: 5, rest: 60, blocks: [{ name: 'Rola', seconds: 300, kind: 'trabajo' }] } },
  { id: 'circuito', name: 'Circuito', hint: '4 vueltas de 3 ejercicios', routine: { prep: 10, rounds: 4, rest: 60, blocks: [
    { name: 'Burpees', seconds: 40, kind: 'trabajo' }, { name: 'Pausa', seconds: 15, kind: 'descanso' },
    { name: 'Sentadillas', seconds: 40, kind: 'trabajo' }, { name: 'Pausa', seconds: 15, kind: 'descanso' },
    { name: 'Abdominales', seconds: 40, kind: 'trabajo' },
  ] } },
]

export function timeline(r: Routine): Step[] {
  const steps: Step[] = []
  let t = 0
  const push = (label: string, kind: StepKind, seconds: number, round: number) => {
    if (seconds <= 0) return
    steps.push({ label, kind, seconds, round, startMs: t })
    t += seconds * 1000
  }
  push('Preparación', 'preparacion', r.prep, 0)
  for (let round = 1; round <= r.rounds; round++) {
    for (const b of r.blocks) push(b.name.trim(), b.kind, b.seconds, round)
    if (round < r.rounds) push('Descanso', 'descanso', r.rest, round)
  }
  return steps
}

export const totalSeconds = (r: Routine) => r.prep + r.rounds * r.blocks.reduce((s, b) => s + b.seconds, 0) + Math.max(0, r.rounds - 1) * r.rest

export type Position = { index: number; step: Step; remainingMs: number; totalLeftMs: number; done: boolean }

/** Where the timeline is after `elapsedMs`. Past the end: the last step, done. */
export function position(steps: Step[], elapsedMs: number): Position {
  const last = steps[steps.length - 1]
  const end = last.startMs + last.seconds * 1000
  if (elapsedMs >= end) return { index: steps.length - 1, step: last, remainingMs: 0, totalLeftMs: 0, done: true }
  const e = Math.max(0, elapsedMs)
  let i = 0
  while (i < steps.length - 1 && steps[i + 1].startMs <= e) i++
  const s = steps[i]
  return { index: i, step: s, remainingMs: s.startMs + s.seconds * 1000 - e, totalLeftMs: end - e, done: false }
}

const int = (n: unknown) => typeof n === 'number' && Number.isInteger(n)

/** null when the routine is valid; otherwise what to fix, in Spanish. */
export function routineError(r: Routine): string | null {
  if (!int(r.prep) || r.prep < 0 || r.prep > LIMITS.prep) return `La preparación va de 0 a ${LIMITS.prep} segundos.`
  if (!int(r.rounds) || r.rounds < 1 || r.rounds > LIMITS.rounds) return `Los rounds van de 1 a ${LIMITS.rounds}.`
  if (!int(r.rest) || r.rest < 0 || r.rest > LIMITS.rest) return 'El descanso entre rounds va de 0 a 10 minutos.'
  if (!Array.isArray(r.blocks) || r.blocks.length === 0) return 'Agrega al menos un bloque al round.'
  if (r.blocks.length > LIMITS.blocks) return `Un round tiene como máximo ${LIMITS.blocks} bloques.`
  for (const b of r.blocks) {
    if (typeof b.name !== 'string' || !b.name.trim()) return 'Cada bloque necesita un nombre.'
    if (b.name.trim().length > LIMITS.name) return `El nombre de un bloque tiene como máximo ${LIMITS.name} letras.`
    if (b.kind !== 'trabajo' && b.kind !== 'descanso') return 'Cada bloque es de trabajo o de descanso.'
    if (!int(b.seconds) || b.seconds < LIMITS.blockMin) return 'Cada bloque dura al menos 5 segundos.'
    if (b.seconds > LIMITS.blockMax) return 'Cada bloque dura como máximo 60 minutos.'
  }
  return null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "3:00", "0:59", "1:02:05". Partial seconds round up, so the display reaches 0:00 exactly at the change. */
export function fmt(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/** "3:00" → 180, "45" → 45, "1:02:05" → 3725; null if it isn't a duration. */
export function parseDuration(text: string): number | null {
  const parts = text.trim().split(':')
  if (parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p))) return null
  const nums = parts.map(Number)
  if (nums.slice(1).some((n) => n > 59)) return null
  return nums.reduce((acc, n) => acc * 60 + n, 0)
}
