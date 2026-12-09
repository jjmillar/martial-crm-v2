import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { School } from '../../lib/database.types'
import { formatDate, santiagoDate } from '../../lib/dates'
import { RELATION_LABEL } from '../../legal/consentModel'
import { Icon, type IconName } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import { ShowMore } from '../../ui/ShowMore'
import { useShowMore } from '../../ui/useShowMore'
import { flash } from '../../ui/flashEvent'
import {
  deleteFile, deleteFolder, fileLink, loadNube, nubeKey, saveFolder, signedConsent, updateFile, uploadFile,
  type CloudFile, type CloudFolder, type CloudUsage, type ConsentEntry,
} from './api'
import { ACCEPT, FORMATS_HINT, checkFile, formatBytes, kindOf, viewable, type FileCheck } from './files'
import { consentPdf, consentPdfName } from './consentPdf'
import { toPdfImage } from './pdfImages'

// Ajustes → Nube (odd/tasks/nube.md): every document of the school in one place. Files can be renamed, moved into
// folders, opened, downloaded and deleted; their content is never edited. "Consentimientos firmados" is a fixed
// folder built from the signatures themselves: each one is downloaded as a PDF and can't be renamed, moved or deleted.

type Dialog =
  | { kind: 'upload'; files: File[] }
  | { kind: 'file'; file: CloudFile }
  | { kind: 'folder'; folder: CloudFolder | null }
  | { kind: 'consent'; entry: ConsentEntry }

const dayOf = (iso: string) => formatDate(santiagoDate(iso))
const iconOf = (mime: string): IconName => (mime.startsWith('image/') ? 'image' : 'file')

export function Nube({ school }: { school: School }) {
  const q = useQuery({ queryKey: nubeKey(school.id), queryFn: () => loadNube(school.id) })
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [open, setOpen] = useState(false)
  const show = (d: Dialog) => { setDialog(d); setOpen(true) }
  const close = () => setOpen(false)
  const data = q.data
  const folders = data?.folders ?? []
  const loose = data?.files.filter((f) => !f.folder_id) ?? []

  return (
    <div className="nube">
      <div className="nube__head">
        {data ? <Usage usage={data.usage} /> : <p className="hint">{q.isError ? (q.error as Error).message : 'Cargando…'}</p>}
        <div className="nube__actions">
          <label className={`btn file-btn${!data ? ' is-disabled' : ''}`}>
            <Icon name="share" size={16} /> Subir archivos
            <input type="file" multiple accept={ACCEPT} disabled={!data} onChange={(e) => { const files = [...(e.target.files ?? [])]; if (files.length) show({ kind: 'upload', files }); e.target.value = '' }} />
          </label>
          <button type="button" className="btn btn--ghost" disabled={!data} onClick={() => show({ kind: 'folder', folder: null })}>
            <Icon name="folder" size={16} /> Nueva carpeta
          </button>
        </div>
      </div>
      <p className="hint nube__formats">{FORMATS_HINT}. Hasta 5 MB por archivo. Solo los ven los administradores de la escuela.</p>

      {data && (
        <div className="nube__folders" data-motion>
          <FolderBlock id="consentimientos" name="Consentimientos firmados" fixed count={data.consents.length}
            empty="Aquí aparecen solos los consentimientos que firman alumnos y apoderados, listos para descargar en PDF.">
            {(shown) => data.consents.slice(0, shown).map((c) => (
              <li key={c.id}>
                <button type="button" className="nube-row" onClick={() => show({ kind: 'consent', entry: c })}>
                  <span className="nube-row__icon" aria-hidden="true"><Icon name="file" size={17} /></span>
                  <span className="nube-row__main">
                    <strong>{consentPdfName(c)}</strong>
                    <span className="hint">PDF · {c.kind === 'prueba' ? 'Clase de prueba' : 'Cuenta de alumno'} · firmó {c.signer_name} ({RELATION_LABEL[c.signer_relation].split(' (')[0].toLowerCase()})</span>
                  </span>
                  <span className="nube-row__more" aria-hidden="true"><Icon name="more" size={18} /></span>
                </button>
              </li>
            ))}
          </FolderBlock>
          {folders.map((fo) => {
            const files = data.files.filter((f) => f.folder_id === fo.id)
            return (
              <FolderBlock key={fo.id} id={fo.id} name={fo.name} count={files.length} empty="Carpeta vacía. Mueve archivos aquí desde su menú, o súbelos eligiendo esta carpeta."
                onEdit={() => show({ kind: 'folder', folder: fo })}>
                {(shown) => files.slice(0, shown).map((f) => <FileRow key={f.id} f={f} onOpen={() => show({ kind: 'file', file: f })} />)}
              </FolderBlock>
            )
          })}
          {(loose.length > 0 || data.files.length === 0) && (
            <FolderBlock id="sin-carpeta" name="Sin carpeta" loose count={loose.length} empty="Todavía no hay archivos. Sube reglamentos, contratos, certificados o fotos de la escuela.">
              {(shown) => loose.slice(0, shown).map((f) => <FileRow key={f.id} f={f} onOpen={() => show({ kind: 'file', file: f })} />)}
            </FolderBlock>
          )}
        </div>
      )}

      <Modal open={open} onClose={close} labelledBy="nube-h" wide={dialog?.kind === 'upload'}>
        {dialog?.kind === 'upload' && data && <UploadDialog key={dialog.files.map((f) => f.name).join('|')} school={school} files={dialog.files} folders={folders} usage={data.usage} onDone={close} />}
        {dialog?.kind === 'file' && <FileDialog key={dialog.file.id} school={school} file={dialog.file} folders={folders} onDone={close} />}
        {dialog?.kind === 'folder' && <FolderDialog key={dialog.folder?.id ?? 'new'} school={school} folder={dialog.folder} count={data?.files.filter((f) => f.folder_id === dialog.folder?.id).length ?? 0} onDone={close} />}
        {dialog?.kind === 'consent' && <ConsentDialog key={dialog.entry.id} school={school} entry={dialog.entry} onDone={close} />}
      </Modal>
    </div>
  )
}

function Usage({ usage }: { usage: CloudUsage }) {
  const pct = usage.quota > 0 ? Math.min(100, (usage.used / usage.quota) * 100) : 100
  const level = pct >= 95 ? 'full' : pct >= 80 ? 'high' : 'ok'
  return (
    <div className="nube__usage">
      <p className="nube__usage-text">
        <strong>{formatBytes(usage.used)}</strong>
        <span className="hint"> de {formatBytes(usage.quota)} · {usage.files === 1 ? '1 archivo' : `${usage.files} archivos`}</span>
      </p>
      <div className={`nube__track is-${level}`} role="meter" aria-label="Espacio usado" aria-valuemin={0} aria-valuemax={usage.quota} aria-valuenow={usage.used}
        aria-valuetext={`${formatBytes(usage.used)} de ${formatBytes(usage.quota)}`}>
        <span style={{ width: `${Math.max(pct, usage.used > 0 ? 1.5 : 0)}%` }} />
      </div>
      {level !== 'ok' && <p className={`hint nube__warn is-${level}`}>{level === 'full' ? 'La nube está casi llena: borra archivos que ya no uses para subir más.' : `Queda ${formatBytes(Math.max(0, usage.quota - usage.used))} libre.`}</p>}
    </div>
  )
}

function FolderBlock({ id, name, count, fixed, loose, empty, onEdit, children }: {
  id: string; name: string; count: number; fixed?: boolean; loose?: boolean; empty: string; onEdit?: () => void
  children: (shown: number) => ReactNode
}) {
  const { shown, more } = useShowMore(`nube.carpeta.${id}`, 10)
  return (
    <details className={`nube-folder${fixed ? ' is-fixed' : ''}`} open>
      <summary className="nube-folder__summary">
        <span className="nube-folder__icon" aria-hidden="true"><Icon name={fixed ? 'lock' : loose ? 'file' : 'folder'} size={18} /></span>
        <span className="nube-folder__title">
          <strong>{name}</strong>
          <span className="hint">{count === 1 ? '1 archivo' : `${count} archivos`}{fixed ? ' · fija, no se puede borrar' : ''}</span>
        </span>
        {onEdit && (
          <button type="button" className="icon-btn nube-folder__edit" aria-label={`Renombrar o borrar la carpeta ${name}`} onClick={(e) => { e.preventDefault(); onEdit() }}>
            <Icon name="edit" size={17} />
          </button>
        )}
        <span className="nube-folder__chev" aria-hidden="true"><Icon name="down" size={18} /></span>
      </summary>
      {count === 0 ? <p className="hint nube-folder__empty">{empty}</p> : (
        <>
          <ul className="nube-folder__list">{children(shown)}</ul>
          <ShowMore shown={shown} total={count} onMore={more} noun="archivos" />
        </>
      )}
    </details>
  )
}

function FileRow({ f, onOpen }: { f: CloudFile; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="nube-row" onClick={onOpen}>
        <span className="nube-row__icon" aria-hidden="true"><Icon name={iconOf(f.mime)} size={17} /></span>
        <span className="nube-row__main">
          <strong>{f.name}</strong>
          <span className="hint">{kindOf(f.mime)} · {formatBytes(f.size_bytes)} · {dayOf(f.created_at)}</span>
        </span>
        <span className="nube-row__more" aria-hidden="true"><Icon name="more" size={18} /></span>
      </button>
    </li>
  )
}

function DialogHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="modal__head">
      <h2 id="nube-h">{title}</h2>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
    </div>
  )
}

function FolderSelect({ id, value, folders, onChange }: { id: string; value: string; folders: CloudFolder[]; onChange: (v: string) => void }) {
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Sin carpeta</option>
      {folders.map((fo) => <option key={fo.id} value={fo.id}>{fo.name}</option>)}
    </select>
  )
}

/** Opens a link in a new tab (opened right away, so phones don't block it) or downloads it. */
async function openOrDownload(get: () => Promise<string>, download: string | null) {
  const w = download ? null : window.open('', '_blank')
  if (w) w.opener = null
  try {
    const url = await get()
    if (w) { w.location.href = url; return }
    const a = document.createElement('a')
    a.href = url
    if (download) a.download = download
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } catch (e) {
    w?.close()
    throw e
  }
}

type Item = { file: File; check: FileCheck | null; state: 'checking' | 'ready' | 'error' | 'uploading' | 'done'; error?: string }

function UploadDialog({ school, files, folders, usage, onDone }: { school: School; files: File[]; folders: CloudFolder[]; usage: CloudUsage; onDone: () => void }) {
  const qc = useQueryClient()
  const [items, setItems] = useState<Item[]>(() => files.slice(0, 20).map((file) => ({ file, check: null, state: 'checking' })))
  const [folder, setFolder] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void Promise.all(files.slice(0, 20).map((f) => checkFile(f))).then((checks) => {
      if (live) setItems((xs) => xs.map((x, i) => ({ ...x, check: checks[i], state: checks[i].ok ? 'ready' : 'error', error: checks[i].ok ? undefined : (checks[i] as { error: string }).error })))
    })
    return () => { live = false }
  }, [files])
  const ready = items.filter((x) => x.state === 'ready')
  const free = Math.max(0, usage.quota - usage.used)
  const need = ready.reduce((n, x) => n + x.file.size, 0)
  const checking = items.some((x) => x.state === 'checking')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready.length || need > free) return
    setBusy(true)
    let ok = 0
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      if (it.state !== 'ready' || !it.check?.ok) continue
      setItems((xs) => xs.map((x, j) => (j === i ? { ...x, state: 'uploading' } : x)))
      try {
        await uploadFile(school.id, it.file, it.check.ext, it.check.mime, folder || null)
        ok++
        setItems((xs) => xs.map((x, j) => (j === i ? { ...x, state: 'done' } : x)))
      } catch (err) {
        setItems((xs) => xs.map((x, j) => (j === i ? { ...x, state: 'error', error: (err as Error).message } : x)))
      }
    }
    setBusy(false)
    await qc.invalidateQueries({ queryKey: nubeKey(school.id) })
    if (ok && ok === ready.length) {
      flash(ok === 1 ? 'Archivo subido' : `${ok} archivos subidos`)
      onDone()
    }
  }

  const label: Record<Item['state'], string> = { checking: 'Revisando…', ready: 'Listo para subir', error: '', uploading: 'Subiendo…', done: 'Subido' }
  return (
    <form onSubmit={submit} noValidate className="nube-dialog">
      <DialogHead title={items.length === 1 ? 'Subir archivo' : `Subir ${items.length} archivos`} onClose={onDone} />
      {files.length > 20 && <p className="hint">Se suben hasta 20 archivos a la vez; elige el resto después.</p>}
      <ul className="nube-upload">
        {items.map((it, i) => (
          <li key={i} className={`nube-upload__row is-${it.state}`}>
            <span className="nube-row__icon" aria-hidden="true"><Icon name={it.state === 'done' ? 'check' : it.state === 'error' ? 'close' : 'file'} size={16} /></span>
            <span className="nube-row__main">
              <strong>{it.file.name}</strong>
              <span className={it.state === 'error' ? 'nube-upload__error' : 'hint'} role={it.state === 'error' ? 'alert' : undefined}>
                {it.state === 'error' ? it.error : `${formatBytes(it.file.size)} · ${label[it.state]}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="field">
        <label htmlFor="nube-up-folder">Guardar en</label>
        <FolderSelect id="nube-up-folder" value={folder} folders={folders} onChange={setFolder} />
      </div>
      {need > free && <p className="alert" role="alert">No hay espacio: estos archivos pesan {formatBytes(need)} y quedan {formatBytes(free)} libres en la nube.</p>}
      <div className="form-actions">
        <button type="submit" className="btn" disabled={busy || checking || !ready.length || need > free}>
          {busy ? 'Subiendo…' : ready.length > 1 ? `Subir ${ready.length} archivos` : 'Subir'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onDone}>{items.some((x) => x.state === 'done') ? 'Cerrar' : 'Cancelar'}</button>
      </div>
    </form>
  )
}

function FileDialog({ school, file, folders, onDone }: { school: School; file: CloudFile; folders: CloudFolder[]; onDone: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState(file.name)
  const [folder, setFolder] = useState(file.folder_id ?? '')
  const [confirmDel, setConfirmDel] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const done = async (msg: string) => { await qc.invalidateQueries({ queryKey: nubeKey(school.id) }); flash(msg); onDone() }
  const save = useMutation({ mutationFn: () => updateFile(file.id, name.trim(), folder || null), onSuccess: () => done('Cambios guardados'), onError: (e: Error) => setErr(e.message) })
  const del = useMutation({ mutationFn: () => deleteFile(file.id), onSuccess: () => done('Archivo borrado'), onError: (e: Error) => setErr(e.message) })
  const changed = name.trim() !== file.name || (folder || null) !== file.folder_id
  const go = (download: boolean) => openOrDownload(() => fileLink(file, download), download ? file.name : null).catch((e: Error) => setErr(e.message))

  function submit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setErr('Escribe un nombre.')
    if (/[/\\]/.test(n)) return setErr('El nombre no puede tener barras (/ o \\).')
    save.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="nube-dialog">
      <DialogHead title="Archivo" onClose={onDone} />
      <p className="hint nube-dialog__meta">{kindOf(file.mime)} · {formatBytes(file.size_bytes)} · subido el {dayOf(file.created_at)}</p>
      <div className="nube-dialog__open">
        {viewable(file.mime) && <button type="button" className="btn btn--ghost" onClick={() => go(false)}><Icon name="eye" size={16} /> Ver</button>}
        <button type="button" className="btn btn--ghost" onClick={() => go(true)}><Icon name="download" size={16} /> Descargar</button>
      </div>
      <div className="field">
        <label htmlFor="nube-name">Nombre</label>
        <input id="nube-name" className="input" maxLength={120} value={name} onChange={(e) => { setName(e.target.value); setErr(null) }} />
      </div>
      <div className="field">
        <label htmlFor="nube-folder">Carpeta</label>
        <FolderSelect id="nube-folder" value={folder} folders={folders} onChange={(v) => { setFolder(v); setErr(null) }} />
      </div>
      {err && <p className="alert" role="alert">{err}</p>}
      {confirmDel ? (
        <div className="nube-dialog__confirm" role="group" aria-label="Confirmar borrado">
          <p className="hint">¿Borrar «{file.name}»? Se elimina de la nube y no se puede recuperar.</p>
          <div className="form-actions">
            <button type="button" className="btn btn--danger" disabled={del.isPending} onClick={() => del.mutate()}>{del.isPending ? 'Borrando…' : 'Borrar archivo'}</button>
            <button type="button" className="btn btn--ghost" onClick={() => setConfirmDel(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="form-actions">
          <button type="submit" className="btn" disabled={save.isPending || !changed}>{save.isPending ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="btn btn--ghost" onClick={onDone}>Cancelar</button>
          <button type="button" className="btn btn--ghost nube-dialog__del" onClick={() => setConfirmDel(true)}><Icon name="trash" size={16} /> Borrar</button>
        </div>
      )}
    </form>
  )
}

function FolderDialog({ school, folder, count, onDone }: { school: School; folder: CloudFolder | null; count: number; onDone: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState(folder?.name ?? '')
  const [confirmDel, setConfirmDel] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const done = async (msg: string) => { await qc.invalidateQueries({ queryKey: nubeKey(school.id) }); flash(msg); onDone() }
  const save = useMutation({ mutationFn: () => saveFolder(school.id, folder?.id ?? null, name.trim()), onSuccess: () => done(folder ? 'Carpeta renombrada' : 'Carpeta creada'), onError: (e: Error) => setErr(e.message) })
  const del = useMutation({ mutationFn: () => deleteFolder(folder!.id), onSuccess: () => done('Carpeta borrada'), onError: (e: Error) => setErr(e.message) })

  function submit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setErr('Escribe un nombre para la carpeta.')
    if (/[/\\]/.test(n)) return setErr('El nombre no puede tener barras (/ o \\).')
    save.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="nube-dialog">
      <DialogHead title={folder ? 'Carpeta' : 'Nueva carpeta'} onClose={onDone} />
      <div className="field">
        <label htmlFor="nube-folder-name">Nombre</label>
        <input id="nube-folder-name" className="input" maxLength={60} value={name} placeholder="Ej: Contratos, Seguros, Torneos" onChange={(e) => { setName(e.target.value); setErr(null) }} />
      </div>
      {err && <p className="alert" role="alert">{err}</p>}
      {confirmDel ? (
        <div className="nube-dialog__confirm" role="group" aria-label="Confirmar borrado">
          <p className="hint">¿Borrar la carpeta «{folder!.name}»? {count ? `Sus ${count === 1 ? 'archivo queda' : `${count} archivos quedan`} en «Sin carpeta»; no se borra ninguno.` : 'Está vacía.'}</p>
          <div className="form-actions">
            <button type="button" className="btn btn--danger" disabled={del.isPending} onClick={() => del.mutate()}>{del.isPending ? 'Borrando…' : 'Borrar carpeta'}</button>
            <button type="button" className="btn btn--ghost" onClick={() => setConfirmDel(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="form-actions">
          <button type="submit" className="btn" disabled={save.isPending}>{save.isPending ? 'Guardando…' : folder ? 'Guardar' : 'Crear carpeta'}</button>
          <button type="button" className="btn btn--ghost" onClick={onDone}>Cancelar</button>
          {folder && <button type="button" className="btn btn--ghost nube-dialog__del" onClick={() => setConfirmDel(true)}><Icon name="trash" size={16} /> Borrar</button>}
        </div>
      )}
    </form>
  )
}

function ConsentDialog({ school, entry, onDone }: { school: School; entry: ConsentEntry; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const fileName = consentPdfName(entry)

  async function makePdf(): Promise<string> {
    const c = await signedConsent(entry.id)
    const [logo, signature] = await Promise.all([toPdfImage(school.logo_url), toPdfImage(c.signature)])
    const bytes = consentPdf(c, { name: school.name, logo_url: school.logo_url, address: school.address, city: school.city }, { logo, signature })
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return url
  }
  const go = async (download: boolean) => {
    setBusy(true)
    setErr(null)
    try { await openOrDownload(makePdf, download ? fileName : null) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="nube-dialog">
      <DialogHead title="Consentimiento firmado" onClose={onDone} />
      <p className="nube-dialog__file"><Icon name="file" size={17} /> <strong>{fileName}</strong></p>
      <p className="hint nube-dialog__meta">
        {entry.kind === 'prueba' ? 'Clase de prueba' : 'Cuenta de alumno'} · firmado el {dayOf(entry.signed_at)} por {entry.signer_name} ({RELATION_LABEL[entry.signer_relation].split(' (')[0].toLowerCase()}).
      </p>
      <p className="hint">Está en la carpeta fija: no se puede renombrar, mover ni borrar, porque es el respaldo de lo que se firmó. El PDF lleva el logo, los textos aceptados, la firma y la evidencia.</p>
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="form-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => go(true)}><Icon name="download" size={16} /> {busy ? 'Preparando…' : 'Descargar PDF'}</button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => go(false)}><Icon name="eye" size={16} /> Ver</button>
        <button type="button" className="btn btn--ghost" onClick={onDone}>Cerrar</button>
      </div>
    </div>
  )
}
