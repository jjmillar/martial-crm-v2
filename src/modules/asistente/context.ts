import { createContext, useContext } from 'react'

// One assistant for the whole app shell: the sidebar, the mobile menu and Inicio open the same pop-up.
export type AssistantCtx = { available: boolean; openAssistant: (question?: string) => void }
export const AssistantContext = createContext<AssistantCtx>({ available: false, openAssistant: () => {} })
export const useAssistant = () => useContext(AssistantContext)
