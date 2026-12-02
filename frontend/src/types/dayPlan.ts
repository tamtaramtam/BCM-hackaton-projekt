import type { Attraction } from '../api'
import type { Event } from './event'
import type { ProfilePreferences } from './user'

export type ModifierId =
  | 'closer'
  | 'no_evening'
  | 'cheaper'
  | 'indoor_only'
  | 'fewer_transfers'
  | 'slower'
  | 'shorter'

export type PlanModifier = { id: ModifierId; label: string; description: string }

/** Plan B z backendu: zamiennik o podobnej porze, blisko, przy opadach pod dachem. */
export type PlanAlternative = {
  id: string
  kind: 'event' | 'attraction'
  title: string
  start: string
  place?: string | null
  distance_m: number
  indoor?: boolean | null
}

export type WeatherPeriod = {
  from: string
  to: string
  /** Prawdziwy koniec, gdy opad trwa po północy (HH:MM następnego dnia). */
  until?: string
  until_next_day?: boolean
}

export type WeatherHour = {
  hour: string
  temp_c: number | null
  chance_of_rain: number | null
  chance_of_snow: number | null
  precip_mm: number | null
  condition: string | null
  rainy: boolean
  snowy: boolean
  bad_weather: boolean
}

export type WeatherForecast = {
  date: string
  available: boolean
  reason?: string | null
  summary: string
  rain_periods: WeatherPeriod[]
  snow_periods: WeatherPeriod[]
  bad_weather_periods: WeatherPeriod[]
  hours: WeatherHour[]
  attribution?: string | null
}

export type LatLon = { lat: number; lon: number; name?: string }

export type RouteLeg = {
  type: 'walk' | 'ride' | 'bike' | 'car' | string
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

type PlanStopExtras = {
  indoor_basis?: string | null
  alternatives?: PlanAlternative[]
  match_reasons?: string[]
}

export type PlanEventItem = PlanStopExtras & {
  kind: 'event'
  start: string
  end: string
  end_time_estimated?: boolean
  indoor?: boolean | null
  event: Event
}

export type PlanAttractionItem = PlanStopExtras & {
  kind: 'attraction'
  start: string
  end: string
  end_time_estimated?: boolean
  indoor?: boolean | null
  attraction: Attraction
}

export type PlanItem = PlanTravelItem | PlanBreakItem | PlanEventItem | PlanAttractionItem

export type DayPlanResponse = {
  date: string
  start: LatLon
  time_from: string
  items: PlanItem[]
  totals: PlanTotals
  applied?: Record<string, unknown>
  applied_profile?: Record<string, unknown> | null
  modifiers?: ModifierId[]
  weather?: WeatherForecast | null
  warnings: string[]
  summary: string
  request?: PlanRequestBody
  replaced_event_id?: string
}

export type PlanTotals = {
  events: number
  known_cost: number
  unknown_cost_items: number
  travel_min: number
  transfers: number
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
    mode?: 'transit' | 'walk' | 'bike' | 'car'
  }
  modifiers?: ModifierId[]
  exclude_event_ids?: string[]
  keep_event_ids?: string[]
  weather_aware?: boolean
  include_attractions?: boolean
  max_items?: number
  profile?: ProfilePreferences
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
  /** Czas z danych. Fałsz = agent ma podać własny szacunek. */
  visitKnown?: boolean
  /** Minuty podane przez agenta, gdy w danych nie było czasu. */
  visitEstimated?: boolean
  /** Użytkownik wpisał własny czas pobytu. */
  visitUserSet?: boolean
  /** Poprzedni czas, zanim użytkownik go zmienił. */
  visitBaseline?: number
  /** Użytkownik przesunął godzinę startu. */
  startUserSet?: boolean
  /** Okno zamiast stałej godziny (wystawa, miejsce): można przyjść później bez spóźnienia. */
  flexible?: boolean
  /** Koniec okna ze źródła (HH:MM), np. zamknięcie wystawy. */
  windowEnd?: string | null
  /** Skąd punkt: wybrany ręcznie (zostaje przy zmianach planu) czy dobrany przez planer. */
  origin?: 'manual' | 'auto'
  event?: Event
  attraction?: Attraction
}
