import { describe, expect, it } from 'vitest'
import { buildPdf, encodeWinAnsi, textWidth, wrapText } from './pdf'

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('')

describe('minimal PDF writer', () => {
  const jpeg = { data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 10, height: 5 }
  const bytes = buildPdf([
    [{ t: 'text', x: 50, y: 800, size: 12, text: 'Hola (Ñuñoa) \\ café' }, { t: 'image', img: jpeg, x: 50, y: 700, w: 100, h: 50 }],
    [{ t: 'text', x: 50, y: 800, size: 12, bold: true, text: 'Página 2' }, { t: 'line', x1: 50, y1: 790, x2: 300, y2: 790 }],
  ])
  const s = latin1(bytes)

  it('has a header, two pages, a trailer and the end marker', () => {
    expect(s.startsWith('%PDF-1.4')).toBe(true)
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(s).toContain('/Count 2')
    expect(s.match(/\/Type \/Page\b/g)?.length).toBe(2)
  })
  it('every xref offset points at its object', () => {
    const start = Number(s.match(/startxref\s+(\d+)/)![1])
    expect(s.slice(start, start + 4)).toBe('xref')
    const rows = s.slice(start).split(/\r?\n/).slice(2).filter((l) => /^\d{10} \d{5} n/.test(l))
    expect(rows.length).toBeGreaterThan(5)
    rows.forEach((r, i) => expect(s.slice(Number(r.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true))
  })
  it('escapes strings and encodes Spanish letters as WinAnsi', () => {
    expect(s).toContain('(Hola \\(\xd1u\xf1oa\\) \\\\ caf\xe9)')
    expect(latin1(encodeWinAnsi('“año” — €'))).toBe('\x93a\xf1o\x94 \x97 \x80')
    expect(latin1(encodeWinAnsi('漢'))).toBe('?')
  })
  it('embeds JPEG images untouched with their size', () => {
    expect(s).toContain('/Filter /DCTDecode')
    expect(s).toContain('/Width 10 /Height 5')
    expect(s).toContain('\xff\xd8\xff\xd9')
  })
})

describe('text layout', () => {
  it('measures with Helvetica widths', () => {
    expect(textWidth('ii', 10)).toBeCloseTo(4.44, 2)
    expect(textWidth('MM', 10)).toBeCloseTo(16.66, 2)
    expect(textWidth('aa', 10, true)).toBeGreaterThan(textWidth('aa', 10))
  })
  it('wraps words to the width and never loses text', () => {
    const t = 'El participante declara conocer los riesgos propios de la práctica de artes marciales y acepta las reglas.'
    const lines = wrapText(t, 120, 10)
    expect(lines.length).toBeGreaterThan(2)
    lines.forEach((l) => expect(textWidth(l, 10)).toBeLessThanOrEqual(120))
    expect(lines.join(' ')).toBe(t)
  })
  it('cuts a single word longer than the line', () => {
    const lines = wrapText('x'.repeat(80), 100, 10)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe('x'.repeat(80))
  })
})
