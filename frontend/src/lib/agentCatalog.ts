import {
  fetchAttractions,
  fetchEvents,
  fetchWeather,
  normalizeApiEvent,
  toLocalIsoDate,
  type Attraction,
} from '../api'
import type { Event } from '../types/event'
import type { AgeRange, Interest } from '../types/user'
import { categoriesToFilters } from './preferenceMaps'
import { darknessNote, sunsetHm } from './sun'
import { buildWalkRoute, formatWalkRoute, walkMeters, walkMinutes, type WalkPoint } from './walkRoute'

export type CatalogCandidate = {
  id: string
  source: 'event' | 'attraction'
  title: string
  kind?: string | null
  start?: string | null
  price?: string | null
  indoor: boolean | null
  indoor_basis?: string | null
  audience?: string[]
  lat: number
  lon: number
  distance_m?: number | null
  hours_note?: string | null
  visit_minutes?: number | null
  walk_min?: number | null
}

export type SearchArea = { lat: number; lon: number; radiusKm?: number; label?: string }

export function eventVisitMinutes(event: Event): number | null {
  const read = (value: string | null | undefined) => {
    if (!value) return null
    const match = /^(\d{1,2}):(\d{2})/.exec(value.trim())
    if (!match) return null
    return Number(match[1]) * 60 + Number(match[2])
  }
  const start = read(event.start_time)
  const end = read(event.end_time)
  if (start == null || end == null || end <= start) return null
  return end - start
}

export type SearchCatalogParams = {
  mapRange: SearchArea
  planDate?: string
  area_query?: string
  budget?: number
  interests?: string
  time_from?: string
  time_to?: string
  prefer_indoor?: boolean
  age_range?: AgeRange | null
  profileInterests?: Interest[]
}

/** Park, punkt widokowy i atrakcja na zewnątrz (pomnik) są dostępne bez godzin. */
const ALWAYS_OPEN_KINDS = new Set(['park', 'punkt_widokowy'])

export function openingHoursNote(attraction: Attraction): string | null {
  if (attraction.open_status !== 'unknown') return null
  const alwaysOpen =
    ALWAYS_OPEN_KINDS.has(attraction.kind) ||
    (attraction.kind === 'atrakcja' && attraction.indoor !== true)
  if (alwaysOpen) return null
  return 'godziny nieznane — powiedz, że nie masz informacji o otwarciu'
}

/** Max pozycji w odpowiedzi toola — filtruje AI, nie frontend. */
const CATALOG_RETURN_LIMIT = 50
const EVENTS_FETCH_LIMIT = 120

function parseInterestList(raw: string | undefined, fallback: Interest[]): Interest[] {
  if (!raw?.trim()) return fallback
  return raw
    .split(/[,;|/]/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean) as Interest[]
}

function eventPriceLabel(event: Event): string | null {
  if (event.price.is_free === true) return 'free'
  if (event.price.amount_min != null) return `${event.price.amount_min} zł`
  return null
}

/**
 * Pobiera szeroki katalog dnia (bez twardego cięcia po interests/wiek/indoor).
 * Hinty dla AI są w `summary` — wybór i ranking robi agent.
 */
export async function searchCatalog(params: SearchCatalogParams): Promise<{
  summary: string
  candidates: CatalogCandidate[]
  events: Event[]
  attractions: Attraction[]
}> {
  const date = params.planDate || toLocalIsoDate()
  const interests = parseInterestList(params.interests, params.profileInterests ?? [])
  const preferIndoor = Boolean(params.prefer_indoor)
  const radiusM = Math.round((params.mapRange.radiusKm || 5) * 1000)
  const age = params.age_range ?? null

  const [eventsRes, attractionsRes] = await Promise.all([
    fetchEvents({
      date,
      date_to: date,
      // czas/budżet/q = tylko miękkie okna pobrania, nie ranking preferencji
      time_from: params.time_from,
      time_to: params.time_to,
      max_price: params.budget,
      q: params.area_query || undefined,
      city: 'Gdańsk',
      sort: 'date_asc',
      limit: EVENTS_FETCH_LIMIT,
    }).catch(() => null),
    fetchAttractions({
      date,
      near_lat: params.mapRange.lat,
      near_lon: params.mapRange.lon,
      radius_m: radiusM,
      q: params.area_query || undefined,
      // BEZ kind / indoor — AI filtruje z listy
    }).catch(() => null),
  ])

  const events = (eventsRes?.events ?? []).map(normalizeApiEvent)
  const attractions = attractionsRes?.attractions ?? []

  const candidates: CatalogCandidate[] = []

  for (const event of events) {
    const lat = event.location.latitude
    const lon = event.location.longitude
    if (lat == null || lon == null) continue
    const raw = event as Event & { indoor?: boolean | null; indoor_basis?: string | null }
    candidates.push({
      id: `event:${event.id}`,
      source: 'event',
      title: event.title,
      kind: event.specification.event_type,
      start: event.start_time?.slice(0, 5) ?? null,
      price: eventPriceLabel(event),
      indoor: raw.indoor ?? null,
      indoor_basis: raw.indoor_basis ?? null,
      audience: event.audience,
      lat,
      lon,
    })
  }

  for (const attraction of attractions) {
    candidates.push({
      id: `attraction:${attraction.id}`,
      source: 'attraction',
      title: attraction.name,
      kind: attraction.kind,
      start: null,
      price: attraction.is_free === true ? 'free' : null,
      indoor: attraction.indoor ?? null,
      lat: attraction.latitude,
      lon: attraction.longitude,
      distance_m: attraction.distance_m ?? null,
      hours_note: openingHoursNote(attraction),
      visit_minutes: attraction.visit_minutes ?? null,
    })
  }

  // Stabilny porządek: wydarzenia chronologicznie już z API, potem atrakcje po dystansie
  candidates.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'event' ? -1 : 1
    if (a.source === 'event') return (a.start || '99:99').localeCompare(b.start || '99:99')
    return (a.distance_m ?? 9e9) - (b.distance_m ?? 9e9)
  })

  const returned = candidates.slice(0, CATALOG_RETURN_LIMIT)
  const hintBits = [
    interests.length ? `interests=${interests.join('|')}` : null,
    age ? `age=${age}` : null,
    preferIndoor ? 'hint_prefer_indoor=true' : 'hint_prefer_indoor=false',
    params.budget != null && !Number.isNaN(params.budget) ? `budget=${params.budget}` : null,
    params.time_from || params.time_to
      ? `window=${params.time_from || '?'}–${params.time_to || '?'}`
      : null,
  ].filter(Boolean)

  const summary =
    `Katalog surowy (bez filtra preferencji po stronie aplikacji): ${returned.length} pozycji` +
    ` z ${candidates.length} pobranych (${events.length} wydarzeń, ${attractions.length} atrakcji w radiusie). ` +
    `TY filtrujesz i wybierasz 2–4 punkty. Hints: ${hintBits.join(', ') || 'brak'}.`

  return { summary, candidates: returned, events, attractions }
}

export type SearchIdeasParams = {
  mapRange: SearchArea
  planDate?: string
  time_from?: string
  time_to?: string
  categories?: string[]
  area_query?: string
  lat?: number
  lon?: number
  radius_km?: number
  origin?: { lat: number; lon: number; label: string }
}

function hm(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim())
  if (!match) return undefined
  return `${match[1].padStart(2, '0')}:${match[2]}`
}

function wantsWalk(categories: string[] | undefined): boolean {
  return (categories ?? []).some((item) => /^(spacer|spacery|trasa)$/.test(item.trim().toLowerCase()))
}

function stayBit(source: 'event' | 'attraction', minutes: number | null): string {
  if (minutes == null) return 'pobyt: brak'
  if (source === 'attraction') return `pobyt ok. ${minutes} min`
  return `pobyt ${minutes} min`
}

/**
 * Kandydaci obcięci wyłącznie twardymi parametrami wywołania.
 * Brak kategorii = wszystkie rodzaje w okręgu (i oknie, jeśli podane).
 */
export async function searchIdeas(params: SearchIdeasParams): Promise<{
  summary: string
  candidates: CatalogCandidate[]
  events: Event[]
  attractions: Attraction[]
  walkRoute: string | null
}> {
  const date = params.planDate || toLocalIsoDate()
  const timeFrom = hm(params.time_from)
  const timeTo = hm(params.time_to)
  const hasWindow = Boolean(timeFrom || timeTo)
  const categories = categoriesToFilters(params.categories ?? [])
  const lat = params.lat ?? params.mapRange.lat
  const lon = params.lon ?? params.mapRange.lon
  const radiusM = Math.round((params.radius_km ?? params.mapRange.radiusKm ?? 5) * 1000)
  const askedCategory = (params.categories?.length ?? 0) > 0
  const walk = wantsWalk(params.categories)
  const attractionKinds = walk
    ? [...new Set([...categories.attractionKinds, 'park', 'punkt_widokowy', 'atrakcja'])]
    : categories.attractionKinds
  const skipEvents = askedCategory && categories.eventTypes.length === 0
  const skipAttractions = askedCategory && attractionKinds.length === 0
  const origin = params.origin ?? { lat, lon, label: 'punktu na mapie' }

  const [eventsRes, attractionsRes, weatherNote] = await Promise.all([
    skipEvents
      ? Promise.resolve(null)
      : fetchEvents({
          date,
          date_to: date,
          time_from: timeFrom,
          time_to: timeTo,
          strict: hasWindow,
          type: categories.eventTypes.length ? categories.eventTypes : undefined,
          q: params.area_query || undefined,
          city: 'Gdańsk',
          sort: 'date_asc',
          limit: 80,
        }).catch(() => null),
    skipAttractions
      ? Promise.resolve(null)
      : fetchAttractions({
          date,
          time_from: timeFrom,
          time_to: timeTo,
          kind: attractionKinds.length ? attractionKinds : undefined,
          near_lat: lat,
          near_lon: lon,
          radius_m: radiusM,
          q: params.area_query || undefined,
        }).catch(() => null),
    getWeatherSummary({
      date,
      lat,
      lon,
      timeFrom,
      timeTo,
    }).catch(() => 'Prognoza niedostępna. Po zmierzchu wolę indoor i powiedz o ciemności.'),
  ])

  const events = (eventsRes?.events ?? []).map(normalizeApiEvent)
  const attractions = attractionsRes?.attractions ?? []
  const candidates: CatalogCandidate[] = []

  for (const event of events) {
    const eventLat = event.location.latitude
    const eventLon = event.location.longitude
    if (eventLat == null || eventLon == null) continue
    const raw = event as Event & { indoor?: boolean | null; indoor_basis?: string | null }
    const price =
      event.price.is_free === true
        ? 'free'
        : event.price.amount_min != null
          ? `${event.price.amount_min} zł`
          : null
    candidates.push({
      id: `event:${event.id}`,
      source: 'event',
      title: event.title,
      kind: event.specification.event_type,
      start: event.start_time?.slice(0, 5) ?? null,
      price,
      indoor: raw.indoor ?? null,
      indoor_basis: raw.indoor_basis ?? null,
      audience: event.audience,
      lat: eventLat,
      lon: eventLon,
      visit_minutes: eventVisitMinutes(event),
      walk_min: walkMinutes(walkMeters(origin.lat, origin.lon, eventLat, eventLon)),
    })
  }

  for (const attraction of attractions) {
    candidates.push({
      id: `attraction:${attraction.id}`,
      source: 'attraction',
      title: attraction.name,
      kind: attraction.kind,
      start: null,
      price: attraction.is_free === true ? 'free' : null,
      indoor: attraction.indoor ?? null,
      lat: attraction.latitude,
      lon: attraction.longitude,
      distance_m: attraction.distance_m ?? null,
      hours_note: openingHoursNote(attraction),
      visit_minutes: attraction.visit_minutes ?? null,
      walk_min: walkMinutes(walkMeters(origin.lat, origin.lon, attraction.latitude, attraction.longitude)),
    })
  }

  const routePoints: WalkPoint[] = candidates
    .filter(
      (item) =>
        item.kind === 'park' ||
        item.kind === 'punkt_widokowy' ||
        item.kind === 'spacer' ||
        (item.kind === 'atrakcja' && item.indoor !== true),
    )
    .map((item) => ({
      id: item.id,
      title: item.title,
      lat: item.lat,
      lon: item.lon,
      stay: stayBit(item.source, item.visit_minutes ?? null),
    }))
  const hops = walk ? buildWalkRoute(origin, routePoints) : []
  const walkRoute = walk ? formatWalkRoute(origin.label, hops) : null
  const routeOrder = new Map(hops.map((hop, index) => [hop.point.id, index]))

  candidates.sort((a, b) => {
    if (walk) {
      const aOrder = routeOrder.get(a.id)
      const bOrder = routeOrder.get(b.id)
      if (aOrder != null || bOrder != null) {
        if (aOrder == null) return 1
        if (bOrder == null) return -1
        return aOrder - bOrder
      }
      return (a.walk_min ?? 9e9) - (b.walk_min ?? 9e9)
    }
    if (a.source !== b.source) return a.source === 'event' ? -1 : 1
    if (a.source === 'event') return (a.start || '99:99').localeCompare(b.start || '99:99')
    return (a.walk_min ?? 9e9) - (b.walk_min ?? 9e9)
  })

  const returned = candidates.slice(0, 40)
  const frames = [
    hasWindow ? `czas ${timeFrom || '00:00'}–${timeTo || '23:59'}` : null,
    categories.eventTypes.length || categories.attractionKinds.length
      ? `kategorie events=${categories.eventTypes.join('|') || '-'} attractions=${categories.attractionKinds.join('|') || '-'}`
      : 'bez kategorii (wszystkie rodzaje)',
    `radius ${Math.round(radiusM / 100) / 10} km`,
    categories.unknown.length ? `nierozpoznane: ${categories.unknown.join('|')}` : null,
  ].filter(Boolean)

  const summary = [
    `search_ideas: ${returned.length} z ${candidates.length} ` +
      `(${events.length} wydarzeń, ${attractions.length} atrakcji). Twarde ramy: ${frames.join('; ')}.`,
    `Pieszo ok. liczone od ${origin.label}. 25 min i więcej = daleko — nie dokładaj, chyba że użytkownik chce właśnie to miejsce.`,
    weatherNote,
    `Miejsca bez godzin zostają. „godziny nieznane” = może być zamknięte, powiedz to. Park, pomnik i punkt widokowy podawaj normalnie.`,
    `„pobyt N min” = przewidywany czas, kolejny punkt zaraz po nim. „pobyt: brak” = oszacuj minuty.`,
  ]
    .filter(Boolean)
    .join(' ')

  return { summary, candidates: returned, events, attractions, walkRoute }
}

export async function getWeatherSummary(options: {
  date?: string
  lat: number
  lon: number
  timeFrom?: string
  timeTo?: string
}): Promise<string> {
  const date = options.date || toLocalIsoDate()
  const dusk = darknessNote(sunsetHm(date, options.lat, options.lon), options.timeFrom, options.timeTo)
  const forecast = await fetchWeather({
    date,
    lat: options.lat,
    lon: options.lon,
  })
  if (!forecast.available) {
    return `Prognoza niedostępna (brak klucza lub błąd WeatherAPI). ${dusk || 'Zakładaj ostrożnie indoor przy wieczorze.'}`
  }

  const periods = Array.isArray((forecast as { rain_periods?: Array<{ from: string; to: string }> }).rain_periods)
    ? (forecast as { rain_periods: Array<{ from: string; to: string }> }).rain_periods
    : []
  const rainyHours = (forecast.hours ?? [])
    .filter((row) => Boolean(row.rainy))
    .map((row) => String(row.hour ?? ''))
    .filter(Boolean)

  const from = options.timeFrom?.slice(0, 5)
  const to = options.timeTo?.slice(0, 5)
  const windowRain = rainyHours.filter((hour) => {
    const h = hour.slice(0, 5)
    if (from && h < from) return false
    if (to && h > to) return false
    return true
  })

  if (windowRain.length > 0 || periods.length > 0) {
    const label =
      windowRain.length > 0
        ? windowRain.slice(0, 8).join(', ')
        : periods
            .slice(0, 4)
            .map((p) => `${p.from}–${p.to}`)
            .join(', ')
    return (
      `Pogoda: ${forecast.summary || 'opady w prognozie'}. ` +
      `Deszcz: ${label}. Wolę miejsca pod dachem i powiedz, że będzie padać. ${dusk}`
    )
  }
  return `Pogoda: ${forecast.summary || 'bez deszczu w prognozie'}. ${dusk}`
}
