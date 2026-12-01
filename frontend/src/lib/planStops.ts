import type { Attraction } from '../api'
import type { Event } from '../types/event'
import type { PlanStop } from '../types/dayPlan'

export function planStopFromEvent(event: Event, focusDate?: string): PlanStop | null {
  const lat = event.location.latitude
  const lon = event.location.longitude
  if (lat == null || lon == null) return null

  const preferredStart =
    event.start_time?.slice(0, 5) ||
    (focusDate && event.matching_dates?.includes(focusDate) ? event.start_time?.slice(0, 5) : null) ||
    null

  let visitMinutes = 90
  if (event.start_time && event.end_time) {
    const [sh, sm] = event.start_time.split(':').map(Number)
    const [eh, em] = event.end_time.split(':').map(Number)
    if ([sh, sm, eh, em].every((n) => !Number.isNaN(n))) {
      visitMinutes = Math.max(30, eh * 60 + em - (sh * 60 + sm))
    }
  }

  return {
    key: `event:${event.id}`,
    kind: 'event',
    refId: event.id,
    title: event.title,
    lat,
    lon,
    preferredStart,
    visitMinutes,
    event,
  }
}

export function planStopFromAttraction(attraction: Attraction): PlanStop {
  return {
    key: `attraction:${attraction.id}`,
    kind: 'attraction',
    refId: attraction.id,
    title: attraction.name,
    lat: attraction.latitude,
    lon: attraction.longitude,
    preferredStart: null,
    visitMinutes: attraction.visit_minutes ?? 60,
    attraction,
  }
}
