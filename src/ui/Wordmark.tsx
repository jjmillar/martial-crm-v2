import { Link } from '../lib/nav'

// The brand's mark: a rounded </> whose slash is a BJJ black belt with its red bar near the tip. Strokes follow the
// text colour (so it works in light and dark); only the belt's bar keeps its red.
export function CodeMark({ size = 26 }: { size?: number }) {
  return (
    <svg className="code-mark" viewBox="4 0 124 100" width={Math.round(size * 1.24)} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="38,24 14,50 38,76" />
        <polyline points="94,24 118,50 94,76" />
        <line x1="76" y1="18" x2="56" y2="82" />
      </g>
      <line data-belt-bar x1="65" y1="53.2" x2="60" y2="69.2" stroke="#C8102E" strokeWidth="11" strokeLinecap="butt" />
    </svg>
  )
}

/** The CRM's mark. `plain`: just the mark, not a link (a signature). */
export function Wordmark({ to = '/', plain }: { to?: string; plain?: boolean }) {
  const mark = (
    <>
      <CodeMark />
      <span>Código Marcial</span>
    </>
  )
  if (plain) return <span className="wordmark">{mark}</span>
  return (
    <Link to={to} className="wordmark" aria-label="Código Marcial, inicio">
      {mark}
    </Link>
  )
}
