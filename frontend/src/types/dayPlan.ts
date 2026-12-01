import type { Attraction } from '../api'
import type { Event } from './event'

export type LatLon = { lat: number; lon: number; name?: string }

export type RouteLeg = {
  type: 'walk' | 'ride' | string
  from?: LatLon & { stop_id?: string }
  to?: LatLon & { stop_id?: string }
  meters?: number
  minutes?: number
  depart?: string
  arrive?: string
  line?: string
  mode?: "tram" | "bus" | string | null
  headsign?: string
  path?: [number, number][]
  stops_count?: number
  geometry_source?: 'ors' | 'straight' | string
}

export type TransitRoute = {
  depart: string
  arrive: string
  depart_s: number
  arrive_s: number
  duration_min: number
  transfers: number
  walk_meters: number
  lines: string[]
  legs: RouteLeg[]
  date?: string
  summary?: string
  attribution?: string
}

export type PlanTravelItem = {
  kind: 'travel'
  depart: string
  arrive: string
  duration_min: number
  transfers?: number
  lines?: string[]
  legs?: RouteLeg[]
}

export type PlanBreakItem = {
  kind: 'break'
  start: string
  end: string
  minutes: number
}

export type PlanEventItem = {
  kind: 'event'
  start: string
  end: string
  end_time_estimated?: boolean
  indoor?: boolean | null
  event: Event
}

export type PlanAttractionItem = {
  kind: 'attraction'
  start: string
  end: string
  end_time_estimated?: boolean
  indoor?: boolean | null
  attraction: Attraction & { open_today?: string | null }
}

export type PlanItem = PlanTravelItem | PlanBreakItem | PlanEventItem | PlanAttractionItem

export type DayPlanResponse = {
  date: string
  start: LatLon
  time_from: string
  items: PlanItem[]
  totals: {
    events: number
    known_cost: number
    unknown_cost_items: number
    travel_min: number
    transfers: number
  }
  applied?: Record<string, unknown>
  modifiers?: string[]
  weather?: Record<string, unknown> | null
  warnings: string[]
  summary: string
  request?: PlanRequestBody
}

export type PlanRequestBody = {
  start: {
    lat?: number
    lon?: number
    name?: string
    query?: string
  }
  date?: string
  time_from?: string
  time_to?: string
  budget?: number | null
  types?: string[]
  audience?: string[]
  q?: string | null
  accessible?: boolean
  mobility?: {
    max_transfers?: number
    walk_speed?: 'normal' | 'slow'
    max_walk_m?: number
    wheelchair?: boolean
  }
  modifiers?: string[]
  exclude_event_ids?: string[]
  keep_event_ids?: string[]
  weather_aware?: boolean
  include_attractions?: boolean
  max_items?: number
}

/** Punkt wybrany ręcznie do planu (przed przeliczeniem dojazdów). */
export type PlanStop = {
  key: string
  kind: 'event' | 'attraction'
  refId: string
  title: string
  lat: number
  lon: number
  /** Preferowana godzina startu HH:MM — dla wydarzeń ze źródła. */
  preferredStart?: string | null
  /** Przerwa po dojeździe, przed startem punktu (min). */
  breakBeforeMinutes?: number
  visitMinutes: number
  event?: Event
  attraction?: Attraction
}
