import { createContext, useContext } from 'react'
import type { DayPlannerApi } from './types'

export const DayPlannerContext = createContext<DayPlannerApi | null>(null)

export function useDayPlanner(): DayPlannerApi {
  const value = useContext(DayPlannerContext)
  if (!value) throw new Error('useDayPlanner wymaga <DayPlannerProvider>')
  return value
}
