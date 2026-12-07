import type { PdfImage } from './pdf'

// Browser only: any image the page can load (the school's logo, the drawn signature PNG) → JPEG bytes for the PDF.
// Transparent areas become white (a PNG signature has a transparent background). Returns null if it can't be loaded
// (the PDF is then made without it).
export function toPdfImage(src: string | null | undefined, maxPx = 600): Promise<PdfImage | null> {
  if (!src) return Promise.resolve(null)
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const k = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight))
        const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const b64 = canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
        const bin = atob(b64)
        resolve({ data: Uint8Array.from(bin, (c) => c.charCodeAt(0)), width: w, height: h })
      } catch {
        resolve(null) // e.g. a logo served without CORS taints the canvas
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}
