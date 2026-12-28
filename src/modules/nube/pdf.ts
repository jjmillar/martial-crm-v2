// A minimal PDF writer (no dependency): A4 pages with Helvetica text (WinAnsi, enough for Spanish), lines and JPEG
// images (embedded as they are, DCTDecode). Used to turn signed consents into real PDF files (odd/tasks/nube.md S4).

export const A4 = { w: 595.28, h: 841.89 }
export type PdfImage = { data: Uint8Array; width: number; height: number }
export type PdfOp =
  | { t: 'text'; x: number; y: number; size: number; text: string; bold?: boolean; gray?: number }
  | { t: 'image'; img: PdfImage; x: number; y: number; w: number; h: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; gray?: number }

// Unicode → WinAnsi (cp1252). Latin-1 (accents, ñ, ¿¡, «») maps to itself; anything else becomes "?".
const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x2026: 0x85, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
}
export function encodeWinAnsi(s: string): Uint8Array {
  const out: number[] = []
  for (const ch of s.normalize('NFC')) {
    const c = ch.codePointAt(0)!
    out.push(c === 0x09 ? 0x20 : (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) ? c : CP1252[c] ?? 0x3f)
  }
  return Uint8Array.from(out)
}

// Helvetica glyph widths (1/1000 em) for ASCII 32..126; accented letters use their base letter.
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611,
  722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
const EXTRA: Record<string, number> = { '«': 556, '»': 556, '¿': 611, '¡': 333, 'º': 365, 'ª': 370, '°': 400, '•': 350, '–': 556, '—': 1000, '“': 333, '”': 333, '‘': 222, '’': 222, '€': 556, '…': 1000 }
function glyph(ch: string): number {
  const c = ch.charCodeAt(0)
  if (c >= 32 && c <= 126) return W[c - 32]
  if (EXTRA[ch]) return EXTRA[ch]
  const base = ch.normalize('NFD')[0]
  const b = base.charCodeAt(0)
  return b >= 32 && b <= 126 ? W[b - 32] : 556
}
/** Width in points. Bold is estimated 10% wider (never under-measured, so lines never overflow). */
export function textWidth(s: string, size: number, bold = false): number {
  let w = 0
  for (const ch of s) w += glyph(ch)
  return (w * size * (bold ? 1.1 : 1)) / 1000
}

/** Splits text into lines no wider than `max` points (words longer than a line are cut). */
export function wrapText(text: string, max: number, size: number, bold = false): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (textWidth(next, size, bold) <= max) { line = next; continue }
    if (line) lines.push(line)
    line = ''
    let w = word
    while (textWidth(w, size, bold) > max) {
      let i = w.length - 1
      while (i > 1 && textWidth(w.slice(0, i), size, bold) > max) i--
      lines.push(w.slice(0, i))
      w = w.slice(i)
    }
    line = w
  }
  if (line) lines.push(line)
  return lines
}

const enc = new TextEncoder()
const ascii = (s: string) => enc.encode(s)
const num = (n: number) => (Math.round(n * 100) / 100).toString()

function pdfString(s: string): Uint8Array {
  const bytes = encodeWinAnsi(s)
  const out: number[] = [0x28]
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) out.push(0x5c)
    out.push(b)
  }
  out.push(0x29)
  return Uint8Array.from(out)
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

/** Builds the PDF: one array of drawing operations per page (coordinates in points, origin bottom-left). */
export function buildPdf(pages: PdfOp[][], title = 'Documento'): Uint8Array {
  // Object numbers: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, 5 info, then images, then page + content pairs.
  const images: PdfImage[] = []
  const imageId = new Map<PdfImage, number>()
  for (const ops of pages) for (const op of ops) if (op.t === 'image' && !imageId.has(op.img)) { imageId.set(op.img, images.length); images.push(op.img) }
  const firstImage = 6
  const firstPage = firstImage + images.length
  const objs: Uint8Array[][] = []
  const put = (n: number, ...body: Uint8Array[]) => { objs[n] = body }

  const kids = pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ')
  put(1, ascii('<< /Type /Catalog /Pages 2 0 R >>'))
  put(2, ascii(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`))
  put(3, ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'))
  put(4, ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'))
  put(5, ascii('<< /Title '), pdfString(title), ascii(' /Producer (Código Marcial) >>'))
  images.forEach((img, i) => put(firstImage + i,
    ascii(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.data.length} >>\nstream\n`),
    img.data, ascii('\nendstream')))

  const xobjects = images.map((_, i) => `/Im${i} ${firstImage + i} 0 R`).join(' ')
  pages.forEach((ops, p) => {
    const parts: Uint8Array[] = []
    for (const op of ops) {
      if (op.t === 'text') {
        parts.push(ascii(`BT ${num(op.gray ?? 0)} g /${op.bold ? 'F2' : 'F1'} ${num(op.size)} Tf ${num(op.x)} ${num(op.y)} Td `), pdfString(op.text), ascii(' Tj ET\n'))
      } else if (op.t === 'image') {
        parts.push(ascii(`q ${num(op.w)} 0 0 ${num(op.h)} ${num(op.x)} ${num(op.y)} cm /Im${imageId.get(op.img)} Do Q\n`))
      } else {
        parts.push(ascii(`${num(op.gray ?? 0.75)} G 0.6 w ${num(op.x1)} ${num(op.y1)} m ${num(op.x2)} ${num(op.y2)} l S\n`))
      }
    }
    const content = concat(parts)
    const pageNo = firstPage + p * 2
    put(pageNo, ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjects ? ` /XObject << ${xobjects} >>` : ''} >> /Contents ${pageNo + 1} 0 R >>`))
    put(pageNo + 1, ascii(`<< /Length ${content.length} >>\nstream\n`), content, ascii('\nendstream'))
  })

  // Header + a binary comment line (tells tools the file has binary data).
  const out: Uint8Array[] = [ascii('%PDF-1.4\n'), Uint8Array.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])]
  let offset = out.reduce((n, p) => n + p.length, 0)
  const offsets: number[] = []
  for (let n = 1; n < objs.length; n++) {
    offsets[n] = offset
    const body = concat([ascii(`${n} 0 obj\n`), ...objs[n], ascii('\nendobj\n')])
    out.push(body)
    offset += body.length
  }
  const xref = ['xref', `0 ${objs.length}`, '0000000000 65535 f ', ...offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n `)].join('\n')
  out.push(ascii(`${xref}\ntrailer\n<< /Size ${objs.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${offset}\n%%EOF\n`))
  return concat(out)
}
