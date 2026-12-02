import { createContext, useContext } from 'react'

export type AgentSurface = 'closed' | 'ask' | 'desk'

type AgentSurfaceApi = {
  surface: AgentSurface
  openAsk: () => void
  openDesk: () => void
  close: () => void
}

const AgentSurfaceContext = createContext<AgentSurfaceApi | null>(null)

export const AgentSurfaceProvider = AgentSurfaceContext.Provider

export function useAgentSurface(): AgentSurfaceApi {
  const value = useContext(AgentSurfaceContext)
  if (!value) {
    throw new Error('useAgentSurface musi być używane wewnątrz AgentChrome')
  }
  return value
}

let expandPlan: (() => void) | null = null

export function setPlanExpandHandler(handler: (() => void) | null) {
  expandPlan = handler
}

/** Agent zaczął układać dzień — małe okno przechodzi w duże okno planu. */
export function requestPlanDesk() {
  expandPlan?.()
}
