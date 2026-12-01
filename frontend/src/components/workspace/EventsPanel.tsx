import { useEffect, useMemo, useState } from 'react'
import {
  clampIsoDateFromToday,
  fetchAttractions,
  fetchEvents,
  formatIsoDatePl,
  normalizeApiEvent,
  shiftIsoDate,
  toLocalIsoDate,
  type Attraction,
  type EventsSort,
} from '../../api'
import type { Event } from '../../types/event'
import { EVENT_TYPE_LABELS } from '../../types/eventLabels'
import { FEED_CATEGORIES, resolveCategoryFilters } from '../../types/feedCategories'
import type { PlanStop } from '../../types/dayPlan'
import type { MapRange } from '../../types/mapRange'
import { planStopFromAttraction, planStopFromEvent } from '../../lib/planStops'
import { AttractionDetailSheet } from './AttractionDetailSheet'
import { EventDetailSheet } from './EventDetailSheet'
import { formatPlace, formatPrice, formatWhen } from './eventFormat'

type EventsPanelProps = {
  selectedId: string | null
  onSelect: (id: string | null) => void
  mapRange: MapRange
  planStopKeys?: Set<string>
  onAddToPlan?: (stop: PlanStop) => void
  pageSize?: number
}

type DayMode = 'day' | 'range30'
type SourceFilter = 'all' | 'events' | 'attractions'

type FeedItem =
  | { kind: 'event'; id: string; event: Event }
  | { kind: 'attraction'; id: string; attraction: Attraction }

const SORT_OPTIONS: Array<{ value: EventsSort; label: string }> = [
  { value: 'date_asc', label: 'Data ↑ najpierw wcześniejsze' },
  { value: 'date_desc', label: 'Data ↓ najpierw późniejsze' },
]

const SOURCE_OPTIONS: Array<{ value: SourceFilter; label: string }> = [
  { value: 'all', label: 'Wszystkie' },
  { value: 'events', label: 'Wydarzenia' },
  { value: 'attractions', label: 'Atrakcje' },
]

const PAGE_SIZE_DEFAULT = 12

function attractionId(attraction: Attraction): string {
  return `attraction:${attraction.id}`
}

function formatAttractionPrice(attraction: Attraction): string {
  if (attraction.is_free === true) return 'Wstęp wolny'
  if (attraction.is_free === false) return 'Płatne'
  return 'Cena: brak danych'
}

function formatDistance(meters: number | null | undefined): string | null {
  if (meters == null || Number.isNaN(meters)) return null
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`
}

export function EventsPanel({
  selectedId,
  onSelect,
  mapRange,
  planStopKeys,
  onAddToPlan,
  pageSize = PAGE_SIZE_DEFAULT,
}: EventsPanelProps) {
  const today = useMemo(() => toLocalIsoDate(), [])
  const [selectedDay, setSelectedDay] = useState(today)
  const [dayMode, setDayMode] = useState<DayMode>('day')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [debouncedRange, setDebouncedRange] = useState(mapRange)
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    () => new Set(),
  )
  const [onlyFree, setOnlyFree] = useState(false)
  const [sort, setSort] = useState<EventsSort>('date_asc')
  const [page, setPage] = useState(1)

  const categoryKey = useMemo(
    () => [...selectedCategories].sort().join(','),
    [selectedCategories],
  )
  const { eventTypes, attractionKinds } = useMemo(
    () => resolveCategoryFilters(selectedCategories),
    [selectedCategories],
  )

  function toggleCategory(id: string) {
    setSelectedCategories((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const [events, setEvents] = useState<Event[]>([])
  const [eventsTotal, setEventsTotal] = useState(0)
  const [attractions, setAttractions] = useState<Attraction[]>([])
  const [attractionsHint, setAttractionsHint] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  function pickDay(next: string) {
    setSelectedDay(clampIsoDateFromToday(next, today))
  }

  const range = useMemo(() => {
    const from = clampIsoDateFromToday(selectedDay, today)
    if (dayMode === 'range30') {
      return { date: from, date_to: shiftIsoDate(from, 30) }
    }
    return { date: from, date_to: from }
  }, [dayMode, selectedDay, today])

  const categoriesActive = selectedCategories.size > 0
  const wantEvents =
    sourceFilter !== 'attractions' && (!categoriesActive || eventTypes.length > 0)
  const wantAttractions =
    sourceFilter !== 'events' && (!categoriesActive || attractionKinds.length > 0)
  /** Przy „Wszystkie” / „Atrakcje” łączymy listy lokalnie i paginujemy po stronie klienta. */
  const clientPaged = sourceFilter !== 'events'

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedRange(mapRange), 250)
    return () => window.clearTimeout(timer)
  }, [mapRange])

  useEffect(() => {
    setPage(1)
  }, [
    debouncedQuery,
    categoryKey,
    onlyFree,
    sort,
    selectedDay,
    dayMode,
    sourceFilter,
    debouncedRange.lat,
    debouncedRange.lon,
    debouncedRange.radiusKm,
  ])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      setAttractionsHint(null)

      const eventPromise = wantEvents
        ? fetchEvents({
            ...range,
            city: 'Gdańsk',
            // „Wszystkie”: bierzemy duży chunk i paginujemy razem z atrakcjami
            limit: clientPaged ? 500 : pageSize,
            offset: clientPaged ? 0 : (page - 1) * pageSize,
            q: debouncedQuery || undefined,
            free: onlyFree || undefined,
            type: eventTypes.length > 0 ? eventTypes : undefined,
            sort,
          })
        : Promise.resolve(null)

      const attractionPromise = wantAttractions
        ? fetchAttractions({
            date: range.date,
            q: debouncedQuery || undefined,
            free: onlyFree || undefined,
            kind: attractionKinds.length > 0 ? attractionKinds : undefined,
            near_lat: debouncedRange.lat,
            near_lon: debouncedRange.lon,
            radius_m: Math.max(100, Math.round(debouncedRange.radiusKm * 1000)),
          }).catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Błąd atrakcji'
            if (/503|Brak listy miejsc|attractions\.build/i.test(message)) {
              return { missing: true as const, message }
            }
            throw err
          })
        : Promise.resolve(null)

      try {
        const [eventResponse, attractionResponse] = await Promise.all([
          eventPromise,
          attractionPromise,
        ])
        if (cancelled) return

        if (eventResponse) {
          setEvents(eventResponse.events.map(normalizeApiEvent))
          setEventsTotal(eventResponse.total)
        } else {
          setEvents([])
          setEventsTotal(0)
        }

        if (attractionResponse && 'missing' in attractionResponse) {
          setAttractions([])
          setAttractionsHint(
            'Brak pliku atrakcji OSM — zbuduj dane w Scraper Lab albo POST /api/attractions/build.',
          )
        } else if (attractionResponse) {
          setAttractions(attractionResponse.attractions)
        } else {
          setAttractions([])
        }
      } catch (err) {
        if (cancelled) return
        setEvents([])
        setEventsTotal(0)
        setAttractions([])
        setError(err instanceof Error ? err.message : 'Nie udało się pobrać danych')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [
    range,
    // page tylko przy serwerowej paginacji wydarzeń
    clientPaged ? 0 : page,
    pageSize,
    debouncedQuery,
    categoryKey,
    eventTypes,
    attractionKinds,
    onlyFree,
    sort,
    sourceFilter,
    wantEvents,
    wantAttractions,
    clientPaged,
    debouncedRange.lat,
    debouncedRange.lon,
    debouncedRange.radiusKm,
  ])

  const attractionItems = useMemo<FeedItem[]>(
    () =>
      attractions.map((attraction) => ({
        kind: 'attraction' as const,
        id: attractionId(attraction),
        attraction,
      })),
    [attractions],
  )

  const eventItems = useMemo<FeedItem[]>(
    () =>
      events.map((event) => ({
        kind: 'event' as const,
        id: event.id,
        event,
      })),
    [events],
  )

  const combinedItems = useMemo(() => {
    if (sourceFilter === 'attractions') return attractionItems
    if (sourceFilter === 'events') return eventItems
    // najpierw wydarzenia (czasowe), potem stałe atrakcje OSM
    return [...eventItems, ...attractionItems]
  }, [sourceFilter, eventItems, attractionItems])

  const feed = useMemo(() => {
    if (!clientPaged) return eventItems
    const start = (page - 1) * pageSize
    return combinedItems.slice(start, start + pageSize)
  }, [clientPaged, eventItems, combinedItems, page, pageSize])

  const openEvent = useMemo(() => {
    if (!selectedId || selectedId.startsWith('attraction:')) return null
    return events.find((event) => event.id === selectedId) ?? null
  }, [events, selectedId])

  const openAttraction = useMemo(() => {
    if (!selectedId?.startsWith('attraction:')) return null
    const id = selectedId.slice('attraction:'.length)
    return attractions.find((attraction) => attraction.id === id) ?? null
  }, [attractions, selectedId])

  useEffect(() => {
    if (!loading && selectedId && !openEvent && !openAttraction) onSelect(null)
  }, [loading, selectedId, openEvent, openAttraction, onSelect])

  const listTotal = clientPaged
    ? combinedItems.length
    : eventsTotal
  const pageCount = Math.max(1, Math.ceil(listTotal / pageSize) || 1)
  const safePage = Math.min(page, pageCount)

  useEffect(() => {
    if (page > pageCount) setPage(pageCount)
  }, [page, pageCount])

  const pageButtons = useMemo(() => {
    const maxButtons = 5
    let start = Math.max(1, safePage - Math.floor(maxButtons / 2))
    const end = Math.min(pageCount, start + maxButtons - 1)
    start = Math.max(1, end - maxButtons + 1)
    return Array.from({ length: end - start + 1 }, (_, index) => start + index)
  }, [safePage, pageCount])

  const rangeLabel =
    dayMode === 'day'
      ? formatIsoDatePl(selectedDay)
      : `${formatIsoDatePl(range.date)} → ${range.date_to}`

  const metaLabel = loading
    ? '…'
    : sourceFilter === 'attractions'
      ? `${feed.length} / ${attractions.length} atrakcji`
      : sourceFilter === 'events'
        ? `${events.length} / ${eventsTotal}`
        : `${feed.length} / ${listTotal} (wydarzenia ${events.length} · atrakcje ${attractions.length} ≤ ${mapRange.radiusKm} km)`

  return (
    <section className="ws-panel ws-events" aria-labelledby="events-panel-title">
      <header className="ws-panel__head">
        <div>
          <h2 id="events-panel-title">Wydarzenia i atrakcje</h2>
          <p className="ws-panel__source">{rangeLabel}</p>
        </div>
        <p className="ws-panel__meta">{metaLabel}</p>
      </header>

      {error && <p className="ws-banner ws-banner--warn">{error}</p>}
      {attractionsHint && sourceFilter !== 'events' && (
        <p className="ws-banner ws-banner--warn">{attractionsHint}</p>
      )}

      <div className="ws-filters">
        <div className="ws-day-row">
          <label className="ws-day">
            <span>Dzień</span>
            <input
              type="date"
              min={today}
              value={selectedDay < today ? today : selectedDay}
              onChange={(event) => {
                pickDay(event.target.value || today)
                setDayMode('day')
              }}
            />
          </label>

          <div className="ws-filter-row" role="group" aria-label="Szybki wybór dnia">
            <button
              type="button"
              className={`ws-chip ${dayMode === 'day' && selectedDay === today ? 'is-active' : ''}`}
              onClick={() => {
                pickDay(today)
                setDayMode('day')
              }}
            >
              Dziś
            </button>
            <button
              type="button"
              className={`ws-chip ${dayMode === 'day' && selectedDay === shiftIsoDate(today, 1) ? 'is-active' : ''}`}
              onClick={() => {
                pickDay(shiftIsoDate(today, 1))
                setDayMode('day')
              }}
            >
              Jutro
            </button>
            <button
              type="button"
              className="ws-chip"
              disabled={selectedDay <= today}
              onClick={() => pickDay(shiftIsoDate(selectedDay, -1))}
              aria-label="Poprzedni dzień"
            >
              ←
            </button>
            <button
              type="button"
              className="ws-chip"
              onClick={() => pickDay(shiftIsoDate(selectedDay, 1))}
              aria-label="Następny dzień"
            >
              →
            </button>
            <button
              type="button"
              className={`ws-chip ${dayMode === 'range30' ? 'is-active' : ''}`}
              onClick={() => setDayMode('range30')}
            >
              30 dni
            </button>
          </div>
        </div>

        <label className="ws-search">
          <span className="sr-only">Szukaj wydarzeń i atrakcji</span>
          <input
            type="search"
            placeholder="Szukaj: tytuł, park, dzielnica…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="ws-filter-row" role="group" aria-label="Źródło">
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`ws-chip ${sourceFilter === option.value ? 'is-active' : ''}`}
              onClick={() => setSourceFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="ws-filter-row ws-filter-row--wrap" role="group" aria-label="Kategorie">
          <button
            type="button"
            className={`ws-chip ${!categoriesActive ? 'is-active' : ''}`}
            onClick={() => setSelectedCategories(new Set())}
          >
            Wszystkie kategorie
          </button>
          {FEED_CATEGORIES.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`ws-chip ${selectedCategories.has(category.id) ? 'is-active' : ''}`}
              aria-pressed={selectedCategories.has(category.id)}
              onClick={() => toggleCategory(category.id)}
            >
              {category.label}
            </button>
          ))}
        </div>
        <p className="ws-filter-hint">
          {FEED_CATEGORIES.length} kategorii — zaznacz ile chcesz (np. Parki + Muzea + Koncerty).
        </p>

        <div className="ws-filter-tools">
          <label className="ws-check">
            <input
              type="checkbox"
              checked={onlyFree}
              onChange={(event) => setOnlyFree(event.target.checked)}
            />
            Tylko wstęp wolny
          </label>

          {sourceFilter !== 'attractions' && (
            <label className="ws-sort">
              <span>Sortuj</span>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as EventsSort)}
                aria-label="Sortowanie po dacie"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <div className="ws-events__grid" role="list">
        {loading && feed.length === 0 && (
          <p className="ws-empty">Ładuję wydarzenia i atrakcje…</p>
        )}
        {!loading && feed.length === 0 && (
          <p className="ws-empty">Brak pozycji dla tych filtrów.</p>
        )}
        {feed.map((item) => {
          const active = item.id === selectedId
          if (item.kind === 'attraction') {
            const { attraction } = item
            return (
              <article
                key={item.id}
                role="listitem"
                className={`event-card event-card--attraction ${active ? 'is-active' : ''}`}
              >
                <button
                  type="button"
                  className="event-card__btn"
                  onClick={() => onSelect(item.id)}
                  aria-expanded={active}
                >
                  <div className="event-card__top">
                    <p className="event-card__type">{attraction.kind_label}</p>
                    <p className="event-card__price">{formatAttractionPrice(attraction)}</p>
                  </div>
                  <h3>{attraction.name}</h3>
                  <p className="event-card__meta">
                    {[
                      formatDistance(attraction.distance_m),
                      attraction.date_label ?? 'Stałe miejsce · OSM',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="event-card__meta">{attraction.address ?? 'Gdańsk'}</p>
                </button>
              </article>
            )
          }

          const { event } = item
          const typeLabel =
            EVENT_TYPE_LABELS[event.specification.event_type] ?? event.specification.event_type
          return (
            <article
              key={item.id}
              role="listitem"
              className={`event-card ${active ? 'is-active' : ''}`}
            >
              <button
                type="button"
                className="event-card__btn"
                onClick={() => onSelect(event.id)}
                aria-expanded={active}
              >
                <div className="event-card__top">
                  <p className="event-card__type">{typeLabel}</p>
                  <p className="event-card__price">{formatPrice(event)}</p>
                </div>
                <h3>{event.title}</h3>
                <p className="event-card__meta">{formatWhen(event, range.date)}</p>
                <p className="event-card__meta">{formatPlace(event)}</p>
              </button>
            </article>
          )
        })}
      </div>

      <nav className="ws-pager" aria-label="Strony">
        <button
          type="button"
          className="ws-pager__btn"
          disabled={loading || safePage <= 1}
          onClick={() => setPage((current) => Math.max(1, current - 1))}
        >
          ← Poprzednia
        </button>
        <div className="ws-pager__pages">
          {pageButtons.map((number) => (
            <button
              key={number}
              type="button"
              className={`ws-pager__page ${number === safePage ? 'is-active' : ''}`}
              disabled={loading}
              onClick={() => setPage(number)}
              aria-current={number === safePage ? 'page' : undefined}
            >
              {number}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ws-pager__btn"
          disabled={loading || safePage >= pageCount}
          onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
        >
          Następna →
        </button>
        <p className="ws-pager__meta">
          strona {safePage} / {pageCount}
        </p>
      </nav>

      {openEvent && (
        <EventDetailSheet
          event={openEvent}
          focusDate={range.date}
          onClose={() => onSelect(null)}
          inPlan={planStopKeys?.has(`event:${openEvent.id}`) ?? false}
          onAddToPlan={
            onAddToPlan
              ? (event) => {
                  const stop = planStopFromEvent(event, range.date)
                  if (!stop) return
                  onAddToPlan(stop)
                }
              : undefined
          }
        />
      )}
      {openAttraction && (
        <AttractionDetailSheet
          attraction={openAttraction}
          onClose={() => onSelect(null)}
          inPlan={planStopKeys?.has(`attraction:${openAttraction.id}`) ?? false}
          onAddToPlan={
            onAddToPlan
              ? (attraction) => onAddToPlan(planStopFromAttraction(attraction))
              : undefined
          }
        />
      )}
    </section>
  )
}
