import type { Attraction } from '../api'
import type { Event } from '../types/event'
import type { PlanStop } from '../types/dayPlan'
import { parseHm } from './rebuildPlanTimeline'

/** Szacowany czas wizyty, gdy źródło nie podaje końca (jak w planerze backendu). */
const ESTIMATE_BY_TYPE: Record<string, number> = {
  koncert: 120,
  spektakl: 120,
  film: 120,
  wystawa: 60,
  warsztat: 90,
  spotkanie: 90,
}
const DEFAULT_ESTIMATE = 90
/** Dłuższe okno niż to (np. wystawa 10–18) = można przyjść w dowolnej chwili. */
const FLEXIBLE_WINDOW_MIN = 180

/**
 * Czy wydarzenie ma „okno” zamiast stałej godziny startu (wystawa, całodniowe, trwające):
 * wtedy przyjście później nie jest spóźnieniem.
 */
export function isFlexibleEvent(event: Event & { ongoing?: boolean }): boolean {
  if (event.all_day || event.ongoing) return true
  if (event.specification?.event_type === 'wystawa') return true
  const start = parseHm(event.start_time?.slice(0, 5))
  const end = parseHm(event.end_time?.slice(0, 5))
  return start != null && end != null && end - start > FLEXIBLE_WINDOW_MIN
}

export function planStopFromEvent(event: Event, origin: PlanStop['origin'] = 'manual'): PlanStop | null {
  const lat = event.location.latitude
  const lon = event.location.longitude
  if (lat == null || lon == null) return null

  const startHm = event.start_time?.slice(0, 5) || null
  const start = parseHm(startHm)
  const end = parseHm(event.end_time?.slice(0, 5))
  const flexible = isFlexibleEvent(event)
  const estimate = ESTIMATE_BY_TYPE[event.specification?.event_type] ?? DEFAULT_ESTIMATE

  let visitMinutes = estimate
  if (start != null && end != null && end > start) {
    visitMinutes = flexible ? Math.min(end - start, estimate) : Math.max(30, end - start)
  }

  return {
    key: `event:${event.id}`,
    kind: 'event',
    refId: event.id,
    title: event.title,
    lat,
    lon,
    preferredStart: startHm,
    flexible,
    windowEnd: end != null ? event.end_time?.slice(0, 5) ?? null : null,
    visitMinutes,
    origin,
    event,
  }
}

export function planStopFromAttraction(
  attraction: Attraction,
  origin: PlanStop['origin'] = 'manual',
): PlanStop {
  return {
    key: `attraction:${attraction.id}`,
    kind: 'attraction',
    refId: attraction.id,
    title: attraction.name,
    lat: attraction.latitude,
    lon: attraction.longitude,
    preferredStart: null,
    flexible: true,
    visitMinutes: attraction.visit_minutes ?? 60,
    origin,
    attraction,
  }
}
