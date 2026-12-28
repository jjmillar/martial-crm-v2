import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { BUBBLE, EDGE, STORE_KEY, loadPlace, toPlace, toXY, type Place } from './bubble'
import { AssistantMark } from './Mark'

// Desktop assistant bubble (odd/tasks/asistente-globo.md S1): drag it anywhere in the window; a tap opens the
// assistant. Mobile hides it (CSS) and shows the one stacked on the menu button instead (MobileMenu).

const DRAG_THRESHOLD = 6

function readPlace(): Place {
  try { return loadPlace(localStorage.getItem(STORE_KEY)) } catch { return loadPlace(null) }
}

export function AssistantBubble({ onOpen }: { onOpen: () => void }) {
  const [place, setPlace] = useState<Place>(readPlace)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const [ready, setReady] = useState(false)
  const [, setTick] = useState(0)
  const start = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null)
  const dragPos = useRef<{ x: number; y: number } | null>(null)
  const swallowClick = useRef(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    const onResize = () => setTick((t) => t + 1)
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', onResize) }
  }, [])

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    const { x, y } = toXY(place, window.innerWidth, window.innerHeight)
    start.current = { px: e.clientX, py: e.clientY, x, y, moved: false }
    dragPos.current = null
    swallowClick.current = false
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.px
    const dy = e.clientY - s.py
    if (!s.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    s.moved = true
    const maxX = window.innerWidth - BUBBLE - EDGE
    const maxY = window.innerHeight - BUBBLE - EDGE
    dragPos.current = { x: Math.min(maxX, Math.max(EDGE, s.x + dx)), y: Math.min(maxY, Math.max(EDGE, s.y + dy)) }
    setDrag(dragPos.current)
  }

  function onPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const s = start.current
    start.current = null
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    const p = dragPos.current
    dragPos.current = null
    setDrag(null)
    if (!s || !s.moved || !p) return // a tap: the click opens the assistant
    swallowClick.current = true
    const next = toPlace(p.x, p.y, window.innerWidth, window.innerHeight)
    setPlace(next)
    try { localStorage.setItem(STORE_KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
  }

  const pos = drag ?? toXY(place, window.innerWidth, window.innerHeight)
  return (
    <button
      type="button"
      className={`asst-fab asst-fab--free${ready ? ' is-ready' : ''}${drag ? ' is-dragging' : ''}`}
      // `translate`, not `transform`: the press/drag `scale` would otherwise scale the position too and the bubble
      // jumped tens of pixels on every click (asistente-globo log).
      style={{ translate: `${pos.x}px ${pos.y}px` }}
      aria-haspopup="dialog"
      aria-label="Abrir asistente"
      title="Asistente (puedes arrastrarlo)"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { start.current = null; dragPos.current = null; setDrag(null) }}
      onClick={() => {
        if (swallowClick.current) { swallowClick.current = false; return }
        onOpen()
      }}
    >
      <AssistantMark />
    </button>
  )
}
