import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '../../ui/Icon'
import { Toggle } from '../../ui/Toggle'
import {
  MAX_ACTIVE, QUESTION_MAX, XP_PER_ANSWERS, addQuestion, deleteQuestion, listQuestions, questionError, questionsKey, updateQuestion,
  type SchoolQuestion,
} from '../preguntas/api'

// Ajustes → "Preguntas de la clase" (odd/tasks/preguntas-clase.md S1), for the owner and admins: up to 3 active questions
// that students answer when they mark a class; approved answers give +10 XP.

const IDEAS = ['¿Qué técnica aprendiste hoy?', '¿Qué te costó más?', '¿Qué vas a practicar para la próxima?']

export function PreguntasClase({ schoolId }: { schoolId: string }) {
  const qc = useQueryClient()
  const key = questionsKey(schoolId)
  const list = useQuery({ queryKey: key, queryFn: () => listQuestions(schoolId) })
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const rows = list.data ?? []
  const active = rows.filter((r) => r.active).length
  const full = active >= MAX_ACTIVE
  const done = () => qc.invalidateQueries({ queryKey: key })
  const fail = (e: Error) => setError(e.message)

  const add = useMutation({
    mutationFn: () => addQuestion(schoolId, text, rows.reduce((m, r) => Math.max(m, r.position + 1), 0)),
    onMutate: () => setError(null),
    onSuccess: () => { setText(''); return done() },
    onError: fail,
  })
  const update = useMutation({
    mutationFn: (v: { id: string; patch: Partial<Pick<SchoolQuestion, 'prompt' | 'active'>> }) => updateQuestion(v.id, v.patch),
    onMutate: () => setError(null),
    onSuccess: () => { setEditing(null); return done() },
    onError: fail,
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteQuestion(id),
    onMutate: () => setError(null),
    onSuccess: () => { setConfirmId(null); return done() },
    onError: fail,
  })
  const busy = add.isPending || update.isPending || remove.isPending

  function submit(e: FormEvent) {
    e.preventDefault()
    const problem = questionError(text)
    if (problem) return setError(problem)
    add.mutate()
  }
  function save(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    const problem = questionError(editing.text)
    if (problem) return setError(problem)
    update.mutate({ id: editing.id, patch: { prompt: editing.text.trim() } })
  }

  let n = 0
  return (
    <div className="qset">
      <p className="hint">
        Cuando un alumno marca su asistencia, puede responder estas preguntas sobre la clase. Si un profesor lee y aprueba
        las respuestas en Tareas → Aprobaciones, el alumno suma <b>+{XP_PER_ANSWERS} XP</b> por esa clase. Hasta {MAX_ACTIVE} preguntas activas.
      </p>
      {list.isLoading && <p className="hint">Cargando…</p>}
      {list.isSuccess && rows.length === 0 && (
        <p className="hint">Todavía no hay preguntas: mientras no haya ninguna activa, los alumnos solo marcan su asistencia.</p>
      )}
      {rows.length > 0 && (
        <ul className="qset__list">
          {rows.map((r) => {
            const num = r.active ? ++n : null
            return (
              <li key={r.id} className={`qset__item${r.active ? '' : ' is-off'}`}>
                <span className="qset__n" aria-hidden="true">{num ?? '–'}</span>
                {editing?.id === r.id ? (
                  <form className="qset__edit" onSubmit={save} noValidate>
                    <input
                      className="input" aria-label="Editar pregunta" autoFocus maxLength={QUESTION_MAX} value={editing.text}
                      onChange={(e) => setEditing({ id: r.id, text: e.target.value })}
                    />
                    <span className="form-actions">
                      <button type="submit" className="btn" disabled={busy}>Guardar</button>
                      <button type="button" className="btn btn--ghost" onClick={() => setEditing(null)}>Cancelar</button>
                    </span>
                  </form>
                ) : (
                  <>
                    <span className="qset__text">
                      <strong>{r.prompt}</strong>
                      {!r.active && <span className="hint">Apagada: los alumnos no la ven.</span>}
                    </span>
                    <span className="qset__tools">
                      <Toggle inline checked={r.active} disabled={busy} label={<>Activa<span className="sr-only">: {r.prompt}</span></>}
                        onChange={(v) => update.mutate({ id: r.id, patch: { active: v } })} />
                      <button type="button" className="icon-btn" aria-label={`Editar: ${r.prompt}`} onClick={() => { setConfirmId(null); setEditing({ id: r.id, text: r.prompt }) }}>
                        <Icon name="edit" size={18} />
                      </button>
                      <button type="button" className="icon-btn" aria-label={`Eliminar: ${r.prompt}`} onClick={() => { setEditing(null); setConfirmId(r.id) }}>
                        <Icon name="trash" size={18} />
                      </button>
                    </span>
                  </>
                )}
                {confirmId === r.id && (
                  <div className="qset__edit" role="group" aria-label="Confirmar eliminación">
                    <p className="hint">¿Eliminar esta pregunta? Las respuestas que ya enviaron se conservan.</p>
                    <span className="form-actions">
                      <button type="button" className="btn btn--danger" disabled={busy} onClick={() => remove.mutate(r.id)}>Eliminar</button>
                      <button type="button" className="btn btn--ghost" onClick={() => setConfirmId(null)}>Cancelar</button>
                    </span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {list.isSuccess && (full ? (
        <p className="hint">Ya tienes {MAX_ACTIVE} preguntas activas. Para agregar otra, apaga o elimina una.</p>
      ) : (
        <>
          <form className="qset__form" onSubmit={submit} noValidate>
            <input
              className="input" aria-label="Nueva pregunta" placeholder="Ej: ¿Qué técnica aprendiste hoy?" maxLength={QUESTION_MAX}
              value={text} onChange={(e) => setText(e.target.value)}
            />
            <button type="submit" className="btn" disabled={busy}><Icon name="plus" size={16} /> Agregar</button>
          </form>
          {rows.length === 0 && (
            <p className="hint qset__ideas">
              Ideas:{' '}
              {IDEAS.map((idea, i) => (
                <span key={idea}>{i > 0 && ' · '}<button type="button" className="link-btn" onClick={() => setText(idea)}>{idea}</button></span>
              ))}
            </p>
          )}
        </>
      ))}
    </div>
  )
}
