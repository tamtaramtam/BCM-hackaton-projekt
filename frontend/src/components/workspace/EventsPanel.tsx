import { useMemo, useState } from 'react'
import type { Event, EventType } from '../../types/event'
import { EVENT_TYPE_LABELS } from '../../types/eventLabels'

type EventsPanelProps = {
  events: Event[]
  selectedId: string | null
  onSelect: (id: string) => void
}

function formatPrice(event: Event): string {
  if (event.price.is_free) return 'Wstęp wolny'
  if (event.price.missing || event.price.amount_min == null) return 'Cena: brak danych'
  if (
    event.price.amount_max != null &&
    event.price.amount_max !== event.price.amount_min
  ) {
    return `${event.price.amount_min}–${event.price.amount_max} zł`
  }
  return `${event.price.amount_min} zł`
}

const TYPE_FILTERS: Array<EventType | 'all'> = [
  'all',
  'koncert',
  'spotkanie',
  'warsztat',
  'spacer',
  'sport',
  'wystawa',
]

export function EventsPanel({ events, selectedId, onSelect }: EventsPanelProps) {
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<EventType | 'all'>('all')
  const [onlyFree, setOnlyFree] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return events.filter((event) => {
      if (typeFilter !== 'all' && event.specification.event_type !== typeFilter) return false
      if (onlyFree && !event.price.is_free) return false
      if (!q) return true
      const haystack = [
        event.title,
        event.description ?? '',
        event.location.district ?? '',
        event.location.name ?? '',
        event.organizer ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [events, query, typeFilter, onlyFree])

  return (
    <section className="ws-panel ws-events" aria-labelledby="events-panel-title">
      <header className="ws-panel__head">
        <h2 id="events-panel-title">Wydarzenia</h2>
        <p className="ws-panel__meta">{filtered.length} z {events.length}</p>
      </header>

      <div className="ws-filters">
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

        <label className="ws-check">
          <input
            type="checkbox"
            checked={onlyFree}
            onChange={(event) => setOnlyFree(event.target.checked)}
          />
          Tylko wstęp wolny
        </label>
      </div>

      <div className="ws-events__grid" role="list">
        {filtered.length === 0 && (
          <p className="ws-empty">Brak wydarzeń dla tych filtrów.</p>
        )}
        {filtered.map((event) => {
          const active = event.id === selectedId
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
                aria-pressed={active}
              >
                <p className="event-card__type">
                  {EVENT_TYPE_LABELS[event.specification.event_type]}
                </p>
                <h3>{event.title}</h3>
                <p className="event-card__meta">
                  {event.start_date ?? 'brak daty'}
                  {event.start_time ? ` · ${event.start_time}` : ''}
                </p>
                <p className="event-card__meta">
                  {event.location.district ?? event.location.name ?? 'brak miejsca'}
                </p>
                <p className="event-card__price">{formatPrice(event)}</p>
              </button>
            </article>
          )
        })}
      </div>
    </section>
  )
}
