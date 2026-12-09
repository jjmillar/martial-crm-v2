import { useId, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSchool } from '../../lib/school'
import { longDate } from '../../lib/dates'
import { flash } from '../../ui/flashEvent'
import { Icon } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import {
  ANSWER_MAX, XP_PER_ANSWERS, answerCheckIn, answerTag, answerableKey, answersError, myAnswerable, type Answerable, type AnswerStatus,
} from './api'

// The student's side of the check-in questions (odd/tasks/preguntas-clase.md S2): right after marking a class (pop-up in
// the portal, inline on the QR page) or later from the class row, up to 7 days after it.

/** Classes the signed-in student (or guardian) can still answer. Only asked in the student portal. */
export function useAnswerable(enabled = true) {
  const { role } = useSchool()
  return useQuery({ queryKey: answerableKey, queryFn: myAnswerable, enabled: enabled && role === 'alumno', staleTime: 30_000 })
}

const SENT = `Respuestas enviadas. Cuando tu profesor las apruebe, sumas +${XP_PER_ANSWERS} XP.`

type FormProps = {
  item: Answerable
  /** A guardian answering for a child: the text speaks about the child. */
  child?: boolean
  onDone: () => void
  onSkip?: () => void
  /** Heading id, for the pop-up's aria-labelledby. */
  headingId?: string
  /** Inline (QR page): a smaller heading, no class line (the card above already names it). */
  inline?: boolean
}

export function AnswerForm({ item, child = false, onDone, onSkip, headingId, inline = false }: FormProps) {
  const qc = useQueryClient()
  const base = useId()
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const send = useMutation({
    mutationFn: () => answerCheckIn(item, values),
    onMutate: () => setError(null),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: answerableKey }),
        qc.invalidateQueries({ queryKey: ['my-attendance'] }),
      ])
      flash(SENT)
      onDone()
    },
    onError: (e: Error) => setError(e.message),
  })
  const first = item.student.split(' ')[0]

  function submit(e: FormEvent) {
    e.preventDefault()
    const problem = answersError(item.questions, values)
    if (problem) return setError(problem)
    send.mutate()
  }

  return (
    <form className={`answer-form${inline ? ' answer-form--inline' : ''}`} onSubmit={submit} noValidate>
      <div className="answer-form__intro">
        {inline
          ? <h2 className="answer-form__title" id={headingId}>{item.questions.length === 1 ? 'Una pregunta sobre la clase' : `${item.questions.length} preguntas sobre la clase`}</h2>
          : <p className="hint">{item.class} · {longDate(item.date)}{child ? ` · ${item.student}` : ''}</p>}
        <p className="answer-form__xp">
          <span>{child ? `Responde con lo que te cuente ${first}.` : 'Responde con tus palabras.'} Si tu profesor aprueba las respuestas, {child ? `${first} suma` : 'sumas'} <b>+{XP_PER_ANSWERS} XP</b>.</span>
        </p>
      </div>
      {item.questions.map((q, i) => {
        const id = `${base}-${i}`
        const v = values[q.id] ?? ''
        return (
          <div className="field answer-form__field" key={q.id}>
            <label className="answer-form__q" htmlFor={id}>{q.prompt}</label>
            <textarea
              id={id} className="input" rows={3} maxLength={ANSWER_MAX} value={v}
              aria-invalid={Boolean(error) && v.trim().length < 2 ? true : undefined}
              onChange={(e) => setValues((s) => ({ ...s, [q.id]: e.target.value }))}
            />
            {v.length > ANSWER_MAX - 80 && <span className="hint answer-form__count">{v.length} / {ANSWER_MAX}</span>}
          </div>
        )
      })}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="form-actions answer-form__actions">
        <button type="submit" className="btn" disabled={send.isPending}>{send.isPending ? 'Enviando…' : 'Enviar respuestas'}</button>
        {onSkip && <button type="button" className="btn btn--ghost" onClick={onSkip}>Ahora no</button>}
      </div>
      <p className="hint answer-form__note">Se envían una sola vez y las lee el equipo de tu escuela.</p>
    </form>
  )
}

/** The pop-up in place (portal): opened right after "Marcar" or from "Responder" on a class. */
export function AnswerDialog({ item, open, child, onClose }: { item: Answerable | null; open: boolean; child?: boolean; onClose: () => void }) {
  const h = useId()
  return (
    <Modal open={open && Boolean(item)} onClose={onClose} labelledBy={h}>
      {item && (
        <>
          <div className="modal__head">
            <h2 className="modal__title" id={h}>Preguntas de la clase</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
          </div>
          <AnswerForm key={item.attendance_id} item={item} child={child} onDone={onClose} onSkip={onClose} />
        </>
      )}
    </Modal>
  )
}

/** Under a class: "Responder" while it can be answered, otherwise where its answers are. */
export function AnswerLine({ status, item, onAnswer }: { status: AnswerStatus | null; item: Answerable | null; onAnswer: (a: Answerable) => void }) {
  if (status) {
    const t = answerTag(status)
    return <span className={`answer-line answer-line--${t.tone}`}>{t.tone === 'ok' && <Icon name="check" size={13} />}{t.text}</span>
  }
  if (!item) return null
  return (
    <button type="button" className="link-btn answer-line answer-line--ask" onClick={() => onAnswer(item)}>
      Responder {item.questions.length === 1 ? 'la pregunta' : `${item.questions.length} preguntas`} · +{XP_PER_ANSWERS} XP
    </button>
  )
}
