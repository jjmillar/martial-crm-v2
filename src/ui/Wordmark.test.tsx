import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Wordmark } from './Wordmark'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}))

describe('Wordmark', () => {
  it('names the product Código Marcial and draws the </> with the black belt bar', () => {
    const { container } = render(<Wordmark />)
    expect(screen.getByRole('link', { name: 'Código Marcial, inicio' })).toBeTruthy()
    expect(screen.getByText('Código Marcial')).toBeTruthy()
    expect(container.querySelector('[data-belt-bar]')?.getAttribute('stroke')).toBe('#C8102E')
  })
})

// The old name must not come back in anything a user can see. Applied migrations and history stay as they were.
describe('brand guard', () => {
  const roots = ['app', 'src', 'public', 'supabase/functions', 'supabase/templates', 'supabase/config.toml']
  const files = (p: string): string[] =>
    statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => files(join(p, f))) : [p]
  it('no user-facing file still says "Martial CRM"', () => {
    const hits = roots.flatMap(files).filter((f) => !f.endsWith('Wordmark.test.tsx'))
      .filter((f) => /Martial CRM/.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
})
