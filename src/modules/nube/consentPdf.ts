import { formatDate, santiagoDate } from '../../lib/dates'
import { formatRut } from '../../lib/rut'
import { RELATION_LABEL, fillSchool, type ConsentSchool, type SignedConsent } from '../../legal/consentModel'
import { A4, buildPdf, textWidth, wrapText, type PdfImage, type PdfOp } from './pdf'

// A signed consent as a real PDF (Nube → "Consentimientos firmados", odd/tasks/nube.md S4): the same content as the
// printed sheet (ConsentSheet): the school's logo and name, the participant, every document as it was accepted with
// its state, who signed, the drawn signature and the evidence (date, connection, Ley 19.799).

const M = 50
const WIDTH = A4.w - 2 * M
const BOTTOM = 64

const when = (iso: string) => {
  const d = new Date(iso)
  return `${formatDate(santiagoDate(iso))} a las ${d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}`
}

class Layout {
  pages: PdfOp[][] = [[]]
  y = A4.h - M
  get ops() { return this.pages[this.pages.length - 1] }
  need(h: number) { if (this.y - h < BOTTOM) { this.pages.push([]); this.y = A4.h - M } }
  gap(h: number) { this.y -= h }
  text(s: string, o: { size?: number; bold?: boolean; gray?: number; indent?: number; first?: string; lh?: number } = {}) {
    const size = o.size ?? 9.5
    const lh = o.lh ?? size * 1.42
    const indent = o.indent ?? 0
    const lines = wrapText(s, WIDTH - indent, size, o.bold)
    lines.forEach((l, i) => {
      this.need(lh)
      this.y -= lh
      this.ops.push({ t: 'text', x: M + indent, y: this.y, size, bold: o.bold, gray: o.gray, text: i === 0 && o.first ? o.first + l : l })
    })
  }
  /** "Label: value" on one line when it fits; otherwise the label, then the value below. */
  field(label: string, value: string) {
    const size = 9.5
    const lw = textWidth(`${label}: `, size, true)
    if (lw + textWidth(value, size) <= WIDTH) {
      this.need(14)
      this.y -= 14
      this.ops.push({ t: 'text', x: M, y: this.y, size, bold: true, gray: 0.35, text: `${label}:` })
      this.ops.push({ t: 'text', x: M + lw, y: this.y, size, text: value })
    } else {
      this.text(`${label}:`, { bold: true, gray: 0.35 })
      this.text(value)
    }
  }
  rule() { this.need(10); this.y -= 6; this.ops.push({ t: 'line', x1: M, y1: this.y, x2: A4.w - M, y2: this.y }); this.y -= 4 }
}

/** Paragraphs split by blank lines; lines starting with "- " are list items (same rule as the on-screen sheet). */
function body(l: Layout, text: string, school: string) {
  for (const block of fillSchool(text, school).trim().split(/\n\s*\n/)) {
    const lines = block.split('\n').map((x) => x.trim()).filter(Boolean)
    const intro = lines.filter((x) => !x.startsWith('- '))
    if (intro.length) l.text(intro.join(' '))
    for (const item of lines.filter((x) => x.startsWith('- '))) l.text(item.slice(2), { indent: 12, first: '• ' })
    l.gap(5)
  }
}

const fit = (img: PdfImage, maxW: number, maxH: number) => {
  const k = Math.min(maxW / img.width, maxH / img.height, 1)
  return { w: img.width * k, h: img.height * k }
}

export function consentPdf(c: SignedConsent, school: ConsentSchool, imgs: { logo?: PdfImage | null; signature?: PdfImage | null }): Uint8Array {
  const l = new Layout()
  // Header: logo (or nothing) + school name and address.
  let x = M
  if (imgs.logo) {
    const { w, h } = fit(imgs.logo, 120, 46)
    l.ops.push({ t: 'image', img: imgs.logo, x: M, y: l.y - h, w, h })
    x = M + w + 12
  }
  l.ops.push({ t: 'text', x, y: l.y - 18, size: 14, bold: true, text: school.name })
  const addr = [school.address, school.city].filter(Boolean).join(', ')
  if (addr) l.ops.push({ t: 'text', x, y: l.y - 32, size: 9, gray: 0.4, text: addr })
  l.gap(imgs.logo ? 52 : 40)
  l.rule()

  l.gap(6)
  l.text('Consentimientos informados', { size: 16, bold: true, lh: 22 })
  l.text(`${c.kind === 'prueba' ? 'Clase de prueba' : 'Cuenta de alumno'}${c.minor ? ' · participante menor de edad' : ''}`, { size: 9.5, gray: 0.4 })
  l.gap(6)
  l.field('Participante', c.participant_name)
  if (c.participant_rut) l.field('RUT', formatRut(c.participant_rut))
  l.field('Fecha de nacimiento', formatDate(c.participant_birth))
  l.gap(6)

  for (const d of c.items) {
    l.rule()
    l.gap(2)
    l.text(`${d.title}${d.required ? '' : ' (opcional)'}`, { size: 11.5, bold: true, lh: 16 })
    l.text(d.accepted ? 'Aceptado' : 'No aceptado', { size: 9, bold: true, gray: d.accepted ? 0.1 : 0.45 })
    l.gap(3)
    body(l, d.body, school.name)
  }

  l.need(imgs.signature ? 190 : 100) // keep the signature block together
  l.rule()
  l.gap(2)
  l.text('Firma', { size: 11.5, bold: true, lh: 16 })
  l.field('Firmado por', c.signer_name)
  l.field('RUT', formatRut(c.signer_rut))
  l.field('En calidad de', RELATION_LABEL[c.signer_relation])
  l.field('Contacto de emergencia', `${c.emergency_name} · ${c.emergency_phone}`)
  l.field('Salud informada', c.health_notes || 'Nada que informar')
  if (imgs.signature) {
    const { w, h } = fit(imgs.signature, 200, 80)
    l.need(h + 14)
    l.gap(8)
    l.ops.push({ t: 'image', img: imgs.signature, x: M, y: l.y - h, w, h })
    l.gap(h + 2)
    l.ops.push({ t: 'line', x1: M, y1: l.y, x2: M + 220, y2: l.y })
  }
  l.gap(6)
  l.text(`Firmado electrónicamente el ${when(c.signed_at)}${c.ip ? ` desde la conexión ${c.ip}` : ''} (firma electrónica simple, Ley 19.799).`, { size: 8.5, gray: 0.4 })

  // Footer on every page.
  const n = l.pages.length
  l.pages.forEach((ops, i) => {
    ops.push({ t: 'line', x1: M, y1: 44, x2: A4.w - M, y2: 44, gray: 0.85 })
    ops.push({ t: 'text', x: M, y: 32, size: 8, gray: 0.45, text: `${school.name} · Consentimiento de ${c.participant_name}` })
    const page = `Página ${i + 1} de ${n}`
    ops.push({ t: 'text', x: A4.w - M - textWidth(page, 8), y: 32, size: 8, gray: 0.45, text: page })
  })
  return buildPdf(l.pages, 'Consentimiento informado')
}

/** "Consentimiento alumno - Ana Pérez - 2026-12-01.pdf" (no characters that file systems refuse). */
export function consentPdfName(c: Pick<SignedConsent, 'kind' | 'participant_name' | 'signed_at'>): string {
  const who = c.participant_name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
  return `Consentimiento ${c.kind === 'prueba' ? 'clase de prueba' : 'alumno'} - ${who} - ${santiagoDate(c.signed_at)}.pdf`
}
