import type { PlanAlternative, PlanItem, PlanStop } from '../../types/dayPlan'
import { planStopFromAttraction, planStopFromEvent } from '../planStops'
import { ensureWalkPaths, parseHm } from '../rebuildPlanTimeline'

export function stopKeyFromItem(item: PlanItem): string | null {
  if (item.kind === 'event') return `event:${item.event.id}`
  if (item.kind === 'attraction') return `attraction:${item.attraction.id}`
  return null
}

/** Pozycje z backendu bez zmian — tylko brakujące ścieżki piesze do narysowania na mapie. */
export function prepareItems(items: PlanItem[]): PlanItem[] {
  return items.map((item) => {
    if (item.kind !== 'travel' || !item.legs) return item
    const copy = { ...item, legs: item.legs.map((leg) => ({ ...leg })) }
    ensureWalkPaths(copy)
    return copy
  })
}

function visitFromItem(item: { start: string; end: string }, fallback: number): number {
  const start = parseHm(item.start)
  const end = parseHm(item.end)
  return start != null && end != null && end > start ? end - start : fallback
}

/** Punkty planu odtworzone z odpowiedzi planera (godziny i czas wizyty jak w odpowiedzi). */
export function stopsFromItems(items: PlanItem[], manualIds: Set<string>): PlanStop[] {
  const stops: PlanStop[] = []
  for (const item of items) {
    if (item.kind === 'event') {
      const origin = manualIds.has(item.event.id) ? 'manual' : 'auto'
      const base = planStopFromEvent(item.event, origin)
      if (!base) continue
      stops.push({
        ...base,
        preferredStart: item.start,
        visitMinutes: visitFromItem(item, base.visitMinutes),
      })
    }
    if (item.kind === 'attraction') {
      const origin = manualIds.has(item.attraction.id) ? 'manual' : 'auto'
      const base = planStopFromAttraction(item.attraction, origin)
      stops.push({
        ...base,
        preferredStart: item.start,
        visitMinutes: visitFromItem(item, base.visitMinutes),
      })
    }
  }
  return stops
}

export function alternativesByStop(items: PlanItem[]): Record<string, PlanAlternative[]> {
  const result: Record<string, PlanAlternative[]> = {}
  for (const item of items) {
    const key = stopKeyFromItem(item)
    if (key && (item.kind === 'event' || item.kind === 'attraction') && item.alternatives?.length) {
      result[key] = item.alternatives
    }
  }
  return result
}
