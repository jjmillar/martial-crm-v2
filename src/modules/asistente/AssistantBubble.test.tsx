import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantBubble } from './AssistantBubble'

// jsdom has no PointerEvent: without it the test events carry no coordinates or button.
if (typeof window.PointerEvent === 'undefined') {
  class PE extends MouseEvent { pointerId: number; constructor(t: string, i: PointerEventInit = {}) { super(t, i); this.pointerId = i.pointerId ?? 0 } }
  ;(window as unknown as { PointerEvent: typeof PE }).PointerEvent = PE
}
beforeEach(() => localStorage.clear())

describe('AssistantBubble', () => {
  it('opens the assistant on tap', () => {
    const onOpen = vi.fn()
    render(<AssistantBubble onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('a drag moves it, remembers the spot and does not open', () => {
    const onOpen = vi.fn()
    render(<AssistantBubble onOpen={onOpen} />)
    const b = screen.getByRole('button', { name: 'Abrir asistente' })
    b.setPointerCapture = () => {}; b.hasPointerCapture = () => false; b.releasePointerCapture = () => {}
    fireEvent.pointerDown(b, { button: 0, clientX: 900, clientY: 600, pointerId: 1 })
    fireEvent.pointerMove(b, { clientX: 500, clientY: 300, pointerId: 1 })
    fireEvent.pointerUp(b, { clientX: 500, clientY: 300, pointerId: 1 })
    fireEvent.click(b)
    expect(onOpen).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem('mcrm.asstFab') ?? 'null')).toMatchObject({ fx: expect.any(Number), fy: expect.any(Number) })
  })
})
