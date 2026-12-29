import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '../../../ui/Icon'
import { ShowMore } from '../../../ui/ShowMore'
import { useShowMore } from '../../../ui/useShowMore'
import { usePersisted } from '../../../lib/persist'
import { LIMITS, PRESETS, fmt, parseDuration, position, routineError, timeline, totalSeconds, type Block, type Routine } from './engine'
import { NAME_MAX, deleteRoutine, listRoutines, nameError, routinesKey, saveRoutine, updateRoutine, type SavedRoutine } from './api'
import { useFullscreen } from '../useFullscreen'

// Herramientas → Temporizador (odd/tasks/herramientas.md S2): rounds of exercise with presets, named routines saved for
// the school's team, beeps, the screen kept on, and full screen.

type Props = { schoolId: string; userId: string | null; canManage: boolean }
type Status = 'idle' | 'running' | 'paused'

const KIND_TEXT = { preparacion: 'Preparación', trabajo: 'Trabajo', descanso: 'Descanso' } as const

export function Temporizador({ schoolId, userId, canManage }: Props) {
  const [routine, setRoutine] = usePersisted<Routine>('tools.timer.routine', PRESETS[0].routine)
  const [loaded, setLoaded] = usePersisted<{ id: string; name: string } | null>('tools.timer.loaded', null)
  const problem = routineError(routine)
  const steps = useMemo(() => (problem ? [] : timeline(routine)), [routine, problem])

  const change = (r: Routine) => setRoutine(r)
  const pickPreset = (r: Routine) => { setRoutine(r); setLoaded(null) }

  return (
    <div className="tmr">
      <Runner key={JSON.stringify(routine)} steps={steps} rounds={routine.rounds} disabled={Boolean(problem)} />
      <div className="tmr__side">
        <section className="tmr__edit" aria-labelledby="tmr-edit-h">
          <h3 className="ajustes__sub" id="tmr-edit-h">{loaded ? `Rutina: ${loaded.name}` : 'Rutina'}</h3>
          <div className="pick-chips" role="group" aria-label="Rutinas de ejemplo">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className="pick-chip" title={p.hint} onClick={() => pickPreset(p.routine)}>{p.name}</button>
            ))}
          </div>
          <Editor routine={routine} onChange={change} />
          {problem
            ? <p className="alert" role="alert">{problem}</p>
            : <p className="hint">{routine.rounds} {routine.rounds === 1 ? 'round' : 'rounds'} · total {fmt(totalSeconds(routine) * 1000)}</p>}
        </section>
        <Saved schoolId={schoolId} userId={userId} canManage={canManage} routine={routine} invalid={Boolean(problem)}
          loaded={loaded} onLoad={(r) => { setRoutine(r.config); setLoaded({ id: r.id, name: r.name }) }}
          onForget={(id) => { if (loaded?.id === id) setLoaded(null) }} onSaved={(l) => setLoaded(l)} />
      </div>
    </div>
  )
}

// ---- Runner: the clock is the source of truth (elapsed = base + now − startedAt), so it never drifts -----------------------

function Runner({ steps, rounds, disabled }: { steps: ReturnType<typeof timeline>; rounds: number; disabled: boolean }) {
  const [status, setStatus] = useState<Status>('idle')
  const [base, setBase] = useState(0)
  const [startedAt, setStartedAt] = useState(0)
  const [now, setNow] = useState(0)
  const [sound, setSound] = usePersisted('tools.timer.sound', true)
  const box = useRef<HTMLDivElement>(null)
  const full = useFullscreen(box)
  const audio = useRef<AudioContext | null>(null)

  const elapsed = status === 'running' ? base + (now - startedAt) : base
  const pos = steps.length ? position(steps, elapsed) : null
  const done = Boolean(pos?.done)

  useEffect(() => {
    if (status !== 'running') return
    const t = setInterval(() => setNow(performance.now()), 100)
    return () => clearInterval(t)
  }, [status])

  // finished: stop on the last 0:00
  useEffect(() => {
    if (status === 'running' && done) { setBase(elapsed); setStatus('paused') }
  }, [status, done, elapsed])

  // beeps: a long one when a step starts, short ones at 3-2-1, three at the end
  const secLeft = pos ? Math.ceil(pos.remainingMs / 1000) : 0
  const last = useRef({ index: -1, sec: -1, done: false })
  useEffect(() => {
    if (!pos) return
    const prev = last.current
    last.current = { index: pos.index, sec: secLeft, done }
    if (status !== 'running' || !sound) return
    const ctx = audio.current
    if (!ctx) return
    if (done && !prev.done) return void [0, 0.25, 0.5].forEach((d) => beep(ctx, 880, 0.18, d))
    if (pos.index !== prev.index && prev.index !== -1) return beep(ctx, pos.step.kind === 'descanso' ? 520 : 760, 0.45)
    if (secLeft !== prev.sec && secLeft >= 1 && secLeft <= 3) beep(ctx, 660, 0.12)
  }, [pos, secLeft, done, status, sound])

  useWakeLock(status === 'running')

  function start() {
    if (disabled || !steps.length) return
    if (!audio.current && typeof window !== 'undefined' && 'AudioContext' in window) audio.current = new AudioContext()
    void audio.current?.resume?.()
    const t = performance.now()
    if (done) setBase(0)
    setStartedAt(t); setNow(t); setStatus('running')
  }
  function pause() { setBase(elapsed); setStatus('paused') }
  function jump(ms: number) {
    const t = performance.now()
    last.current = { index: -1, sec: -1, done: false }
    setBase(Math.max(0, ms)); setStartedAt(t); setNow(t)
    if (status === 'idle') setStatus('paused')
  }
  function next() { if (pos && pos.index < steps.length - 1) jump(steps[pos.index + 1].startMs) }
  function prev() {
    if (!pos) return
    const into = elapsed - pos.step.startMs
    jump(into > 2000 || pos.index === 0 ? pos.step.startMs : steps[pos.index - 1].startMs)
  }
  function restart() { setBase(0); setStatus('idle'); last.current = { index: -1, sec: -1, done: false } }

  const step = pos?.step
  const nextStep = pos && !done ? steps[pos.index + 1] : undefined
  const phase = !step || done ? 'idle' : step.kind
  const progress = step ? 1 - pos!.remainingMs / (step.seconds * 1000) : 0

  return (
    <div ref={box} className={`timer timer--${phase}${full.on ? ' is-max' : ''}`}>
      <div className="timer__display" role="timer" aria-label="Temporizador">
        <span className="timer__label">{done ? 'Terminado' : step?.label ?? 'Rutina incompleta'}</span>
        <span className="timer__digits">{pos ? fmt(pos.remainingMs) : '0:00'}</span>
        <span className="timer__meta">
          {step && step.round > 0 && !done && <span>Round {step.round} de {rounds}</span>}
          {step && !done && KIND_TEXT[step.kind] !== step.label && <span>{KIND_TEXT[step.kind]}</span>}
          {pos && !done && <span>Quedan {fmt(pos.totalLeftMs)}</span>}
        </span>
        <span className="timer__next">{nextStep ? `Sigue: ${nextStep.label} ${fmt(nextStep.seconds * 1000)}` : done ? '¡Buen trabajo!' : 'Último bloque'}</span>
        <span className="timer__bar" aria-hidden="true"><span style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress))})` }} /></span>
      </div>
      <div className="timer__controls">
        <button type="button" className="timer__ctl" aria-label="Anterior" title="Anterior" onClick={prev} disabled={disabled}><Icon name="prev" size={20} /></button>
        {status === 'running'
          ? <button type="button" className="timer__main" onClick={pause}><Icon name="pause" size={22} /> Pausar</button>
          : <button type="button" className="timer__main" onClick={start} disabled={disabled}><Icon name="play" size={22} /> {status === 'paused' && !done ? 'Continuar' : 'Iniciar'}</button>}
        <button type="button" className="timer__ctl" aria-label="Siguiente" title="Siguiente" onClick={next} disabled={disabled}><Icon name="next" size={20} /></button>
        <button type="button" className="timer__ctl" aria-label="Reiniciar" title="Reiniciar" onClick={restart} disabled={disabled}><Icon name="restart" size={20} /></button>
        <button type="button" className="timer__ctl" aria-label={sound ? 'Silenciar' : 'Activar sonido'} title={sound ? 'Silenciar' : 'Activar sonido'} aria-pressed={!sound} onClick={() => setSound(!sound)}>
          <Icon name={sound ? 'volume' : 'mute'} size={20} />
        </button>
        <button type="button" className="timer__ctl" aria-label={full.on ? 'Salir de pantalla completa' : 'Pantalla completa'} title={full.on ? 'Salir de pantalla completa' : 'Pantalla completa'} onClick={full.toggle}>
          <Icon name={full.on ? 'shrink' : 'expand'} size={20} />
        </button>
      </div>
    </div>
  )
}

function beep(ctx: AudioContext, freq: number, seconds: number, delay = 0) {
  try {
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t); osc.stop(t + seconds + 0.02)
  } catch { /* no audio: the timer still works */ }
}

/** Keeps the screen on while the timer runs (browsers with the Wake Lock API); asks again when the tab comes back. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
    if (!on || !wl) return
    let lock: { release: () => Promise<void> } | null = null
    let alive = true
    const ask = () => { wl.request('screen').then((l) => { if (alive) lock = l; else void l.release() }).catch(() => {}) }
    const onVis = () => { if (document.visibilityState === 'visible') ask() }
    ask()
    document.addEventListener('visibilitychange', onVis)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => {}) }
  }, [on])
}

// ---- Editor --------------------------------------------------------------------------------------------------------------

function Editor({ routine, onChange }: { routine: Routine; onChange: (r: Routine) => void }) {
  const set = (patch: Partial<Routine>) => onChange({ ...routine, ...patch })
  const setBlock = (i: number, patch: Partial<Block>) => set({ blocks: routine.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) })
  return (
    <div className="tmr__form">
      <div className="tmr__row">
        <div className="field">
          <label htmlFor="tmr-rounds">Rounds</label>
          <input id="tmr-rounds" className="input" type="number" inputMode="numeric" min={1} max={LIMITS.rounds} value={Number.isFinite(routine.rounds) ? routine.rounds : ''}
            onChange={(e) => set({ rounds: e.target.value === '' ? NaN : Number(e.target.value) })} />
        </div>
        <DurationField id="tmr-prep" label="Preparación" seconds={routine.prep} onChange={(s) => set({ prep: s })} />
        <DurationField id="tmr-rest" label="Descanso entre rounds" seconds={routine.rest} onChange={(s) => set({ rest: s })} />
      </div>
      <p className="tmr__blocks-h"><strong>Cada round</strong> <span className="hint">en orden</span></p>
      <ol className="tmr__blocks">
        {routine.blocks.map((b, i) => (
          <li key={i} className={`tmr__block tmr__block--${b.kind}`}>
            <input className="input" aria-label={`Nombre del bloque ${i + 1}`} maxLength={LIMITS.name} value={b.name} onChange={(e) => setBlock(i, { name: e.target.value })} />
            <DurationInput label={`Duración del bloque ${i + 1}`} seconds={b.seconds} onChange={(s) => setBlock(i, { seconds: s })} />
            <select className="input" aria-label={`Tipo del bloque ${i + 1}`} value={b.kind} onChange={(e) => setBlock(i, { kind: e.target.value as Block['kind'] })}>
              <option value="trabajo">Trabajo</option>
              <option value="descanso">Descanso</option>
            </select>
            <button type="button" className="icon-btn" aria-label={`Quitar bloque ${i + 1}`} disabled={routine.blocks.length === 1}
              onClick={() => set({ blocks: routine.blocks.filter((_, j) => j !== i) })}>
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ol>
      {routine.blocks.length < LIMITS.blocks && (
        <button type="button" className="btn btn--ghost" onClick={() => set({ blocks: [...routine.blocks, { name: `Ejercicio ${routine.blocks.length + 1}`, seconds: 30, kind: 'trabajo' }] })}>
          <Icon name="plus" size={16} /> Agregar bloque
        </button>
      )}
    </div>
  )
}

function DurationField({ id, label, seconds, onChange }: { id: string; label: string; seconds: number; onChange: (s: number) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <DurationInput id={id} seconds={seconds} onChange={onChange} />
    </div>
  )
}

/** "m:ss" text box; an unreadable value becomes NaN so the routine's validation names the problem. */
function DurationInput({ id, label, seconds, onChange }: { id?: string; label?: string; seconds: number; onChange: (s: number) => void }) {
  const shown = Number.isFinite(seconds) ? fmt(seconds * 1000) : ''
  const [text, setText] = useState(shown)
  const [synced, setSynced] = useState(seconds)
  if (seconds !== synced && !(Number.isNaN(seconds) && Number.isNaN(synced))) { setSynced(seconds); if (parseDuration(text) !== seconds) setText(shown) }
  return (
    <input id={id} aria-label={label} className="input tmr__dur" inputMode="numeric" placeholder="m:ss" value={text}
      onChange={(e) => { setText(e.target.value); const s = parseDuration(e.target.value); setSynced(s ?? NaN); onChange(s ?? NaN) }} />
  )
}

// ---- Saved routines ----------------------------------------------------------------------------------------------------

type SavedProps = {
  schoolId: string; userId: string | null; canManage: boolean; routine: Routine; invalid: boolean
  loaded: { id: string; name: string } | null
  onLoad: (r: SavedRoutine) => void; onForget: (id: string) => void; onSaved: (l: { id: string; name: string } | null) => void
}

function Saved({ schoolId, userId, canManage, routine, invalid, loaded, onLoad, onForget, onSaved }: SavedProps) {
  const qc = useQueryClient()
  const key = routinesKey(schoolId)
  const list = useQuery({ queryKey: key, queryFn: () => listRoutines(schoolId) })
  const { shown, more } = useShowMore('tools.routines', 10)
  const [naming, setNaming] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const done = () => qc.invalidateQueries({ queryKey: key })
  const mine = (r: SavedRoutine) => canManage || (userId !== null && r.created_by === userId)

  const save = useMutation({
    mutationFn: (name: string) => saveRoutine(schoolId, name, routine),
    onMutate: () => { setError(null); setNotice(null) },
    onSuccess: (_v, name) => { setNaming(null); setNotice(`Guardada: ${name.trim()}`); onSaved(null); return done() },
    onError: (e: Error) => setError(e.message),
  })
  const update = useMutation({
    mutationFn: (l: { id: string; name: string }) => updateRoutine(l.id, { name: l.name, config: routine }),
    onMutate: () => { setError(null); setNotice(null) },
    onSuccess: (_v, l) => { setNotice(`Cambios guardados en ${l.name}`); return done() },
    onError: (e: Error) => setError(e.message),
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteRoutine(id),
    onMutate: () => { setError(null); setNotice(null) },
    onSuccess: (_v, id) => { setConfirmId(null); onForget(id); return done() },
    onError: (e: Error) => setError(e.message),
  })
  const busy = save.isPending || update.isPending || remove.isPending
  const rows = list.data ?? []
  const loadedRow = loaded ? rows.find((r) => r.id === loaded.id) : undefined

  function submit(e: FormEvent) {
    e.preventDefault()
    const p = nameError(naming ?? '')
    if (p) return setError(p)
    save.mutate(naming!)
  }

  return (
    <section className="tmr__saved" aria-labelledby="tmr-saved-h">
      <h3 className="ajustes__sub" id="tmr-saved-h">Rutinas guardadas</h3>
      <p className="hint">Las ve todo el equipo de la escuela. Las cambia o elimina quien las creó o un administrador.</p>
      {naming === null ? (
        <span className="form-actions">
          {loadedRow && mine(loadedRow) && (
            <button type="button" className="btn" disabled={busy || invalid} onClick={() => update.mutate({ id: loadedRow.id, name: loadedRow.name })}>Guardar cambios</button>
          )}
          <button type="button" className={loadedRow && mine(loadedRow) ? 'btn btn--ghost' : 'btn'} disabled={busy || invalid} onClick={() => { setError(null); setNaming('') }}>
            {loadedRow ? 'Guardar como nueva' : 'Guardar rutina'}
          </button>
        </span>
      ) : (
        <form className="tmr__name" onSubmit={submit} noValidate>
          <input className="input" aria-label="Nombre de la rutina" placeholder="Ej: Boxeo martes" autoFocus maxLength={NAME_MAX} value={naming}
            onChange={(e) => setNaming(e.target.value)} />
          <span className="form-actions">
            <button type="submit" className="btn" disabled={busy}>Guardar</button>
            <button type="button" className="btn btn--ghost" onClick={() => { setNaming(null); setError(null) }}>Cancelar</button>
          </span>
        </form>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="alert alert--ok" role="status">{notice}</p>}
      {list.isLoading && <p className="hint">Cargando…</p>}
      {list.isError && <p className="alert">No se pudieron cargar las rutinas.</p>}
      {list.isSuccess && rows.length === 0 && <p className="hint">Todavía no hay rutinas guardadas.</p>}
      {rows.length > 0 && (
        <ul className="tmr__list">
          {rows.slice(0, shown).map((r) => (
            <li key={r.id} className={`tmr__item${loaded?.id === r.id ? ' is-on' : ''}`}>
              <span className="tmr__item-text">
                <strong>{r.name}</strong>
                <span className="hint">{r.config.rounds} {r.config.rounds === 1 ? 'round' : 'rounds'} · {fmt(totalSeconds(r.config) * 1000)}</span>
              </span>
              <span className="tmr__item-tools">
                <button type="button" className="btn btn--ghost btn--sm" aria-label={`Usar: ${r.name}`} onClick={() => { setNotice(null); onLoad(r) }}>Usar</button>
                {mine(r) && (
                  <button type="button" className="icon-btn" aria-label={`Eliminar: ${r.name}`} onClick={() => setConfirmId(r.id)}><Icon name="trash" size={18} /></button>
                )}
              </span>
              {confirmId === r.id && (
                <div className="tmr__confirm" role="group" aria-label="Confirmar eliminación">
                  <p className="hint">¿Eliminar «{r.name}»? Se borra para todo el equipo.</p>
                  <span className="form-actions">
                    <button type="button" className="btn btn--danger" disabled={busy} onClick={() => remove.mutate(r.id)}>Sí, eliminar</button>
                    <button type="button" className="btn btn--ghost" onClick={() => setConfirmId(null)}>Cancelar</button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ShowMore shown={shown} total={rows.length} onMore={more} noun="rutinas" />
    </section>
  )
}
