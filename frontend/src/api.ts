import type { AccessibilitySummary } from './types/accessibility'
import type {
  DayPlanResponse,
  PlanModifier,
  PlanRequestBody,
  TransitRoute,
  WeatherForecast,
} from './types/dayPlan'
import type { Event } from './types/event'
import type { ReservationInfo } from './types/reservation'

export type { DayPlanResponse, PlanRequestBody, TransitRoute, WeatherForecast }

export type ServiceStatus = {
  configured: boolean
  ready: boolean
  message: string
}

export type HealthResponse = {
  status: string
  environment: string
  services: {
    supabase: ServiceStatus
    groq: ServiceStatus
    elevenlabs: ServiceStatus
  }
}

export type ScraperInfo = {
  id: string
  name: string
  description: string
}

export type ScraperItem = {
  title?: string | null
  source_url?: string | null
  raw_excerpt?: string | null
  data: Record<string, unknown>
}

export type ScraperRunResult = {
  scraper_id: string
  scraper_name: string
  ok: boolean
  started_at: string
  finished_at: string
  item_count: number
  items: ScraperItem[]
  logs: string[]
  error?: string | null
  meta?: Record<string, unknown>
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init)
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`${path} → ${response.status} ${detail}`)
  }
  return response.json() as Promise<T>
}

export async function fetchHealth(): Promise<HealthResponse> {
  return apiJson<HealthResponse>('/api/health')
}

export async function fetchLabScrapers(): Promise<{ scrapers: ScraperInfo[] }> {
  return apiJson<{ scrapers: ScraperInfo[] }>('/api/lab/scrapers')
}

export async function runLabScraper(
  scraperId: string,
  params: Record<string, unknown> = {},
): Promise<ScraperRunResult> {
  return apiJson<ScraperRunResult>(`/api/lab/scrapers/${scraperId}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ params }),
  })
}

export async function fetchLabRuns(): Promise<{ count: number; runs: ScraperRunResult[] }> {
  return apiJson<{ count: number; runs: ScraperRunResult[] }>('/api/lab/runs')
}

export async function clearLabRuns(): Promise<void> {
  await apiJson<{ status: string }>('/api/lab/runs', { method: 'DELETE' })
}

export type EventsSort = 'date_asc' | 'date_desc'

export type EventsQuery = {
  date?: string
  date_to?: string
  free?: boolean
  type?: string[]
  source?: string[]
  q?: string
  city?: string | null
  sort?: EventsSort
  limit?: number
  offset?: number
  time_from?: string
  time_to?: string
  max_price?: number
  audience?: string[]
  accessible?: boolean
  step_free?: boolean
  hearing_loop?: boolean
  accessible_toilet?: boolean
  strict?: boolean
}

export type ApiEvent = Event & {
  matching_dates?: string[]
  schedule_precision?: string
  next_date?: string | null
  ongoing?: boolean
  date_label?: string | null
}

export type EventsListResponse = {
  date: string
  date_to: string
  total: number
  count: number
  limit: number
  offset: number
  events: ApiEvent[]
}

function buildQuery(
  params: Record<string, string | number | boolean | string[] | null | undefined>,
): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === '') continue
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item != null && item !== '') search.append(key, String(item))
      }
      continue
    }
    if (typeof value === 'boolean') {
      search.set(key, value ? 'true' : 'false')
      continue
    }
    search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export function toLocalIsoDate(from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function shiftIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  date.setDate(date.getDate() + days)
  return toLocalIsoDate(date)
}

/** Nie cofaj przed dziś (lokalna data przeglądarki). */
export function clampIsoDateFromToday(isoDate: string, today = toLocalIsoDate()): string {
  return isoDate < today ? today : isoDate
}

export function defaultEventsRange(from = new Date()): { date: string; date_to: string } {
  const start = toLocalIsoDate(from)
  return { date: start, date_to: shiftIsoDate(start, 30) }
}

export function formatIsoDatePl(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export async function fetchEvents(query: EventsQuery = {}): Promise<EventsListResponse> {
  return apiJson<EventsListResponse>(`/api/events/${buildQuery(query)}`)
}

export type AttractionKind = {
  id: string
  label: string
}

export type Attraction = {
  id: string
  osm_id: string
  name: string
  kind: string
  kind_label: string
  latitude: number
  longitude: number
  address?: string | null
  opening_hours_raw?: string | null
  hours_known?: boolean
  wheelchair?: string | null
  accessibility_notes?: string | null
  accessibility?: AccessibilitySummary | null
  reservation?: string | ReservationInfo | null
  is_free?: boolean | null
  website?: string | null
  phone?: string | null
  indoor?: boolean | null
  visit_minutes?: number
  source_name: string
  source_url: string
  open_status?: string
  open_today?: string[] | null
  date_label?: string
  distance_m?: number | null
}

export type AttractionsQuery = {
  date?: string
  kind?: string | string[]
  free?: boolean
  q?: string
  indoor?: boolean
  near_lat?: number
  near_lon?: number
  radius_m?: number
  time_from?: string
  time_to?: string
  accessible?: boolean
  strict?: boolean
}

export type AttractionsListResponse = {
  date: string
  total: number
  attractions: Attraction[]
  attribution?: string
}

export async function fetchAttractionKinds(): Promise<{ kinds: AttractionKind[] }> {
  return apiJson<{ kinds: AttractionKind[] }>('/api/attractions/kinds')
}

export async function fetchAttractions(
  query: AttractionsQuery = {},
): Promise<AttractionsListResponse> {
  return apiJson<AttractionsListResponse>(`/api/attractions/${buildQuery(query)}`)
}

export type AttractionsBuildResponse = {
  ok: boolean
  path: string
  built_at: string
  count: number
  kinds: Record<string, { total: number; with_hours: number }>
  attribution?: string
}

/** Budowa pliku OSM — potrafi trwać kilka minut (Overpass). */
export async function buildAttractions(offline = false): Promise<AttractionsBuildResponse> {
  const qs = offline ? '?offline=true' : ''
  return apiJson<AttractionsBuildResponse>(`/api/attractions/build${qs}`, {
    method: 'POST',
    signal: AbortSignal.timeout(15 * 60 * 1000),
  })
}

export async function fetchPlan(
  body: PlanRequestBody,
  signal?: AbortSignal,
): Promise<DayPlanResponse> {
  return apiJson<DayPlanResponse>('/api/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

/** Gdy punkt planu odpada: backend zostawia pozostałe i dobiera zamiennik. */
export async function replacePlanEvent(
  body: { request: PlanRequestBody; drop_event_id: string; plan_event_ids: string[] },
  signal?: AbortSignal,
): Promise<DayPlanResponse> {
  return apiJson<DayPlanResponse>('/api/plan/replace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

export async function fetchPlanModifiers(): Promise<{ modifiers: PlanModifier[] }> {
  return apiJson<{ modifiers: PlanModifier[] }>('/api/plan/modifiers')
}

export async function fetchWeather(
  query: { date: string; lat: number; lon: number },
  signal?: AbortSignal,
): Promise<WeatherForecast> {
  return apiJson<WeatherForecast>(`/api/weather${buildQuery(query)}`, { signal })
}

export type PlaceHit = {
  id?: string
  kind: 'district' | 'landmark' | 'stop' | 'place' | string
  category?: string
  name: string
  lat: number
  lon: number
  description?: string | null
  stops?: number
  aliases?: string[]
}

/** Punkt startu: dzielnice i ważne punkty Gdańska + przystanki ZTM + adresy (Nominatim). */
export async function fetchPlaces(q: string, signal?: AbortSignal): Promise<{ results: PlaceHit[] }> {
  return apiJson<{ results: PlaceHit[] }>(`/api/places${buildQuery({ q })}`, { signal })
}

/** Katalog zweryfikowanych dzielnic i ważnych punktów Gdańska ze współrzędnymi. */
export async function fetchLandmarks(
  query: { kind?: 'district' | 'landmark'; category?: string } = {},
  signal?: AbortSignal,
): Promise<{ total: number; categories: string[]; places: PlaceHit[]; attribution: string }> {
  return apiJson(`/api/places/landmarks${buildQuery(query)}`, { signal })
}

export type TransitRouteQuery = {
  from_lat: number
  from_lon: number
  to_lat: number
  to_lon: number
  date?: string
  time?: string
  max_transfers?: number
  walk_speed?: 'normal' | 'slow'
  max_walk_m?: number
  wheelchair?: boolean
}

export async function fetchTransitRoute(query: TransitRouteQuery): Promise<TransitRoute> {
  return apiJson<TransitRoute>(`/api/transit/route${buildQuery(query)}`)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

export function normalizeApiEvent(raw: ApiEvent): Event {
  const location = asRecord(raw.location)
  const price = asRecord(raw.price)
  const specification = asRecord(raw.specification)
  const travel = asRecord(raw.travel)
  const contact = asRecord(raw.contact)
  const appRating = asRecord(raw.app_rating)

  return {
    ...raw,
    id: String(raw.id),
    title: raw.title || 'Bez tytułu',
    opening_hours: Array.isArray(raw.opening_hours) ? raw.opening_hours : [],
    location: {
      name: (location.name as string | null | undefined) ?? null,
      address: (location.address as string | null | undefined) ?? null,
      district: (location.district as string | null | undefined) ?? null,
      city: (location.city as string | undefined) ?? 'Gdańsk',
      latitude: (location.latitude as number | null | undefined) ?? null,
      longitude: (location.longitude as number | null | undefined) ?? null,
      raw: (location.raw as string | null | undefined) ?? null,
    },
    price: {
      amount_min: (price.amount_min as number | null | undefined) ?? null,
      amount_max: (price.amount_max as number | null | undefined) ?? null,
      currency: (price.currency as string | undefined) ?? 'PLN',
      is_free: (price.is_free as boolean | null | undefined) ?? null,
      missing: Boolean(price.missing),
      note: (price.note as string | null | undefined) ?? null,
    },
    specification: {
      event_type: (specification.event_type as Event['specification']['event_type']) || 'inne',
      genres: Array.isArray(specification.genres)
        ? (specification.genres as Event['specification']['genres'])
        : [],
      tags: Array.isArray(specification.tags) ? (specification.tags as string[]) : [],
    },
    audience: Array.isArray(raw.audience) ? raw.audience : [],
    attractions: Array.isArray(raw.attractions) ? raw.attractions : [],
    travel: {
      how_to_get: (travel.how_to_get as string | null | undefined) ?? null,
      parking: (travel.parking as string | null | undefined) ?? null,
      return_options: (travel.return_options as string | null | undefined) ?? null,
      public_transport_hint: (travel.public_transport_hint as string | null | undefined) ?? null,
      missing: travel.missing == null ? true : Boolean(travel.missing),
    },
    contact: {
      phone: (contact.phone as string | null | undefined) ?? null,
      email: (contact.email as string | null | undefined) ?? null,
      missing: contact.missing == null ? true : Boolean(contact.missing),
    },
    external_ratings: Array.isArray(raw.external_ratings) ? raw.external_ratings : [],
    app_rating: {
      average: (appRating.average as number | null | undefined) ?? null,
      ratings_count: (appRating.ratings_count as number | undefined) ?? 0,
      scale_max: (appRating.scale_max as number | undefined) ?? 5,
    },
    source_name: raw.source_name || 'nieznane',
    source_url: String(raw.source_url || ''),
    image_url: (raw.image_url as string | null | undefined) ?? null,
    accessibility: raw.accessibility ?? null,
    reservation: raw.reservation ?? null,
    matching_dates: Array.isArray(raw.matching_dates) ? raw.matching_dates : [],
    schedule_precision: raw.schedule_precision,
  }
}
