import { useEffect, useRef, useState } from 'react'

// Signature for the informed consent: drawn with a finger, pen or mouse, or typed (keyboard users). Always ink on a
// light "paper", whatever the theme, because it ends on a printed sheet. Exports a small PNG (600×200).
const W = 600, H = 200, INK = '#14141a'
const TYPE_FONT = 'italic 600 64px "Segoe Script", "Brush Script MT", "Snell Roundhand", cursive'

type Props = { onChange: (png: string | null) => void; /** used by the "Escribir" mode */ name?: string }

export function SignaturePad({ onChange, name = '' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [mode, setMode] = useState<'dibujar' | 'escribir'>('dibujar')
  const [typed, setTyped] = useState(name)
  const [empty, setEmpty] = useState(true)

  const ctx = () => {
    const c = ref.current?.getContext('2d') ?? null
    if (c) { c.strokeStyle = INK; c.fillStyle = INK; c.lineWidth = 3.2; c.lineCap = 'round'; c.lineJoin = 'round' }
    return c
  }
  const clear = () => {
    ctx()?.clearRect(0, 0, W, H)
    setEmpty(true)
    onChange(null)
  }
  const emit = () => { if (ref.current) onChange(ref.current.toDataURL('image/png')) }

  // Typed signature: the name rendered in a handwriting face, centered.
  useEffect(() => {
    if (mode !== 'escribir') return
    const c = ctx()
    if (!c) return
    c.clearRect(0, 0, W, H)
    const text = typed.trim()
    if (!text) { setEmpty(true); onChange(null); return }
    let size = 64
    c.font = TYPE_FONT
    while (c.measureText(text).width > W - 40 && size > 28) { size -= 4; c.font = TYPE_FONT.replace('64px', `${size}px`) }
    c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(text, W / 2, H / 2 + 6)
    setEmpty(false)
    emit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, typed])

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'dibujar') return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = true
    last.current = point(e)
    const c = ctx()
    if (c && last.current) { c.beginPath(); c.arc(last.current.x, last.current.y, 1.6, 0, Math.PI * 2); c.fill() }
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return
    const p = point(e)
    const c = ctx()
    if (!c) return
    c.beginPath(); c.moveTo(last.current.x, last.current.y); c.lineTo(p.x, p.y); c.stroke()
    last.current = p
    if (empty) setEmpty(false)
  }
  const up = () => {
    if (!drawing.current) return
    drawing.current = false
    last.current = null
    setEmpty(false)
    emit()
  }

  return (
    <div className="sig">
      <div className="sig__bar">
        <span className="field__label" id="sig-label">Firma</span>
        <div className="segmented" role="group" aria-label="Cómo firmar">
          <button type="button" aria-pressed={mode === 'dibujar'} onClick={() => { setMode('dibujar'); clear() }}>Dibujar</button>
          <button type="button" aria-pressed={mode === 'escribir'} onClick={() => { setMode('escribir'); setTyped((t) => t || name) }}>Escribir</button>
        </div>
      </div>
      {mode === 'escribir' && (
        <input className="input" aria-label="Escribe tu nombre como firma" maxLength={60} value={typed} onChange={(e) => setTyped(e.target.value)} />
      )}
      <div className={`sig__paper${empty ? ' is-empty' : ''}`}>
        <canvas
          ref={ref} width={W} height={H} className="sig__canvas" aria-labelledby="sig-label" role="img"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        />
        {empty && mode === 'dibujar' && <span className="sig__hint" aria-hidden="true">Firma aquí con el dedo o el mouse</span>}
        <span className="sig__line" aria-hidden="true" />
      </div>
      {!empty && <button type="button" className="link-btn sig__clear" onClick={() => { if (mode === 'escribir') setTyped(''); else clear() }}>Borrar firma</button>}
    </div>
  )
}
