// Asistente: the model writes light markdown; it is turned into React blocks (never HTML), and reports into CSV.
export type Part = { text: string; strong: boolean }
export type Block = { kind: 'p'; lines: Part[][] } | { kind: 'ul' | 'ol'; items: Part[][] }
export type Table = { title: string; columns: string[]; rows: (string | number)[][] }

/** '**bold**' → parts (other markdown is shown as typed). */
export function partsOf(s: string): Part[] {
  const out: Part[] = []
  s.split(/(\*\*[^*]+\*\*)/).forEach((t) => {
    if (!t) return
    const strong = /^\*\*[^*]+\*\*$/.test(t)
    out.push({ text: strong ? t.slice(2, -2) : t, strong })
  })
  return out
}

export function blocksOf(text: string): Block[] {
  const blocks: Block[] = []
  for (const chunk of text.replace(/\r/g, '').split(/\n{2,}/)) {
    let para: Part[][] = []
    let list: { kind: 'ul' | 'ol'; items: Part[][] } | null = null
    const flush = () => {
      if (para.length) blocks.push({ kind: 'p', lines: para })
      if (list) blocks.push(list)
      para = []; list = null
    }
    for (const raw of chunk.split('\n')) {
      const line = raw.trim()
      if (!line) continue
      const bullet = /^[-*•]\s+(.*)$/.exec(line), num = /^\d+[.)]\s+(.*)$/.exec(line), head = /^#{1,4}\s+(.*)$/.exec(line)
      const kind = bullet ? 'ul' : num ? 'ol' : null
      if (kind) {
        if (para.length) { blocks.push({ kind: 'p', lines: para }); para = [] }
        if (list && list.kind !== kind) { blocks.push(list); list = null }
        list ??= { kind, items: [] }
        list.items.push(partsOf((bullet ?? num)![1]))
      } else {
        if (list) { blocks.push(list); list = null }
        para.push(head ? [{ text: head[1].replace(/\*\*/g, ''), strong: true }] : partsOf(line))
      }
    }
    flush()
  }
  return blocks
}

/** CSV for Excel in Spanish (semicolons, BOM). Cells starting with = + - @ are prefixed so they never run as formulas. */
export function toCsv(t: Table): string {
  const cell = (v: string | number) => {
    let s = String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
  }
  return '\uFEFF' + [t.columns, ...t.rows].map((r) => r.map(cell).join(';')).join('\r\n')
}
