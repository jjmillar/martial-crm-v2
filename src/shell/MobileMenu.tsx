import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { NavLink, useLocation } from '../lib/nav'
import type { ModuleManifest } from '../modules/types'
import { Icon } from '../ui/Icon'
import { ThemeToggle } from '../ui/ThemeToggle'
import { closeDialog } from '../ui/motion'
import { SchoolSwitcher } from './SchoolSwitcher'
import { useSchool } from '../lib/school'
import { useAssistant } from '../modules/asistente/context'
import { AssistantMark } from '../modules/asistente/Mark'

// Mobile navigation (S4): a draggable floating hamburger button that opens a sheet with every module,
// plus account and logout. Released, it snaps to the nearest side edge; the position is remembered per device.

type Props = { nav: ModuleManifest[]; who: string; roleText: string; onSignOut: () => void; pending?: number }
type Spot = { side: 'left' | 'right'; y: number } // y = fraction of the usable height (0 top … 1 bottom)

const SIZE = 56
const EDGE = 12
const DRAG_THRESHOLD = 6
const STORE_KEY = 'mcrm.menuFab'
const STACK_GAP = 12 // the assistant bubble sits this far above the menu button

function loadSpot(): Spot {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Spot | null
    if (s && (s.side === 'left' || s.side === 'right') && typeof s.y === 'number') return { side: s.side, y: Math.min(1, Math.max(0, s.y)) }
  } catch { /* storage unavailable */ }
  return { side: 'right', y: 1 }
}

function saveSpot(s: Spot) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)) } catch { /* storage unavailable */ }
}

// Stable viewport height (100svh): on phones window.innerHeight grows and shrinks while scrolling, as the
// address bar hides and shows; measuring that would make the button slide around on every scroll.
let probe: HTMLDivElement | null = null
function viewHeight() {
  if (!probe) {
    probe = document.createElement('div')
    probe.setAttribute('aria-hidden', 'true')
    probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none'
    document.body.appendChild(probe)
  }
  return probe.offsetHeight || window.innerHeight
}

// Usable vertical band: below the top bar area (plus room for the assistant bubble on top), above the bottom safe area.
function band(extraTop = 0) {
  const top = 72 + extraTop
  const bottom = viewHeight() - SIZE - EDGE - 8
  return { top, bottom: Math.max(top, bottom) }
}

function spotToXY(s: Spot, extraTop = 0) {
  const { top, bottom } = band(extraTop)
  return { x: s.side === 'left' ? EDGE : window.innerWidth - SIZE - EDGE, y: top + s.y * (bottom - top) }
}

export function MobileMenu({ nav, who, roleText, onSignOut, pending = 0 }: Props) {
  const sheet = useRef<HTMLDialogElement>(null)
  const { schools } = useSchool()
  const assistant = useAssistant()
  const stack = assistant.available ? SIZE + STACK_GAP : 0
  const { pathname } = useLocation()
  const [spot, setSpot] = useState<Spot>(loadSpot)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const [, setTick] = useState(0)
  const [ready, setReady] = useState(false)
  const start = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null)
  // Latest drag position in a ref: pointerup can arrive before React re-renders with the drag state.
  const dragPos = useRef<{ x: number; y: number } | null>(null)
  // A drag must never end up as a tap: the click that follows the release is swallowed.
  const swallowClick = useRef(false)

  // Close the sheet whenever navigation happens.
  useEffect(() => {
    closeDialog(sheet.current)
  }, [pathname])

  // Enable the snap animation only after the first paint, so it doesn't fly in from the corner.
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])

  // Re-place the button when the viewport really changes (rotation, window size), not when the
  // address bar hides or shows while scrolling.
  useEffect(() => {
    let last = `${window.innerWidth}x${viewHeight()}`
    const onResize = () => {
      const now = `${window.innerWidth}x${viewHeight()}`
      if (now !== last) { last = now; setTick((t) => t + 1) }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const open = useCallback(() => sheet.current?.showModal(), [])

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    const { x, y } = spotToXY(spot, stack)
    start.current = { px: e.clientX, py: e.clientY, x, y, moved: false }
    dragPos.current = null
    swallowClick.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.px
    const dy = e.clientY - s.py
    if (!s.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    s.moved = true
    const maxX = window.innerWidth - SIZE - EDGE
    const { top, bottom } = band(stack)
    dragPos.current = { x: Math.min(maxX, Math.max(EDGE, s.x + dx)), y: Math.min(bottom, Math.max(top, s.y + dy)) }
    setDrag(dragPos.current)
  }

  function onPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current
    start.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    const p = dragPos.current
    dragPos.current = null
    if (!s || !s.moved || !p) { setDrag(null); return } // a tap: the click handler opens the menu
    swallowClick.current = true
    const { top, bottom } = band(stack)
    const next: Spot = {
      side: p.x + SIZE / 2 < window.innerWidth / 2 ? 'left' : 'right',
      y: bottom > top ? (p.y - top) / (bottom - top) : 1,
    }
    setDrag(null)
    setSpot(next)
    saveSpot(next)
  }

  function onPointerCancel() {
    start.current = null
    dragPos.current = null
    setDrag(null)
  }

  const pos = drag ?? spotToXY(spot, stack)
  const anyActive = nav.some((m) => [m.path, ...(m.also ?? [])].some((p) => pathname.startsWith(`/app/${p}`)))

  return (
    <>
      {assistant.available && (
        // The assistant rides on top of the menu button and follows it while it is dragged (asistente-globo S2).
        <button
          type="button"
          className={`asst-fab asst-fab--stack${ready ? ' is-ready' : ''}${drag ? ' is-dragging' : ''}`}
          style={{ translate: `${pos.x}px ${pos.y - stack}px` }}
          aria-haspopup="dialog"
          aria-label="Abrir asistente"
          onClick={() => assistant.openAssistant()}
        >
          <AssistantMark />
        </button>
      )}
      <button
        type="button"
        className={`menu-fab${ready ? ' is-ready' : ''}${drag ? ' is-dragging' : ''}${anyActive ? ' active' : ''}`}
        // `translate`, not `transform`, so the press/drag `scale` never moves the button.
        style={{ translate: `${pos.x}px ${pos.y}px` }}
        aria-haspopup="dialog"
        aria-label="Abrir menú"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={() => {
          if (swallowClick.current) { swallowClick.current = false; return }
          open()
        }}
      >
        <Icon name="menu" size={24} />
        {pending > 0 && <span className="menu-fab__badge" aria-label={`${pending} pendientes`}>{pending}</span>}
      </button>

      <dialog
        ref={sheet}
        className="sheet"
        aria-label="Menú"
        onCancel={(e) => { e.preventDefault(); closeDialog(sheet.current) }}
        onClick={(e) => { if (e.target === e.currentTarget) closeDialog(sheet.current) }}
      >
        <div className="sheet__body">
          <div className="sheet__head">
            {/* The school (a selector with several): it no longer sits in a top bar on phones */}
            {schools.length > 0 ? <span className="sheet__school"><SchoolSwitcher /></span> : <strong className="sheet__title">Menú</strong>}
            <button type="button" className="icon-btn" onClick={() => closeDialog(sheet.current)} aria-label="Cerrar">
              <Icon name="close" />
            </button>
          </div>

          <nav className="sheet__grid" aria-label="Secciones">
            {nav.map((m) => (
              <NavLink key={m.id} to={`/app/${m.path}`} also={m.also?.map((p) => `/app/${p}`)} className="sheet__link">
                {m.icon && <Icon name={m.icon} size={22} />}
                <span>{m.label}</span>
                {m.id === 'tareas' && pending > 0 && <span className="nav-badge sheet__badge">{pending}</span>}
              </NavLink>
            ))}
          </nav>

          <div className="sheet__account">
            <div className="sheet__who">
              <strong>{who}</strong>
              <span className="hint">{roleText}</span>
            </div>
            <div className="sheet__actions">
              <ThemeToggle />
              <button type="button" className="btn btn--ghost" onClick={onSignOut}>
                <Icon name="logout" size={16} /> Salir
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </>
  )
}
