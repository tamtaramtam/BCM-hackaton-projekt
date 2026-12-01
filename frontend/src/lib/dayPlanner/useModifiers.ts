import { useEffect, useState } from 'react'
import { fetchPlanModifiers } from '../../api'
import type { PlanModifier } from '../../types/dayPlan'

/** Te same etykiety co w backendzie (GET /api/plan/modifiers) — na wypadek, gdyby endpoint nie odpowiedział. */
export const FALLBACK_MODIFIERS: PlanModifier[] = [
  { id: 'closer', label: 'Coś bliżej', description: 'Krótsze dojazdy' },
  { id: 'no_evening', label: 'Bez wieczoru', description: 'Koniec planu przed wieczorem' },
  { id: 'cheaper', label: 'Taniej', description: 'Tylko bezpłatne' },
  { id: 'indoor_only', label: 'Tylko pod dachem', description: 'Na wypadek deszczu' },
  { id: 'fewer_transfers', label: 'Bez przesiadek', description: 'Dojazd bez przesiadek' },
  { id: 'slower', label: 'Wolniejsze tempo', description: 'Mniej chodzenia' },
  { id: 'shorter', label: 'Mniej punktów', description: 'O jeden punkt mniej' },
]

let cached: PlanModifier[] | null = null

export function useModifiers(): PlanModifier[] {
  const [modifiers, setModifiers] = useState<PlanModifier[]>(cached ?? FALLBACK_MODIFIERS)
  useEffect(() => {
    if (cached) return
    let cancelled = false
    fetchPlanModifiers()
      .then((response) => {
        cached = response.modifiers
        if (!cancelled) setModifiers(response.modifiers)
      })
      .catch(() => {
        // zostają etykiety zapasowe
      })
    return () => {
      cancelled = true
    }
  }, [])
  return modifiers
}
