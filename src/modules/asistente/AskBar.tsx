import { useState, type FormEvent } from 'react'
import { Icon } from '../../ui/Icon'
import { useAssistant } from './context'

/** Inicio: a question field that opens the assistant with it. */
export function AskBar({ placeholder }: { placeholder: string }) {
  const { available, openAssistant } = useAssistant()
  const [q, setQ] = useState('')
  if (!available) return null
  const submit = (e: FormEvent) => { e.preventDefault(); openAssistant(q); setQ('') }
  return (
    <form className="ask-bar" onSubmit={submit} role="search" aria-label="Pregúntale al asistente">
      <span className="ask-bar__field">
        <Icon name="chat" size={18} />
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} maxLength={2000} aria-label="Pregúntale al asistente" />
      </span>
      <button type="submit" className="btn">Preguntar</button>
    </form>
  )
}
