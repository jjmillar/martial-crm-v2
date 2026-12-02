import type { ReactNode } from 'react'
import { fillSchool, type ConsentSchool } from './consentModel'

// How a consent document's text is shown: paragraphs split by blank lines, lines starting with "- " as a list.
export function DocumentBody({ body, school }: { body: string; school: string }) {
  const blocks = fillSchool(body, school).trim().split(/\n\s*\n/)
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split('\n').map((l) => l.trim()).filter(Boolean)
        const items = lines.filter((l) => l.startsWith('- '))
        if (!items.length) return <p key={i}>{lines.join(' ')}</p>
        const intro = lines.filter((l) => !l.startsWith('- '))
        return (
          <div key={i}>
            {intro.length > 0 && <p>{intro.join(' ')}</p>}
            <ul>{items.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul>
          </div>
        )
      })}
    </>
  )
}

export function ConsentHeader({ school, children }: { school: ConsentSchool; children?: ReactNode }) {
  return (
    <header className="consent-sheet__head">
      {school.logo_url
        ? <img className="consent-sheet__logo" src={school.logo_url} alt={`Logo de ${school.name}`} />
        : <span className="consent-sheet__mono" aria-hidden="true">{school.name.slice(0, 2).toUpperCase()}</span>}
      <div>
        <strong className="consent-sheet__school">{school.name}</strong>
        {(school.address || school.city) && <span className="consent-sheet__addr">{[school.address, school.city].filter(Boolean).join(', ')}</span>}
      </div>
      {children}
    </header>
  )
}
