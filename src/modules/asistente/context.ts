import { createContext, useContext } from 'react'

// One assistant for the whole app shell: the floating bubble (desktop), the bubble on the mobile menu button and the
// Inicio / portal ask bar open the same pop-up.
export type AssistantCtx = { available: boolean; openAssistant: (question?: string) => void }
export const AssistantContext = createContext<AssistantCtx>({ available: false, openAssistant: () => {} })
export const useAssistant = () => useContext(AssistantContext)
