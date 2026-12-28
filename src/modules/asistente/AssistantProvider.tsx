import { useCallback, useState, type ReactNode } from 'react'
import { useSchool } from '../../lib/school'
import { AssistantDialog } from './AssistantDialog'
import { AssistantContext } from './context'


export function AssistantProvider({ children }: { children: ReactNode }) {
  const { role, activeSchool } = useSchool()
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState<string | null>(null)
  const available = Boolean(role && activeSchool)
  const openAssistant = useCallback((q?: string) => { setQuestion(q?.trim() || null); setOpen(true) }, [])
  return (
    <AssistantContext.Provider value={{ available, openAssistant }}>
      {children}
      {available && <AssistantDialog open={open} onClose={() => setOpen(false)} initialQuestion={question} onInitialSent={() => setQuestion(null)} />}
    </AssistantContext.Provider>
  )
}
