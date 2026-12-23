import autoAnimate, { type AutoAnimationPlugin } from '@formkit/auto-animate'

// Motion standard (docs/ui-standards.md). Every element that enters or leaves the UI moves with these values;
// they mirror the CSS tokens in src/ui/motion.css. Never hand-pick durations or easings elsewhere.
export const motion = {
  fast: 150, // hover, press, toggles
  base: 240, // something enters: alerts, list items, sections, dialogs
  slow: 360, // pages and big surfaces
  exit: 180, // something leaves (always quicker than entering)
  easeOut: 'cubic-bezier(0.22, 1, 0.36, 1)', // entering
  easeIn: 'cubic-bezier(0.55, 0, 1, 0.45)', // leaving
  ease: 'cubic-bezier(0.45, 0, 0.55, 1)', // moving / state changes
}

export const reducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Standard entrance: fade in while rising a few pixels. */
export const enterFrames = (rise = 8): Keyframe[] => [
  { opacity: 0, transform: `translateY(${rise}px)` },
  { opacity: 1, transform: 'none' },
]

/** Standard exit: fade out, sinking slightly and shrinking a hair. */
export const exitFrames: Keyframe[] = [
  { opacity: 1, transform: 'none' },
  { opacity: 0, transform: 'translateY(4px) scale(0.98)' },
]

// Lists and containers: children that are added, removed or moved animate with the standard frames.
const plugin: AutoAnimationPlugin = (el, action, oldCoords, newCoords) => {
  if (action === 'add') return new KeyframeEffect(el, enterFrames(), { duration: motion.base, easing: motion.easeOut })
  if (action === 'remove') return new KeyframeEffect(el, exitFrames, { duration: motion.exit, easing: motion.easeIn })
  const dx = (oldCoords?.left ?? 0) - (newCoords?.left ?? 0)
  const dy = (oldCoords?.top ?? 0) - (newCoords?.top ?? 0)
  return new KeyframeEffect(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
    duration: dx || dy ? motion.base : 0,
    easing: motion.ease,
  })
}

/**
 * Containers whose children animate in/out automatically: every list and form, the root of
 * each page, and anything marked data-motion. Opt a subtree out with data-motion="off".
 */
export const MOTION_CONTAINERS = '[data-motion]:not([data-motion="off"]), form, ul, ol, .m-page > *'

const registered = new WeakSet<Element>()
const waiting = new WeakSet<HTMLDetailsElement>()

const scan = (root: Element) => {
  if (root.matches(MOTION_CONTAINERS)) register(root)
  root.querySelectorAll(MOTION_CONTAINERS).forEach(register)
}

// A closed accordion's content can't be seen or animated, but auto-animate would still measure every child (Ajustes
// has ~17 closed sections: ~0.5 s on a phone). Its containers are wired the first time it opens.
function closedAccordion(el: Element): HTMLDetailsElement | null {
  const d = el.closest('details:not([open])') as HTMLDetailsElement | null
  return d && !el.closest('summary') ? d : null
}

function register(el: Element) {
  if (registered.has(el) || !(el instanceof HTMLElement) || el.closest('[data-motion="off"]')) return
  const closed = closedAccordion(el)
  if (closed) {
    if (!waiting.has(closed)) {
      waiting.add(closed)
      const onToggle = () => {
        if (!closed.open) return
        closed.removeEventListener('toggle', onToggle)
        waiting.delete(closed)
        scan(closed)
      }
      closed.addEventListener('toggle', onToggle)
    }
    return
  }
  registered.add(el)
  autoAnimate(el, plugin)
}

/** Call once at startup: wires the standard list motion to every current and future container. */
export function installMotion() {
  if (reducedMotion() || typeof MutationObserver === 'undefined') return
  scan(document.body)
  new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach((n) => { if (n instanceof Element) scan(n) })
  }).observe(document.body, { childList: true, subtree: true })
}

/**
 * Close a <dialog> with the standard exit: it fades out first (data-closing), then really closes.
 * Done in JS so the exit plays in every browser (Safari can't animate a dialog leaving the top layer).
 */
export function closeDialog(d: HTMLDialogElement | null) {
  if (!d?.open || d.dataset.closing !== undefined) return
  if (reducedMotion()) return d.close()
  d.dataset.closing = ''
  // Close once the fade has really ended (a fixed timer can fire a frame early and cut it at ~40% opacity).
  let done = false
  const finish = () => {
    if (done) return
    done = true
    d.removeEventListener('transitionend', onEnd)
    delete d.dataset.closing
    d.close()
  }
  const onEnd = (e: TransitionEvent) => { if (e.target === d && e.propertyName === 'opacity') finish() }
  d.addEventListener('transitionend', onEnd)
  window.setTimeout(finish, motion.exit + 120) // safety net if the event never comes
}
