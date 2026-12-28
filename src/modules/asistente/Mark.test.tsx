import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { AssistantMark } from './Mark'

describe('AssistantMark', () => {
  it('is a robot head wearing a black headband (head, eyes, band and its tails), decorative only', () => {
    const { container } = render(<AssistantMark />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.querySelector('.asst-mark__head')).toBeTruthy()
    expect(svg.querySelectorAll('.asst-mark__eye')).toHaveLength(3) // two LED eyes + the mouth
    expect(svg.querySelector('.asst-mark__antenna')).toBeTruthy()
    expect(svg.querySelector('.asst-mark__band')).toBeTruthy()
    expect(svg.querySelector('.asst-mark__tails')).toBeTruthy()
  })
})
