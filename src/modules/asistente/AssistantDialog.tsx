import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useNavigate } from '../../lib/nav'
import { usePersisted } from '../../lib/persist'
import { useSchool } from '../../lib/school'
import { Icon } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import { ShowMore } from '../../ui/ShowMore'
import { useShowMore } from '../../ui/useShowMore'
import { ask, forget, type Link } from './api'
import { blocksOf, toCsv, type Part, type Table } from './text'
import './asistente.css'
import { AssistantAvatar } from './Mark'

// Asistente (odd/tasks/asistente.md S6): a pop-up in place with the conversation. Answers come from the `assistant`
// Edge Function with the person's own permissions; reports are shown exactly as the database returned them.

type Item = { id: string; who: 'me' | 'ai'; text: string; tables?: Table[]; links?: Link[] }
type Chat = { key: string; threadId: string | null; items: Item[] }
const EMPTY: Chat = { key: '', threadId: null, items: [] }

const SUGGEST: Record<string, string[]> = {
  admin: ['¿Cómo va el mes?', '¿Quién tiene pagos vencidos?', '¿Quién no viene hace 3 semanas?', '¿Cómo creo un plan?'],
  user: ['¿Quién no viene hace 3 semanas?', 'Asistencias de este mes por clase', '¿Cuál es el horario?', '¿Cómo tomo asistencia?'],
  alumno: ['¿Cuánto debo?', '¿Cuántas clases llevo este mes?', '¿Cuál es el horario?', '¿Cómo pago con transferencia?'],
}

type Props = { open: boolean; onClose: () => void; initialQuestion?: string | null; onInitialSent?: () => void }

export function AssistantDialog({ open, onClose, initialQuestion, onInitialSent }: Props) {
  const { role, activeSchool, student } = useSchool()
  const schoolId = activeSchool?.id ?? ''
  const studentId = role === 'alumno' ? student?.id ?? null : null
  const key = `${schoolId}:${studentId ?? ''}`
  const [stored, setChat] = usePersisted<Chat>('asistente.chat', EMPTY, 'session')
  const chat = stored.key === key ? stored : { ...EMPTY, key }
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const sentInitial = useRef<string | null>(null)
  const navigate = useNavigate()

  async function send(message: string) {
    const q = message.trim()
    if (!q || busy || !schoolId) return
    setError(null)
    setBusy(true)
    setDraft('')
    const mine: Item = { id: `q${Date.now()}`, who: 'me', text: q }
    setChat({ ...chat, items: [...chat.items, mine] })
    try {
      const res = await ask({ schoolId, studentId, threadId: chat.threadId, message: q })
      setChat((c) => ({ key, threadId: res.thread_id ?? c.threadId, items: [...(c.key === key ? c.items : [mine]), { id: `a${Date.now()}`, who: 'ai', ...res.reply }] }))
    } catch (e) {
      const err = e as Error & { reset?: boolean }
      setError(err.message)
      setDraft(q)
      setChat((c) => ({ ...c, threadId: err.reset ? null : c.threadId, items: c.items.filter((i) => i.id !== mine.id) }))
    } finally {
      setBusy(false)
    }
  }

  // A question typed in Inicio is sent as soon as the pop-up opens (once).
  useEffect(() => {
    if (open && initialQuestion && sentInitial.current !== initialQuestion) {
      sentInitial.current = initialQuestion
      void send(initialQuestion)
      onInitialSent?.()
    }
  })

  // Follow the conversation: the waiting dots, then the START of the new answer (a long report must not jump past it).
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const answers = log.current?.querySelectorAll<HTMLElement>('.asst__a')
    const answer = !busy && chat.items.at(-1)?.who === 'ai' ? answers?.[answers.length - 1] : null
    const box = log.current
    if (!box?.scrollTo) return
    // Only the conversation scrolls (never the pop-up around it).
    box.scrollTo({ top: answer ? answer.offsetTop - 8 : box.scrollHeight, behavior: 'smooth' })
  }, [chat.items, busy])

  function reset() {
    if (chat.threadId) void forget(chat.threadId)
    setChat({ ...EMPTY, key })
    setError(null)
    box.current?.focus()
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void send(draft) }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft) }
  }
  const go = (path: string) => { onClose(); navigate(path) }
  const suggestions = SUGGEST[role === 'ceo' ? 'admin' : role ?? 'alumno'] ?? SUGGEST.alumno

  return (
    <Modal open={open} onClose={onClose} labelledBy="asst-h" wide>
      <div className="asst">
        <header className="modal__head asst__head">
          <h2 className="modal__title asst__title" id="asst-h">Asistente</h2>
          <div className="asst__tools">
            {chat.items.length > 0 && (
              <button type="button" className="icon-btn" onClick={reset} aria-label="Nueva conversación" title="Nueva conversación" disabled={busy}>
                <Icon name="edit" />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
          </div>
        </header>

        <div className="asst__log" aria-live="polite" ref={log}>
          {chat.items.length === 0 && !busy && (
            <div className="asst__empty">
              <div className="asst__turn">
                <AssistantAvatar />
                <div className="asst__say">
                  <p>Hola, soy tu asistente. Pregúntame por tus {role === 'alumno' ? 'pagos, tu asistencia o el horario' : 'alumnos, pagos y asistencia'}, pídeme un informe o cómo se hace algo en la app.</p>
                  <p>Consulto tus datos, pero por ahora no cambio nada.</p>
                </div>
              </div>
              <div className="pick-chips">
                {suggestions.map((s) => <button key={s} type="button" className="pick-chip" onClick={() => void send(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {chat.items.map((it) => (it.who === 'me'
            ? <p key={it.id} className="asst__q m-in">{it.text}</p>
            : <Answer key={it.id} item={it} onGo={go} />))}
          {busy && <div className="asst__turn asst__busy m-fade"><AssistantAvatar /><p className="asst__say hint" role="status"><span className="asst__dots" aria-hidden="true"><i /><i /><i /></span> Buscando en tu escuela…</p></div>}
        </div>

        {error && <p className="alert" role="alert">{error}</p>}

        <form className="asst__composer" onSubmit={submit}>
          <textarea
            ref={box} className="input asst__input" rows={1} maxLength={2000} autoFocus
            aria-label="Tu pregunta" placeholder="Escribe tu pregunta…" value={draft}
            onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey}
          />
          <button type="submit" className="btn asst__send" aria-label="Enviar" disabled={busy || !draft.trim()}><Icon name="arrow" /></button>
        </form>
        <p className="hint asst__fine">Usa inteligencia artificial y puede equivocarse: las cifras de las tablas vienen directo de tus datos.</p>
      </div>
    </Modal>
  )
}

function Rich({ parts }: { parts: Part[] }) {
  return <>{parts.map((p, i) => (p.strong ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>))}</>
}

function Answer({ item, onGo }: { item: Item; onGo: (path: string) => void }) {
  const blocks = blocksOf(item.text)
  const hasText = blocks.length > 0
  return (
    <div className="asst__turn m-in">
      <AssistantAvatar />
      <div className="asst__a">
        {hasText && (
          <div className="asst__say">
            {blocks.map((b, i) => (b.kind === 'p'
              ? <p key={i}>{b.lines.map((l, j) => <span key={j} className="asst__line"><Rich parts={l} /></span>)}</p>
              : b.kind === 'ul'
                ? <ul key={i}>{b.items.map((l, j) => <li key={j}><Rich parts={l} /></li>)}</ul>
                : <ol key={i}>{b.items.map((l, j) => <li key={j}><Rich parts={l} /></li>)}</ol>))}
          </div>
        )}
        {item.tables?.map((t, i) => <Report key={i} table={t} id={`${item.id}.${i}`} />)}
        {item.links && item.links.length > 0 && (
          <div className="asst__links">
            {item.links.map((l) => (
              <button key={l.path} type="button" className="btn btn--ghost" onClick={() => onGo(l.path)}>
                Llévame a {l.label} <Icon name="arrow" size={16} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** A cell under the row's name: dates and days carry their column so they read on their own. */
function cellText(column: string | undefined, c: string | number): string {
  if (c === '—' || c === '') return ''
  if (column === 'Días') return `hace ${c} días`
  if (column && /^(Vence|Pagado|Ingreso|Última asistencia)$/.test(column)) return `${column.toLowerCase()} ${c}`
  return String(c)
}

function Report({ table, id }: { table: Table; id: string }) {
  const { shown, more } = useShowMore(`asistente.tabla.${id}`, 10)
  const two = table.columns.length === 2
  const rows = table.rows.slice(0, shown)
  function download() {
    const blob = new Blob([toCsv(table)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${table.title.replace(/\s*\(\d+\)$/, '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'informe'}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="asst__report">
      <h3 className="asst__report-title">{table.title}</h3>
      {table.rows.length === 0 ? <p className="hint">Sin resultados.</p> : two ? (
        <dl className="asst__rows asst__rows--kv">
          {rows.map((r, i) => <div key={i}><dt>{r[0]}</dt><dd>{r[1]}</dd></div>)}
        </dl>
      ) : (
        <ul className="asst__rows">
          {rows.map((r, i) => (
            <li key={i}>
              <strong>{r[0]}</strong>
              <span className="hint">{r.slice(1).map((c, j) => cellText(table.columns[j + 1], c)).filter(Boolean).map((c, j) => <span key={j}>{j > 0 && ' · '}<span className="asst__cell">{c}</span></span>)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="asst__report-foot">
        <ShowMore shown={shown} total={table.rows.length} onMore={more} label="Mostrar más" />
        {table.rows.length > 0 && <button type="button" className="link-btn" onClick={download}><Icon name="download" size={14} /> Descargar CSV</button>}
      </div>
    </section>
  )
}
