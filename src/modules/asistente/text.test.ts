import { describe, expect, it } from 'vitest'
import { blocksOf, toCsv } from './text'

describe('blocksOf (the assistant writes light markdown)', () => {
  it('paragraphs, bullet lists and bold, never HTML', () => {
    expect(blocksOf('Hola **Juan**.\n\n- Uno\n- Dos **2**\n\n<b>x</b>')).toEqual([
      { kind: 'p', lines: [[{ text: 'Hola ', strong: false }, { text: 'Juan', strong: true }, { text: '.', strong: false }]] },
      { kind: 'ul', items: [[{ text: 'Uno', strong: false }], [{ text: 'Dos ', strong: false }, { text: '2', strong: true }]] },
      { kind: 'p', lines: [[{ text: '<b>x</b>', strong: false }]] },
    ])
  })
  it('numbered lists and headings become lists and bold lines', () => {
    expect(blocksOf('## Resumen\n1. Primero\n2. Segundo')).toEqual([
      { kind: 'p', lines: [[{ text: 'Resumen', strong: true }]] },
      { kind: 'ol', items: [[{ text: 'Primero', strong: false }], [{ text: 'Segundo', strong: false }]] },
    ])
  })
})

describe('toCsv', () => {
  it('quotes, escapes and starts with a BOM for Excel; blocks formula injection', () => {
    const csv = toCsv({ title: 'T', columns: ['Alumno', 'Monto'], rows: [['Ana "La" Pérez', '$1.000'], ['=HYPERLINK("x")', 3]] })
    expect(csv).toBe('\uFEFF"Alumno";"Monto"\r\n"Ana ""La"" Pérez";"$1.000"\r\n"\'=HYPERLINK(""x"")";"3"')
  })
})
