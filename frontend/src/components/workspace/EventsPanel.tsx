import { useEffect, useMemo, useState } from 'react'
import {
  clampIsoDateFromToday,
  fetchEvents,
  formatIsoDatePl,
  normalizeApiEvent,
  shiftIsoDate,
  toLocalIsoDate,
  type EventsSort,
} from '../../api'
import type { Event, EventType } from '../../types/event'
import { EVENT_TYPE_LABELS } from '../../types/eventLabels'
import type { SearchArea } from '../../types/user'
import { EventDetailSheet } from './EventDetailSheet'
import { formatPlace, formatPrice, formatWhen } from './eventFormat'

type EventsPanelProps = {
  selectedId: string | null
  onSelect: (id: string | null) => void
  searchArea: SearchArea
  includePaidEvents: boolean
  onEventsChange: (events: Event[]) => void
  pageSize?: number
}

type DayMode = 'day' | 'range30'

const TYPE_FILTERS: Array<EventType | 'all'> = [
  'all',
  'koncert',
  'spotkanie',
  'warsztat',
  'spacer',
  'sport',
  'wystawa',
]

const SORT_OPTIONS: Array<{ value: EventsSort; label: string }> = [
  { value: 'date_asc', label: 'Data ↑ najpierw wcześniejsze' },
  { value: 'date_desc', label: 'Data ↓ najpierw późniejsze' },
]

const PAGE_SIZE_DEFAULT = 12

export function EventsPanel({
  selectedId,
  onSelect,
  searchArea,
  includePaidEvents,
  onEventsChange,
  pageSize = PAGE_SIZE_DEFAULT,
}: EventsPanelProps) {
  const today = useMemo(() => toLocalIsoDate(), [])
  const [selectedDay, setSelectedDay] = useState(today)
  const [dayMode, setDayMode] = useState<DayMode>('day')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<EventType | 'all'>('all')
  const [onlyFree, setOnlyFree] = useState(false)
  const [sort, setSort] = useState<EventsSort>('date_asc')
  const [page, setPage] = useState(1)

  const [events, setEvents] = useState<Event[]>([])
  const [queryArea, setQueryArea] = useState(searchArea)
  const [total, setTotal] = useState(0)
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

  useEffect(() => {
    const timer = window.setTimeout(() => setQueryArea(searchArea), 300)
    return () => window.clearTimeout(timer)
  }, [searchArea])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    setPage(1)
  }, [
    debouncedQuery,
    typeFilter,
    onlyFree,
    sort,
    selectedDay,
    dayMode,
    queryArea.latitude,
    queryArea.longitude,
    queryArea.radius_km,
    includePaidEvents,
  ])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const response = await fetchEvents({
          ...range,
          city: 'Gdańsk',
          limit: pageSize,
          offset: (page - 1) * pageSize,
          q: debouncedQuery || undefined,
          free: onlyFree || !includePaidEvents || undefined,
          latitude:
            queryArea.latitude !== null && queryArea.longitude !== null
              ? queryArea.latitude
              : undefined,
          longitude:
            queryArea.latitude !== null && queryArea.longitude !== null
              ? queryArea.longitude
              : undefined,
          radius_km:
            queryArea.latitude !== null && queryArea.longitude !== null
              ? queryArea.radius_km
              : undefined,
          type: typeFilter === 'all' ? undefined : [typeFilter],
          sort,
        })
        if (cancelled) return
        const normalizedEvents = response.events.map(normalizeApiEvent)
        setEvents(normalizedEvents)
        onEventsChange(normalizedEvents)
        setTotal(response.total)
      } catch (err) {
        if (cancelled) return
        setEvents([])
        onEventsChange([])
        setTotal(0)
        setError(err instanceof Error ? err.message : 'Nie udało się pobrać wydarzeń')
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
    page,
    pageSize,
    debouncedQuery,
    typeFilter,
    onlyFree,
    sort,
    queryArea.latitude,
    queryArea.longitude,
    queryArea.radius_km,
    includePaidEvents,
    onEventsChange,
  ])

  const openEvent = useMemo(
    () => (selectedId ? events.find((event) => event.id === selectedId) ?? null : null),
    [events, selectedId],
  )

  useEffect(() => {
    if (!loading && selectedId && !openEvent) onSelect(null)
  }, [loading, selectedId, openEvent, onSelect])

  const pageCount = Math.max(1, Math.ceil(total / pageSize) || 1)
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

  return (
    <section className="ws-panel ws-events" aria-labelledby="events-panel-title">
      <header className="ws-panel__head">
        <div>
          <h2 id="events-panel-title">Wydarzenia</h2>
          <p className="ws-panel__source">{rangeLabel}</p>
        </div>
        <p className="ws-panel__meta">
          {loading ? '…' : `${events.length} / ${total}`}
        </p>
      </header>

      {error && <p className="ws-banner ws-banner--warn">{error}</p>}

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
          <span className="sr-only">Szukaj wydarzeń</span>
          <input
            type="search"
            placeholder="Szukaj: tytuł, dzielnica…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="ws-filter-row" role="group" aria-label="Filtr typu">
          {TYPE_FILTERS.map((type) => (
            <button
              key={type}
              type="button"
              className={`ws-chip ${typeFilter === type ? 'is-active' : ''}`}
              onClick={() => setTypeFilter(type)}
            >
              {type === 'all' ? 'Wszystkie' : EVENT_TYPE_LABELS[type]}
            </button>
          ))}
        </div>

        <div className="ws-filter-tools">
          <label className="ws-check">
            <input
              type="checkbox"
              checked={onlyFree}
              onChange={(event) => setOnlyFree(event.target.checked)}
            />
            Tylko wstęp wolny
          </label>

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
        </div>
      </div>

      <div className="ws-events__grid" role="list">
        {loading && events.length === 0 && (
          <p className="ws-empty">Ładuję wydarzenia z bazy…</p>
        )}
        {!loading && events.length === 0 && (
          <p className="ws-empty">Brak wydarzeń dla tych filtrów.</p>
        )}
        {events.map((event) => {
          const active = event.id === selectedId
          const typeLabel =
            EVENT_TYPE_LABELS[event.specification.event_type] ?? event.specification.event_type
          return (
            <article
              key={event.id}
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

      <nav className="ws-pager" aria-label="Strony wydarzeń">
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
        />
      )}
    </section>
  )
}
