import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../ui/Icon'

// The drawing shared by the guided tours (team: GuidedTour, students: StudentTour): a spotlight that dims everything
// around the real control and follows it, and a coach card beside it (docked at the bottom on phones). The page is
// never blocked: the dimming lets clicks through.

const PAD = 8
export type Box = { top: number; left: number; width: number; height: number }

/** The first matching control that is actually on screen (lists render only one of their create buttons).
 *  A control inside a closed section (accordion) opens that section first. */
function findTarget(sel: string, opened: Set<Element>): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    const acc = el.closest('details')
    // once per step: if the person closes it again, it stays closed
    if (acc && !acc.open && !opened.has(acc)) { opened.add(acc); acc.open = true }
    const visible = typeof el.checkVisibility === 'function' ? el.checkVisibility() : el.getClientRects().length > 0
    if (visible) return el
  }
  return null
}

/** Where the spotlight goes (null while there is nothing to show), following scroll, resize and re-renders. */
function useSpotBox(target: string | null): Box | null {
  const [box, setBox] = useState<Box | null>(null)
  useLayoutEffect(() => {
    if (!target) { setBox(null); return }
    let raf = 0
    let last = ''
    let scrolled = false
    const opened = new Set<Element>()
    const started = performance.now()
    const tick = () => {
      const el = findTarget(target, opened)
      if (el) {
        if (!scrolled && performance.now() - started > 120) {
          scrolled = true
          const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
          const r0 = el.getBoundingClientRect()
          if (r0.top < 72 || r0.bottom > window.innerHeight - 200) el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
        }
        const r = el.getBoundingClientRect()
        const next = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
        const key = `${Math.round(next.top)}:${Math.round(next.left)}:${Math.round(next.width)}:${Math.round(next.height)}`
        if (key !== last) { last = key; setBox(next) }
      } else if (last) { last = ''; setBox(null) }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return box
}

export type TourAction = { label: string; run: () => void; arrow?: boolean }

type FrameProps = {
  /** Selector of the control to light up; null = no spotlight (card docked, page not dimmed). */
  target: string | null
  /** Intro and ending: centered card over a dimmed page, focus on the main button. */
  framed: boolean
  /** Changes on every step, so the card's text animates in. */
  stepKey: string
  title: string
  text: string
  /** Shows a check before the title. */
  done?: boolean
  /** "Paso N de total"; `doneUpTo` = how many dots are already done. */
  progress?: { current: number; total: number; doneUpTo: number } | null
  onSkip?: () => void
  secondary?: TourAction | null
  primary?: TourAction | null
}

export function TourFrame({ target, framed, stepKey, title, text, done, progress, onSkip, secondary, primary }: FrameProps) {
  const box = useSpotBox(framed ? null : target)
  const cardRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const [cardPos, setCardPos] = useState<{ top: number; left: number } | null>(null)

  // Beside the control on wide screens; docked (bottom) on phones and when the control is too tall to sit next to.
  const docked = !box || (typeof window !== 'undefined' && (window.innerWidth <= 760 || box.height > window.innerHeight * 0.4))
  useLayoutEffect(() => {
    if (docked || !box || !cardRef.current) { setCardPos(null); return }
    const c = cardRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const below = box.top + box.height + 14
    const top = below + c.height < vh - 16 ? below : Math.max(16, box.top - c.height - 14)
    const left = Math.min(Math.max(16, box.left), vw - c.width - 16)
    setCardPos({ top, left })
  }, [docked, box])

  // The intro and the ending take the focus (they ask for a decision); the other steps leave it on the page.
  useEffect(() => { if (framed) primaryRef.current?.focus({ preventScroll: true }) }, [framed, stepKey])

  const spot = !framed && box
  const scrim = framed || spot
  const quiet = !framed && !spot // docked over a form or elsewhere: small, no dimming

  return (
    <div className="tour" data-motion="off">
      {scrim && <div className={`tour__scrim${spot ? ' tour__scrim--spot' : ''}`} aria-hidden="true" style={spot ? { top: box.top, left: box.left, width: box.width, height: box.height } : undefined} />}
      <div
        ref={cardRef}
        className={`tour-card${framed ? ' tour-card--center' : docked ? ' tour-card--dock' : ' tour-card--beside'}${quiet ? ' tour-card--quiet' : ''}`}
        style={!framed && !docked && cardPos ? { top: cardPos.top, left: cardPos.left } : undefined}
        role="region"
        aria-label="Recorrido guiado"
      >
        <div key={stepKey} className="tour-card__inner" aria-live="polite">
          <h2 className="tour-card__title">
            {done && !framed && <span className="tour-card__ok" aria-hidden="true"><Icon name="check" size={14} /></span>}
            {title}
          </h2>
          <p className="tour-card__text">{text}</p>
        </div>
        <div className="tour-card__foot">
          {progress && (
            <span className="tour-progress" role="img" aria-label={`Paso ${progress.current + 1} de ${progress.total}`}>
              {Array.from({ length: progress.total }, (_, i) => <i key={i} className={i < progress.doneUpTo ? 'is-done' : i === progress.current ? 'is-now' : ''} />)}
            </span>
          )}
          <span className="tour-card__actions">
            {onSkip && <button type="button" className="link-btn tour-card__skip" onClick={onSkip}>Saltar</button>}
            {secondary && <button type="button" className="btn btn--ghost" onClick={secondary.run}>{secondary.label}</button>}
            {primary && <button ref={primaryRef} type="button" className="btn" onClick={primary.run}>{primary.label}{primary.arrow !== false && <Icon name="arrow" size={16} />}</button>}
          </span>
        </div>
      </div>
    </div>
  )
}
