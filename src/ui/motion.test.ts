import { describe, expect, it, vi } from 'vitest'

const wired: Element[] = []
vi.mock('@formkit/auto-animate', () => ({ default: (el: Element) => { wired.push(el) } }))

describe('installMotion', () => {
  it('wires lists inside a closed accordion only when it opens (measuring hidden ones cost ~0.5 s in Ajustes)', async () => {
    document.body.innerHTML = `
      <ul id="visible"></ul>
      <details id="acc"><summary>Sección</summary><form id="hidden"><ul id="hidden-list"></ul></form></details>`
    const { installMotion } = await import('./motion')
    installMotion()
    const ids = () => wired.map((e) => e.id)
    expect(ids()).toEqual(['visible'])

    // something rendered later inside the still-closed accordion waits too
    const late = document.createElement('ol'); late.id = 'late'
    document.getElementById('hidden')!.append(late)
    await new Promise((r) => setTimeout(r, 0))
    expect(ids()).toEqual(['visible'])

    const acc = document.getElementById('acc') as HTMLDetailsElement
    acc.open = true
    acc.dispatchEvent(new Event('toggle'))
    expect(ids().sort()).toEqual(['hidden', 'hidden-list', 'late', 'visible'])
  })
})
