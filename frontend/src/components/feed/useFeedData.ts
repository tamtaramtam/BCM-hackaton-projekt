import { useEffect, useMemo, useState } from 'react'
import {
  fetchAttractions,
  fetchEvents,
  normalizeApiEvent,
  shiftIsoDate,
  type ApiEvent,
  type Attraction,
} from '../../api'
import { distanceMeters } from '../../lib/geo'
import type { FreeTime } from '../../lib/dayPlanner/types'
import { isConfirmedStepFree, statusOf } from '../../types/accessibility'
import type { Event } from '../../types/event'
import { resolveCategoryFilters } from '../../types/feedCategories'

export type SourceFilter = 'all' | 'events' | 'attractions'
export type RangeMode = 'day' | 'next30'

/** Miejsca, w które warto iść z dziećmi (kategorie OSM). */
const KIDS_PLACE_KINDS = [
  'zoo', 'akwarium', 'trampoliny', 'park', 'basen', 'lodowisko', 'kregle', 'biblioteka',
  'muzeum', 'kino', 'teatr', 'dom_kultury', 'punkt_widokowy', 'atrakcja',
]

export type FeedFilters = {
  query: string
  source: SourceFilter
  categories: Set<string>
  onlyFree: boolean
  indoorOnly: boolean
  stepFreeOnly?: boolean
  hearingLoopOnly?: boolean
  accessibleToiletOnly?: boolean
  accessibleInfoOnly?: boolean
  range: RangeMode
}

export type FeedEvent = Event & {
  next_date?: string | null
  ongoing?: boolean
  date_label?: string | null
  /** Odległość od punktu startu w linii prostej; null = źródło nie podaje lokalizacji. */
  distanceM: number | null
}

export type FeedData = {
  events: FeedEvent[]
  places: Attraction[]
  loading: boolean
  error: string | null
  placesHint: string | null
  /** Wydarzenia ukryte, bo leżą dalej niż wybrany zasięg. */
  hiddenByDistance: number
}

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** Pobiera wydarzenia i miejsca dla „Twojego wolnego czasu” i filtrów listy. */
export function useFeedData(freeTime: FreeTime, filters: FeedFilters): FeedData {
  const query = useDebounced(filters.query.trim(), 300)
  const categoryKey = [...filters.categories].sort().join(',')
  const requestKey = JSON.stringify({
    date: freeTime.date,
    kids: freeTime.withKids,
    from: freeTime.timeFrom,
    to: freeTime.timeTo,
    budget: freeTime.budget,
    lat: freeTime.start.lat,
    lon: freeTime.start.lon,
    radius: freeTime.radiusKm,
    query,
    source: filters.source,
    categoryKey,
    onlyFree: filters.onlyFree,
    indoor: filters.indoorOnly,
    stepFree: Boolean(filters.stepFreeOnly),
    hearingLoop: Boolean(filters.hearingLoopOnly),
    accessibleToilet: Boolean(filters.accessibleToiletOnly),
    accessibleInfo: Boolean(filters.accessibleInfoOnly),
    range: filters.range,
  })
  const debouncedKey = useDebounced(requestKey, 250)

  const [raw, setRaw] = useState<{ events: FeedEvent[]; places: Attraction[] }>({
    events: [],
    places: [],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [placesHint, setPlacesHint] = useState<string | null>(null)

  useEffect(() => {
    const params = JSON.parse(debouncedKey) as {
      date: string
      kids: boolean
      from: string
      to: string
      budget: number | null
      lat: number
      lon: number
      radius: number
      query: string
      source: SourceFilter
      categoryKey: string
      onlyFree: boolean
      indoor: boolean
      stepFree: boolean
      hearingLoop: boolean
      accessibleToilet: boolean
      accessibleInfo: boolean
      range: RangeMode
    }
    const categories = new Set(params.categoryKey ? params.categoryKey.split(',') : [])
    const { eventTypes, attractionKinds } = resolveCategoryFilters(categories)
    const categoriesActive = categories.size > 0
    const wantEvents = params.source !== 'attractions' && (!categoriesActive || eventTypes.length > 0)
    // miejsca zależą od dnia z „Twojego wolnego czasu”, nie od zakresu dat wydarzeń
    const wantPlaces =
      params.source !== 'events' &&
      (!categoriesActive || attractionKinds.length > 0)
    const free = params.onlyFree || params.budget === 0 || undefined
    const dayOnly = params.range === 'day'
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      setPlacesHint(null)
      const eventsPromise = wantEvents
        ? fetchEvents({
            date: params.date,
            date_to: dayOnly ? params.date : shiftIsoDate(params.date, 30),
            city: 'Gdańsk',
            q: params.query || undefined,
            free,
            max_price: params.budget != null && params.budget > 0 ? params.budget : undefined,
            type: eventTypes.length > 0 ? eventTypes : undefined,
            audience: params.kids ? ['dzieci', 'rodziny', 'wszyscy'] : undefined,
            time_from: dayOnly ? params.from : undefined,
            time_to: dayOnly ? params.to : undefined,
            accessible: params.accessibleInfo || undefined,
            step_free: params.stepFree || undefined,
            hearing_loop: params.hearingLoop || undefined,
            accessible_toilet: params.accessibleToilet || undefined,
            sort: 'date_asc',
            limit: 500,
          })
        : Promise.resolve(null)
      const placesPromise = wantPlaces
        ? fetchAttractions({
            date: params.date,
            q: params.query || undefined,
            free,
            kind:
              attractionKinds.length > 0
                ? attractionKinds
                : params.kids
                  ? KIDS_PLACE_KINDS
                  : undefined,
            indoor: params.indoor || undefined,
            accessible: params.stepFree || undefined,
            near_lat: params.lat,
            near_lon: params.lon,
            radius_m: Math.round(params.radius * 1000),
            time_from: params.from,
            time_to: params.to,
          }).catch((err: unknown) => {
            const message = err instanceof Error ? err.message : ''
            if (/503|Brak listy miejsc|attractions\.build/i.test(message)) return 'missing' as const
            throw err
          })
        : Promise.resolve(null)

      try {
        const [eventsResponse, placesResponse] = await Promise.all([eventsPromise, placesPromise])
        if (cancelled) return
        const origin = { lat: params.lat, lon: params.lon }
        const events: FeedEvent[] = (eventsResponse?.events ?? []).map((rawEvent: ApiEvent) => {
          const event = normalizeApiEvent(rawEvent)
          const { latitude, longitude } = event.location
          return {
            ...event,
            next_date: rawEvent.next_date ?? null,
            ongoing: rawEvent.ongoing ?? false,
            date_label: rawEvent.date_label ?? null,
            distanceM:
              latitude != null && longitude != null
                ? distanceMeters(origin, { lat: latitude, lon: longitude })
                : null,
          }
        })
        if (placesResponse === 'missing') {
          setPlacesHint(
            'Lista miejsc (muzea, parki, baseny) nie jest jeszcze przygotowana — zespół może ją zbudować w Scraper Lab.',
          )
        }
        setRaw({
          events,
          places: placesResponse && placesResponse !== 'missing' ? placesResponse.attractions : [],
        })
      } catch (err) {
        if (cancelled) return
        setRaw({ events: [], places: [] })
        setError(
          err instanceof Error && /Failed to fetch|NetworkError/i.test(err.message)
            ? 'Serwer nie odpowiada. Sprawdź połączenie i odśwież stronę.'
            : 'Nie udało się pobrać propozycji. Spróbuj ponownie za chwilę.',
        )
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [debouncedKey])

  const radiusM = freeTime.radiusKm * 1000
  const { indoorOnly, stepFreeOnly, hearingLoopOnly, accessibleToiletOnly, accessibleInfoOnly } = filters
  const { events, hiddenByDistance } = useMemo(() => {
    const matching = raw.events.filter((event) => !indoorOnly || event.indoor === true)
    const tooFar = (event: FeedEvent) => event.distanceM != null && event.distanceM > radiusM
    return {
      events: matching.filter((event) => !tooFar(event)),
      hiddenByDistance: matching.filter(tooFar).length,
    }
  }, [raw.events, radiusM, indoorOnly])

  const places = useMemo(() => {
    return raw.places.filter((place) => {
      if (stepFreeOnly && !isConfirmedStepFree(place.accessibility) && place.wheelchair !== 'yes' && place.wheelchair !== 'limited') {
        return false
      }
      if (hearingLoopOnly && statusOf(place.accessibility, 'hearing_loop') !== 'available') {
        return false
      }
      if (accessibleToiletOnly && statusOf(place.accessibility, 'toilet') !== 'available') {
        return false
      }
      if (accessibleInfoOnly && !place.accessibility?.has_data && !place.accessibility_notes) {
        return false
      }
      return true
    })
  }, [raw.places, stepFreeOnly, hearingLoopOnly, accessibleToiletOnly, accessibleInfoOnly])

  return {
    events,
    places,
    loading: loading || debouncedKey !== requestKey,
    error,
    placesHint,
    hiddenByDistance,
  }
}
