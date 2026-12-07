import { describe, expect, it } from 'vitest'
import { MAX_BYTES, checkFile, formatBytes, kindOf, storageExt } from './files'

const file = (name: string, bytes: number[] | Uint8Array, size?: number) => {
  const f = new File([new Uint8Array(bytes)], name)
  if (size !== undefined) Object.defineProperty(f, 'size', { value: size })
  return f
}
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const ZIP = [0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const WEBP = [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]

describe('checkFile (allowlist, signature, size)', () => {
  it('accepts the basic formats when the content matches the extension', async () => {
    expect(await checkFile(file('Reglamento.PDF', PDF))).toEqual({ ok: true, ext: 'pdf', mime: 'application/pdf' })
    expect(await checkFile(file('foto.png', PNG))).toMatchObject({ ok: true, mime: 'image/png' })
    expect(await checkFile(file('foto.jpg', [0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ ok: true, mime: 'image/jpeg' })
    expect(await checkFile(file('foto.webp', WEBP))).toMatchObject({ ok: true, mime: 'image/webp' })
    expect(await checkFile(file('Contrato.docx', ZIP))).toMatchObject({ ok: true, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    expect(await checkFile(file('Notas.xlsx', ZIP))).toMatchObject({ ok: true, ext: 'xlsx' })
    expect(await checkFile(file('Antiguo.doc', OLE))).toMatchObject({ ok: true, mime: 'application/msword' })
    expect(await checkFile(file('lista.csv', [...new TextEncoder().encode('nombre;rut\nAna;1-9')]))).toMatchObject({ ok: true, mime: 'text/csv' })
    expect(await checkFile(file('nota.txt', [...new TextEncoder().encode('Hola ñandú')]))).toMatchObject({ ok: true, mime: 'text/plain' })
  })
  it('refuses types outside the allowlist', async () => {
    for (const n of ['pagina.html', 'logo.svg', 'virus.exe', 'script.js', 'sin-extension', 'x.pdf.exe']) {
      const r = await checkFile(file(n, PDF))
      expect(r.ok, n).toBe(false)
    }
  })
  it('refuses a file whose content does not match its extension', async () => {
    expect((await checkFile(file('foto.pdf', PNG))).ok).toBe(false)
    expect((await checkFile(file('doc.docx', PDF))).ok).toBe(false)
    expect((await checkFile(file('foto.png', [0x3c, 0x73, 0x76, 0x67]))).ok).toBe(false)
    expect((await checkFile(file('binario.txt', [0x41, 0x00, 0x42]))).ok).toBe(false)
  })
  it('refuses empty files and files over 5 MB', async () => {
    expect((await checkFile(file('vacio.pdf', []))).ok).toBe(false)
    const big = await checkFile(file('grande.pdf', PDF, MAX_BYTES + 1))
    expect(big.ok).toBe(false)
    expect(!big.ok && big.error).toMatch(/5 MB/)
    expect((await checkFile(file('justo.pdf', PDF, MAX_BYTES))).ok).toBe(true)
  })
})

describe('helpers', () => {
  it('formats sizes in Spanish', () => {
    expect(formatBytes(0)).toBe('0 KB')
    expect(formatBytes(15)).toBe('1 KB')
    expect(formatBytes(340 * 1024)).toBe('340 KB')
    expect(formatBytes(1.25 * 1024 * 1024)).toBe('1,3 MB')
    expect(formatBytes(200 * 1024 * 1024)).toBe('200 MB')
  })
  it('names the kind of file', () => {
    expect(kindOf('application/pdf')).toBe('PDF')
    expect(kindOf('image/png')).toBe('Imagen')
    expect(kindOf('application/vnd.ms-excel')).toBe('Excel')
    expect(kindOf('text/csv')).toBe('Texto')
  })
  it('the storage extension is the normalized one', () => {
    expect(storageExt('jpeg')).toBe('jpg')
    expect(storageExt('pdf')).toBe('pdf')
  })
})
