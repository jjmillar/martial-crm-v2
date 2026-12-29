import { useCallback, useEffect, useState, type RefObject } from 'react'

/**
 * Full screen for one element (the timer, a bracket). Uses the Fullscreen API; where the browser doesn't have it for
 * elements (iPhone Safari) or refuses, it falls back to an overlay that covers the page (the caller adds `is-max`).
 * Esc leaves either way.
 */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const [native, setNative] = useState(false)
  const [overlay, setOverlay] = useState(false)

  useEffect(() => {
    const onChange = () => setNative(Boolean(ref.current) && document.fullscreenElement === ref.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [ref])

  useEffect(() => {
    if (!overlay) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOverlay(false) }
    document.addEventListener('keydown', onKey)
    document.documentElement.classList.add('has-max')
    return () => { document.removeEventListener('keydown', onKey); document.documentElement.classList.remove('has-max') }
  }, [overlay])

  const toggle = useCallback(() => {
    const el = ref.current
    if (overlay) return setOverlay(false)
    if (native) { void document.exitFullscreen?.().catch(() => {}); return }
    if (el && typeof el.requestFullscreen === 'function' && document.fullscreenEnabled) {
      el.requestFullscreen().catch(() => setOverlay(true))
    } else {
      setOverlay(true)
    }
  }, [ref, native, overlay])

  return { on: native || overlay, toggle }
}
