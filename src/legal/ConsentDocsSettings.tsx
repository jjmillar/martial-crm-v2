import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '../ui/Icon'
import { Modal } from '../ui/Modal'
import { Toggle } from '../ui/Toggle'
import { flash } from '../ui/flashEvent'
import type { School } from '../lib/database.types'
import { ConsentSheet } from './ConsentSheet'
import { AUDIENCE_LABEL, type ConsentAudience, type ConsentDocument } from './consentModel'
import { deleteConsentDocument, docsKey, listConsentDocuments, saveConsentDocument, type DocumentInput } from './api'

const AUDIENCES: ConsentAudience[] = ['prueba', 'alumno', 'menor']
const SHORT: Record<ConsentAudience, string> = { prueba: 'Clase de prueba', alumno: 'Cuenta de alumno', menor: 'Menores de edad' }

// Ajustes → Consentimientos informados: the school's documents. Each one says who must sign it: the trial class,
// every student account, and/or minors (signed by a parent or legal representative). Signed copies keep the text
// as it was accepted, so editing or deleting a document never changes what someone already signed.
export function ConsentDocsSettings({ school }: { school: School }) {
  const q = useQuery({ queryKey: docsKey(school.id), queryFn: () => listConsentDocuments(school.id) })
  const [editing, setEditing] = useState<ConsentDocument | null>(null)
  const [open, setOpen] = useState(false)
  const docs = q.data ?? []
  const edit = (d: ConsentDocument | null) => { setEditing(d); setOpen(true) }

  return (
    <div className="form-section consent-docs">
      <div className="consent-docs__head">
        <p className="hint">Los alumnos los firman al agendar una clase de prueba y al crear su cuenta; si son menores de edad, firma su apoderado. Elige en cada documento quién debe firmarlo.</p>
        <button type="button" className="btn btn--ghost" onClick={() => edit(null)}><Icon name="plus" size={16} /> Nuevo documento</button>
      </div>
      {q.isLoading && <p className="hint">Cargando…</p>}
      {q.isSuccess && docs.length === 0 && <p className="hint">No hay documentos: nadie firma nada al agendar ni al crear su cuenta.</p>}
      <ul className="student-list" data-motion>
        {docs.map((d) => (
          <li key={d.id}>
            <button type="button" className={`card student-row consent-docs__row${d.active === false ? ' is-off' : ''}`} onClick={() => edit(d)}>
              <span className="student-row__main">
                <strong>{d.title}</strong>
                <span className="consent-docs__tags">
                  {d.audiences.map((a) => <span key={a} className="tag">{SHORT[a]}</span>)}
                  {!d.required && <span className="tag tag--wait">Opcional</span>}
                  {d.active === false && <span className="tag">Inactivo</span>}
                </span>
              </span>
              <Icon name="edit" size={18} />
            </button>
          </li>
        ))}
      </ul>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="cdoc-h" wide>
        <DocEditor key={editing?.id ?? 'new'} school={school} doc={editing} nextPosition={docs.reduce((m, d) => Math.max(m, d.position), 0) + 1} onDone={() => setOpen(false)} />
      </Modal>
    </div>
  )
}

function DocEditor({ school, doc, nextPosition, onDone }: { school: School; doc: ConsentDocument | null; nextPosition: number; onDone: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState<DocumentInput>(() => doc
    ? { title: doc.title, body: doc.body.trim(), audiences: doc.audiences, required: doc.required, active: doc.active !== false }
    : { title: '', body: '', audiences: ['alumno'], required: true, active: true })
  const [resign, setResign] = useState(false)
  const [preview, setPreview] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = <K extends keyof DocumentInput>(k: K, v: DocumentInput[K]) => { setF((x) => ({ ...x, [k]: v })); setErr(null) }
  const textChanged = Boolean(doc) && (f.title.trim() !== doc!.title || f.body.trim() !== doc!.body.trim())
  const done = async (msg: string) => { await qc.invalidateQueries({ queryKey: docsKey(school.id) }); flash(msg); onDone() }
  const save = useMutation({
    mutationFn: () => saveConsentDocument(school.id, doc, { ...f, title: f.title.trim(), body: f.body.trim() }, resign && textChanged, nextPosition),
    onSuccess: () => done(doc ? 'Documento guardado' : 'Documento creado'),
    onError: (e: Error) => setErr(e.message),
  })
  const del = useMutation({ mutationFn: () => deleteConsentDocument(doc!.id), onSuccess: () => done('Documento borrado'), onError: (e: Error) => setErr(e.message) })
  const toggleAudience = (a: ConsentAudience, on: boolean) => set('audiences', on ? [...new Set([...f.audiences, a])] : f.audiences.filter((x) => x !== a))

  function submit(e: FormEvent) {
    e.preventDefault()
    if (f.title.trim().length < 3) return setErr('Ponle un título al documento.')
    if (f.body.trim().length < 20) return setErr('Escribe el texto del documento.')
    if (!f.audiences.length) return setErr('Elige quién debe firmarlo.')
    save.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="consent-editor">
      <div className="modal__head">
        <h2 id="cdoc-h">{doc ? 'Editar documento' : 'Nuevo documento'}</h2>
        <button type="button" className="icon-btn" onClick={onDone} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <div className="field">
        <label htmlFor="cdoc-title">Título</label>
        <input id="cdoc-title" className="input" maxLength={120} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Ej: Exoneración de responsabilidad" />
      </div>
      <div className="field">
        <label htmlFor="cdoc-body">Texto</label>
        <textarea id="cdoc-body" className="input consent-editor__body" rows={12} maxLength={20000} value={f.body} onChange={(e) => set('body', e.target.value)} aria-describedby="cdoc-body-hint" />
        <span className="hint" id="cdoc-body-hint">Separa los párrafos con una línea en blanco. Empieza una línea con «- » para hacer una lista. Escribe {'{escuela}'} y se reemplaza por «{school.name}».</span>
      </div>
      <fieldset className="consent-editor__who">
        <legend className="field__label">Quién debe firmarlo</legend>
        {AUDIENCES.map((a) => (
          <Toggle key={a} checked={f.audiences.includes(a)} onChange={(v) => toggleAudience(a, v)} label={AUDIENCE_LABEL[a]}
            hint={a === 'prueba' ? 'Al agendar una clase de prueba desde la landing.' : a === 'alumno' ? 'Al crear cualquier cuenta de alumno, y los alumnos que ya tienen cuenta desde su portal.' : 'Además, cuando el participante es menor de 18 años (clase de prueba o cuenta).'} />
        ))}
      </fieldset>
      <Toggle checked={f.required} onChange={(v) => set('required', v)} label="Obligatorio" hint="Si no es obligatorio, el alumno puede firmar sin aceptarlo (por ejemplo, el uso de imagen)." />
      <Toggle checked={f.active} onChange={(v) => set('active', v)} label="Activo" hint="Los inactivos no se piden a nadie; las firmas anteriores se conservan." />
      {textChanged && (
        <Toggle checked={resign} onChange={setResign} label="Pedir que lo firmen de nuevo" hint="Quienes ya lo firmaron verán un aviso para firmar la versión nueva. Déjalo apagado si solo corriges una errata." />
      )}
      <button type="button" className="link-btn consent-editor__preview" onClick={() => setPreview((v) => !v)}>{preview ? 'Ocultar vista previa' : 'Ver cómo se ve en la hoja'}</button>
      {preview && (
        <div className="consent-doc">
          <ConsentSheet
            school={{ name: school.name, logo_url: school.logo_url, address: school.address, city: school.city }}
            kind={f.audiences.includes('prueba') && !f.audiences.includes('alumno') ? 'prueba' : 'alumno'} minor={f.audiences.includes('menor')}
            documents={[{ id: 'preview', title: f.title || 'Sin título', body: f.body || '…', audiences: f.audiences, required: f.required, version: 1, position: 0 }]}
          />
        </div>
      )}
      {err && <p className="alert" role="alert">{err}</p>}
      {confirmDel ? (
        <div className="consent-editor__confirm" role="group" aria-label="Confirmar borrado">
          <p className="hint">¿Borrar «{doc!.title}»? Ya no se pedirá; las firmas anteriores conservan su texto.</p>
          <div className="form-actions">
            <button type="button" className="btn btn--danger" disabled={del.isPending} onClick={() => del.mutate()}>{del.isPending ? 'Borrando…' : 'Borrar documento'}</button>
            <button type="button" className="btn btn--ghost" onClick={() => setConfirmDel(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="form-actions consent-editor__actions">
          <button type="submit" className="btn" disabled={save.isPending}>{save.isPending ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="btn btn--ghost" onClick={onDone}>Cancelar</button>
          {doc && <button type="button" className="btn btn--ghost consent-editor__del" onClick={() => setConfirmDel(true)}><Icon name="trash" size={16} /> Borrar</button>}
        </div>
      )}
    </form>
  )
}
