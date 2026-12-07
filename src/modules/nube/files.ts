// What the school's cloud accepts (odd/tasks/nube.md S2, S5). OWASP File Upload: an allowlist of extensions, the type
// taken from the extension (never from the browser), the file's first bytes must match it, 5 MB max. The database and
// the bucket repeat the type and size checks; the stored object gets a random name.

export const MAX_BYTES = 5 * 1024 * 1024

type Sig = 'pdf' | 'png' | 'jpg' | 'webp' | 'zip' | 'ole' | 'text'
const TYPES: Record<string, { mime: string; sig: Sig }> = {
  pdf: { mime: 'application/pdf', sig: 'pdf' },
  jpg: { mime: 'image/jpeg', sig: 'jpg' },
  jpeg: { mime: 'image/jpeg', sig: 'jpg' },
  png: { mime: 'image/png', sig: 'png' },
  webp: { mime: 'image/webp', sig: 'webp' },
  txt: { mime: 'text/plain', sig: 'text' },
  csv: { mime: 'text/csv', sig: 'text' },
  doc: { mime: 'application/msword', sig: 'ole' },
  xls: { mime: 'application/vnd.ms-excel', sig: 'ole' },
  ppt: { mime: 'application/vnd.ms-powerpoint', sig: 'ole' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sig: 'zip' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sig: 'zip' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', sig: 'zip' },
  odt: { mime: 'application/vnd.oasis.opendocument.text', sig: 'zip' },
  ods: { mime: 'application/vnd.oasis.opendocument.spreadsheet', sig: 'zip' },
  odp: { mime: 'application/vnd.oasis.opendocument.presentation', sig: 'zip' },
}

/** For the file picker. */
export const ACCEPT = Object.keys(TYPES).map((e) => `.${e}`).join(',')
export const FORMATS_HINT = 'PDF, imágenes (JPG, PNG, WebP), Word, Excel, PowerPoint, OpenDocument, TXT y CSV'

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v)
function matches(sig: Sig, b: Uint8Array): boolean {
  switch (sig) {
    case 'pdf': return starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d])
    case 'png': return starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    case 'jpg': return starts(b, [0xff, 0xd8, 0xff])
    case 'webp': return starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)
    case 'zip': return starts(b, [0x50, 0x4b, 0x03, 0x04])
    case 'ole': return starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    case 'text': return !b.includes(0)
  }
}

function readHead(f: Blob, n: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer))
    r.onerror = () => reject(r.error)
    r.readAsArrayBuffer(f.slice(0, n))
  })
}

export type FileCheck = { ok: true; ext: string; mime: string } | { ok: false; error: string }

export async function checkFile(f: File): Promise<FileCheck> {
  const m = /\.([a-z0-9]{1,5})$/i.exec(f.name.trim())
  const ext = m?.[1].toLowerCase() ?? ''
  const t = TYPES[ext]
  if (!t) return { ok: false, error: `«${f.name}»: ese tipo de archivo no se acepta. Sube ${FORMATS_HINT}.` }
  if (f.size <= 0) return { ok: false, error: `«${f.name}» está vacío.` }
  if (f.size > MAX_BYTES) return { ok: false, error: `«${f.name}» pesa ${formatBytes(f.size)}: el máximo es 5 MB por archivo.` }
  let head: Uint8Array
  try { head = await readHead(f, t.sig === 'text' ? 4096 : 16) } catch { return { ok: false, error: `No se pudo leer «${f.name}».` } }
  if (!matches(t.sig, head)) return { ok: false, error: `«${f.name}» no es realmente un archivo .${ext} (su contenido no coincide).` }
  return { ok: true, ext, mime: t.mime }
}

/** The extension used for the stored object (the database accepts only these). */
export const storageExt = (ext: string) => (ext === 'jpeg' ? 'jpg' : ext)

const nf1 = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })
const nf0 = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 })
export function formatBytes(n: number): string {
  const mb = n / (1024 * 1024)
  if (mb >= 1) return `${(mb >= 100 ? nf0 : nf1).format(mb)} MB`
  return `${n > 0 ? Math.max(1, Math.round(n / 1024)) : 0} KB`
}

export function kindOf(mime: string): string {
  if (mime === 'application/pdf') return 'PDF'
  if (mime.startsWith('image/')) return 'Imagen'
  if (mime.startsWith('text/')) return 'Texto'
  if (/word|opendocument\.text/.test(mime)) return 'Word'
  if (/excel|spreadsheet/.test(mime)) return 'Excel'
  if (/powerpoint|presentation/.test(mime)) return 'PowerPoint'
  return 'Archivo'
}

/** Opened in the browser (PDF, images); the rest is downloaded. */
export const viewable = (mime: string) => mime === 'application/pdf' || mime.startsWith('image/')
