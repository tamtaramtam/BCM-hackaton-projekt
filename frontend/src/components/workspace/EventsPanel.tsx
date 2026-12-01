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
  { value: 'date_asc', label: 'Najbliższe najpierw' },
  { value: 'date_desc', label: 'Najdalsze najpierw' },
]

const SOURCE_OPTIONS: Array<{ value: SourceFilter; label: string }> = [
  { value: 'all', label: 'Wszystko' },
  { value: 'events', label: 'Wydarzenia' },
  { value: 'attractions', label: 'Miejsca' },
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

function plural(count: number, one: string, few: string, many: string): string {
  if (count === 1) return one
  const lastTwo = count % 100
  const last = count % 10
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few
  return many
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
            'Lista miejsc (muzea, parki, baseny) nie jest jeszcze przygotowana. Zespół może ją zbudować w Scraper Lab.',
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
      : `${formatIsoDatePl(range.date)} – ${formatIsoDatePl(range.date_to)}`

  const metaLabel = loading
    ? 'Szukam…'
    : sourceFilter === 'attractions'
      ? `${attractions.length} ${plural(attractions.length, 'miejsce', 'miejsca', 'miejsc')} do ${mapRange.radiusKm} km`
      : sourceFilter === 'events'
        ? `${eventsTotal} ${plural(eventsTotal, 'wydarzenie', 'wydarzenia', 'wydarzeń')}`
        : `${events.length} ${plural(events.length, 'wydarzenie', 'wydarzenia', 'wydarzeń')} i ${attractions.length} ${plural(attractions.length, 'miejsce', 'miejsca', 'miejsc')} do ${mapRange.radiusKm} km`

  const eventCategories = FEED_CATEGORIES.filter((category) => category.eventTypes?.length)
  const placeCategories = FEED_CATEGORIES.filter((category) => category.attractionKinds?.length)

  function renderChip(category: (typeof FEED_CATEGORIES)[number]) {
    const on = selectedCategories.has(category.id)
    return (
      <button
        key={category.id}
        type="button"
        className={`ws-chip ${on ? 'is-active' : ''}`}
        aria-pressed={on}
        onClick={() => toggleCategory(category.id)}
      >
        {category.label}
      </button>
    )
  }

  return (
    <section className="ws-panel ws-events" aria-labelledby="events-panel-title">
      <header className="ws-panel__head">
        <div>
          <h2 id="events-panel-title">Co możesz zrobić</h2>
          <p className="ws-panel__source">{rangeLabel}</p>
        </div>
        <p className="ws-panel__meta" aria-live="polite">
          {metaLabel}
        </p>
      </header>

      {error && <p className="ws-banner ws-banner--warn">{error}</p>}
      {attractionsHint && sourceFilter !== 'events' && (
        <p className="ws-banner ws-banner--warn">{attractionsHint}</p>
      )}

      <div className="ws-filters">
        <div className="ws-day-row" role="group" aria-label="Kiedy">
          <div className="ws-segmented">
            <button
              type="button"
              className={dayMode === 'day' && selectedDay === today ? 'is-active' : ''}
              aria-pressed={dayMode === 'day' && selectedDay === today}
              onClick={() => {
                pickDay(today)
                setDayMode('day')
              }}
            >
              Dziś
            </button>
            <button
              type="button"
              className={
                dayMode === 'day' && selectedDay === shiftIsoDate(today, 1) ? 'is-active' : ''
              }
              aria-pressed={dayMode === 'day' && selectedDay === shiftIsoDate(today, 1)}
              onClick={() => {
                pickDay(shiftIsoDate(today, 1))
                setDayMode('day')
              }}
            >
              Jutro
            </button>
            <button
              type="button"
              className={dayMode === 'range30' ? 'is-active' : ''}
              aria-pressed={dayMode === 'range30'}
              onClick={() => setDayMode('range30')}
            >
              30 dni
            </button>
          </div>

          <div className="ws-day">
            <button
              type="button"
              className="icon-btn"
              disabled={selectedDay <= today}
              onClick={() => pickDay(shiftIsoDate(selectedDay, -1))}
              aria-label="Poprzedni dzień"
            >
              <span aria-hidden="true">‹</span>
            </button>
            <label>
              <span className="sr-only">Wybierz dzień</span>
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
            <button
              type="button"
              className="icon-btn"
              onClick={() => pickDay(shiftIsoDate(selectedDay, 1))}
              aria-label="Następny dzień"
            >
              <span aria-hidden="true">›</span>
            </button>
          </div>
        </div>

        <label className="ws-search">
          <span className="sr-only">Szukaj wydarzeń i miejsc</span>
          <input
            type="search"
            placeholder="Szukaj: koncert, park, Oliwa…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="ws-filter-bar">
          <div className="ws-segmented ws-segmented--small" role="group" aria-label="Pokaż">
            {SOURCE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={sourceFilter === option.value ? 'is-active' : ''}
                aria-pressed={sourceFilter === option.value}
                onClick={() => setSourceFilter(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="ws-check">
            <input
              type="checkbox"
              checked={onlyFree}
              onChange={(event) => setOnlyFree(event.target.checked)}
            />
            Za darmo
          </label>
        </div>

        <details className="ws-more">
          <summary>
            Kategorie
            {categoriesActive && (
              <span className="ws-more__count">
                {selectedCategories.size}{' '}
                {plural(selectedCategories.size, 'wybrana', 'wybrane', 'wybranych')}
              </span>
            )}
          </summary>
          <div className="ws-more__body">
            <p className="ws-more__group">Wydarzenia</p>
            <div className="ws-filter-row" role="group" aria-label="Kategorie wydarzeń">
              {eventCategories.map(renderChip)}
            </div>
            <p className="ws-more__group">Miejsca</p>
            <div className="ws-filter-row" role="group" aria-label="Kategorie miejsc">
              {placeCategories.map(renderChip)}
            </div>
            <div className="ws-more__footer">
              <button
                type="button"
                className="link-button"
                disabled={!categoriesActive}
                onClick={() => setSelectedCategories(new Set())}
              >
                Wyczyść kategorie
              </button>
              {sourceFilter !== 'attractions' && (
                <label className="ws-sort">
                  <span>Kolejność</span>
                  <select
                    value={sort}
                    onChange={(event) => setSort(event.target.value as EventsSort)}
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
        </details>
      </div>

      <div className="ws-events__list" role="list">
        {loading && feed.length === 0 && <p className="ws-empty">Szukam wydarzeń i miejsc…</p>}
        {!loading && feed.length === 0 && (
          <div className="ws-empty">
            <p>Nic nie pasuje do tych filtrów.</p>
            <p>
              Spróbuj innego dnia, wyczyść kategorie albo zwiększ zasięg na mapie w panelu
              Asystent.
            </p>
          </div>
        )}
        {feed.map((item) => {
          const active = item.id === selectedId
          if (item.kind === 'attraction') {
            const { attraction } = item
            const planned = planStopKeys?.has(`attraction:${attraction.id}`) ?? false
            const opens = attraction.date_label?.match(/\d{1,2}:\d{2}/)?.[0]
            return (
              <article
                key={item.id}
                role="listitem"
                className={`event-row event-row--place ${active ? 'is-active' : ''} ${planned ? 'is-planned' : ''}`}
              >
                <button
                  type="button"
                  className="event-row__btn"
                  onClick={() => onSelect(item.id)}
                  aria-expanded={active}
                >
                  <span className="event-row__time">
                    {opens ? (
                      <>
                        <small>od</small>
                        {opens}
                      </>
                    ) : (
                      <small>miejsce</small>
                    )}
                  </span>
                  <span className="event-row__body">
                    <span className="event-row__kind">{attraction.kind_label}</span>
                    <span className="event-row__title">{attraction.name}</span>
                    <span className="event-row__meta">
                      {attraction.date_label ?? 'Godziny: brak danych'}
                    </span>
                    <span className="event-row__meta">
                      {[attraction.address, formatDistance(attraction.distance_m)]
                        .filter(Boolean)
                        .join(', ') || 'Gdańsk'}
                    </span>
                  </span>
                  <span className="event-row__side">
                    <span className="event-row__price">{formatAttractionPrice(attraction)}</span>
                    {planned && <span className="event-row__planned">W planie</span>}
                  </span>
                </button>
              </article>
            )
          }

          const { event } = item
          const typeLabel =
            EVENT_TYPE_LABELS[event.specification.event_type] ?? event.specification.event_type
          const planned = planStopKeys?.has(`event:${event.id}`) ?? false
          const startTime = event.start_time ? String(event.start_time).slice(0, 5) : null
          return (
            <article
              key={item.id}
              role="listitem"
              className={`event-row ${active ? 'is-active' : ''} ${planned ? 'is-planned' : ''}`}
            >
              <button
                type="button"
                className="event-row__btn"
                onClick={() => onSelect(event.id)}
                aria-expanded={active}
              >
                <span className="event-row__time">
                  {startTime ?? <small>{event.all_day ? 'cały dzień' : 'bez godz.'}</small>}
                </span>
                <span className="event-row__body">
                  <span className="event-row__kind">{typeLabel}</span>
                  <span className="event-row__title">{event.title}</span>
                  <span className="event-row__meta">{formatWhen(event, range.date)}</span>
                  <span className="event-row__meta">{formatPlace(event)}</span>
                </span>
                <span className="event-row__side">
                  <span className="event-row__price">{formatPrice(event)}</span>
                  {planned && <span className="event-row__planned">W planie</span>}
                </span>
              </button>
            </article>
          )
        })}
      </div>

      {pageCount > 1 && (
        <nav className="ws-pager" aria-label="Strony listy">
          <button
            type="button"
            className="ws-pager__btn"
            disabled={loading || safePage <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Poprzednia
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
                aria-label={`Strona ${number}`}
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
            Następna
          </button>
        </nav>
      )}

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
