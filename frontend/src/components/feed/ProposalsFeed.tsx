import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { Attraction } from '../../api'
import { formatDistance } from '../../lib/geo'
import { isFlexibleEvent, planStopFromAttraction, planStopFromEvent } from '../../lib/planStops'
import { countLabel, dateLong, dateShort, plural } from '../../lib/text'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useSegIndicator } from '../../lib/useSegIndicator'
import { StartField } from '../context/ContextFields'
import { EVENT_TYPE_LABELS } from '../../types/eventLabels'
import { FEED_CATEGORIES } from '../../types/feedCategories'
import { asReservationInfo } from '../../types/reservation'
import { AttractionDetailSheet } from './AttractionDetailSheet'
import { EventDetailSheet } from './EventDetailSheet'
import { formatPlace, formatPrice } from './eventFormat'
import { FeedMap, type FeedMapPoint } from './FeedMap'
import { FeedRow } from './FeedRow'
import { useFeedData, type FeedEvent, type FeedFilters, type SourceFilter } from './useFeedData'

const SOURCE_OPTIONS: Array<{ value: SourceFilter; label: string }> = [
  { value: 'all', label: 'Wszystko' },
  { value: 'events', label: 'Wydarzenia' },
  { value: 'attractions', label: 'Miejsca' },
]

const RADIUS_OPTIONS = [1, 2, 5, 10, 25, 50]
const MAX_RADIUS_KM = RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1]

const BUDGETS: Array<{ value: string; label: string }> = [
  { value: 'none', label: 'bez limitu' },
  { value: '0', label: 'tylko za darmo' },
  { value: '20', label: 'do 20 zł' },
  { value: '50', label: 'do 50 zł' },
  { value: '100', label: 'do 100 zł' },
]

const LIMITS = { timed: 9, flexible: 6, unknown: 3, places: 6, day: 6 }

function attractionPrice(attraction: Attraction): string {
  if (attraction.is_free === true) return 'Wstęp wolny'
  if (attraction.is_free === false) return 'Płatne'
  return 'Cena: brak danych'
}

/** Godzina zamknięcia z przedziałów OSM na ten dzień (np. ["10:00–18:00"]). */
function closingTime(attraction: Attraction): string | null {
  const ranges = Array.isArray(attraction.open_today) ? attraction.open_today : []
  const last = ranges[ranges.length - 1]
  const times = last?.match(/\d{1,2}:\d{2}/g)
  return times && times.length > 1 ? times[times.length - 1] : null
}

function eventTime(event: FeedEvent): string | null {
  return event.start_time ? String(event.start_time).slice(0, 5) : null
}

function sortByTime(a: FeedEvent, b: FeedEvent): number {
  return (eventTime(a) ?? '99').localeCompare(eventTime(b) ?? '99') || a.title.localeCompare(b.title, 'pl')
}

type SectionProps = {
  id: string
  title: string
  hint?: string
  variant?: 'event' | 'place'
  total: number
  limit: number
  expanded: boolean
  onExpand: () => void
  children: ReactNode
}

function FeedSection({ id, title, hint, variant = 'event', total, limit, expanded, onExpand, children }: SectionProps) {
  if (total === 0) return null
  return (
    <section className={`feed-section feed-section--${variant}`} aria-labelledby={id}>
      <header className="feed-section__head">
        <h3 id={id}>{title}</h3>
        <span className="feed-section__count">{total}</span>
      </header>
      {hint && <p className="feed-section__hint">{hint}</p>}
      <ul className="feed-section__grid">{children}</ul>
      {!expanded && total > limit && (
        <button type="button" className="feed-section__more" onClick={onExpand}>
          Pokaż wszystkie ({total})
        </button>
      )}
    </section>
  )
}

export function ProposalsFeed() {
  // Na komputerze „ruszam z” stoi przy odległości (na telefonie jest w arkuszu „Twój wolny czas”).
  const isDesktop = useMediaQuery('(min-width: 1100px)')
  const viewSeg = useSegIndicator<HTMLDivElement>()
  const sourceSeg = useSegIndicator<HTMLDivElement>()
  const rangeSeg = useSegIndicator<HTMLDivElement>()
  // Jeden otwarty panel filtrów naraz: kliknięcie innego podmienia zawartość pod przyciskami.
  const [openPanel, setOpenPanel] = useState<'events' | 'places' | 'a11y' | null>(null)
  const togglePanel = (panel: 'events' | 'places' | 'a11y') =>
    setOpenPanel((current) => (current === panel ? null : panel))
  const { freeTime, setFreeTime, planStopKeys, actions } = useDayPlanner()
  const [filters, setFilters] = useState<FeedFilters>({
    query: '',
    source: 'all',
    categories: new Set(),
    onlyFree: false,
    indoorOnly: false,
    stepFreeOnly: false,
    hearingLoopOnly: false,
    accessibleToiletOnly: false,
    accessibleInfoOnly: false,
    range: 'day',
  })
  const [view, setView] = useState<'list' | 'map'>('list')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const data = useFeedData(freeTime, filters)
  const closeSheet = useCallback(() => setSelectedId(null), [])

  function patchFilters(patch: Partial<FeedFilters>) {
    setFilters((current) => ({ ...current, ...patch }))
    setExpanded(new Set())
  }

  function toggleCategory(id: string) {
    const next = new Set(filters.categories)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    patchFilters({ categories: next })
  }

  const planDate = freeTime.date
  const budgetValue = freeTime.budget == null ? 'none' : String(freeTime.budget)
  const budgetOptions = BUDGETS.some((option) => option.value === budgetValue)
    ? BUDGETS
    : [...BUDGETS, { value: budgetValue, label: `do ${budgetValue} zł` }]
  const sections = useMemo(() => {
    const timed: FeedEvent[] = []
    const flexible: FeedEvent[] = []
    const unknown: FeedEvent[] = []
    for (const event of data.events) {
      if (isFlexibleEvent(event)) flexible.push(event)
      else if (eventTime(event)) timed.push(event)
      else unknown.push(event)
    }
    timed.sort(sortByTime)
    flexible.sort((a, b) => (a.distanceM ?? 1e9) - (b.distanceM ?? 1e9))
    const byDay = new Map<string, FeedEvent[]>()
    for (const event of [...data.events].sort(sortByTime)) {
      const day = event.next_date ?? event.matching_dates?.[0] ?? planDate
      byDay.set(day, [...(byDay.get(day) ?? []), event])
    }
    const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))
    return { timed, flexible, unknown, days }
  }, [data.events, planDate])

  const openEvent =
    selectedId && !selectedId.startsWith('attraction:')
      ? data.events.find((event) => event.id === selectedId) ?? null
      : null
  const openPlace = selectedId?.startsWith('attraction:')
    ? data.places.find((place) => `attraction:${place.id}` === selectedId) ?? null
    : null

  function renderEvent(event: FeedEvent, options: { showDate?: boolean } = {}) {
    const time = eventTime(event)
    const flexible = isFlexibleEvent(event)
    const stop = planStopFromEvent(event)
    const eventDay = event.next_date ?? event.matching_dates?.[0] ?? freeTime.date
    const otherDay = filters.range === 'next30' && eventDay !== freeTime.date
    const end = event.end_time ? String(event.end_time).slice(0, 5) : null

    let timeCell: ReactNode
    if (options.showDate) {
      timeCell = (
        <>
          {time ?? <small>{flexible ? 'cały dzień' : 'godz. ?'}</small>}
        </>
      )
    } else if (flexible) {
      timeCell = <small>{end ? `do ${end}` : 'cały dzień'}</small>
    } else {
      timeCell = time ?? <small>godz. ?</small>
    }

    return (
      <FeedRow
        key={event.id}
        itemKey={`event:${event.id}`}
        variant="event"
        time={timeCell}
        kind={EVENT_TYPE_LABELS[event.specification.event_type] ?? event.specification.event_type}
        title={event.title}
        meta={[
          formatPlace(event),
          flexible && event.date_label ? event.date_label : null,
          !flexible && time && end ? `${time}–${end}` : null,
        ]}
        price={formatPrice(event)}
        distance={formatDistance(event.distanceM)}
        imageUrl={event.image_url}
        accessibility={event.accessibility}
        accessibilityNotes={event.accessibility_notes}
        reservation={event.reservation}
        sourceName={event.source_name}
        active={selectedId === event.id}
        planned={planStopKeys.has(`event:${event.id}`)}
        addLabel={otherDay ? `Zaplanuj na ${dateShort(eventDay)}` : undefined}
        addDisabledReason={stop ? null : 'brak lokalizacji, więc nie zaplanuję dojazdu'}
        onOpen={() => setSelectedId(event.id)}
        onAdd={() => {
          if (stop) actions.addStop(stop, otherDay ? { date: eventDay } : undefined)
        }}
        onRemove={() => actions.removeStop(`event:${event.id}`)}
      />
    )
  }

  function renderPlace(place: Attraction) {
    const closes = closingTime(place)
    return (
      <FeedRow
        key={place.id}
        itemKey={`attraction:${place.id}`}
        variant="place"
        time={<small>{closes ? `do ${closes}` : 'godz. ?'}</small>}
        kind={place.kind_label}
        title={place.name}
        meta={[place.address ?? null, place.date_label ?? 'Godziny otwarcia: brak danych']}
        price={attractionPrice(place)}
        distance={formatDistance(place.distance_m)}
        accessibility={place.accessibility}
        accessibilityNotes={place.accessibility_notes}
        reservation={asReservationInfo(place.reservation)}
        sourceName={place.source_name || 'OpenStreetMap'}
        active={selectedId === `attraction:${place.id}`}
        planned={planStopKeys.has(`attraction:${place.id}`)}
        onOpen={() => setSelectedId(`attraction:${place.id}`)}
        onAdd={() => actions.addStop(planStopFromAttraction(place))}
        onRemove={() => actions.removeStop(`attraction:${place.id}`)}
      />
    )
  }

  const isOpen = (id: string) => expanded.has(id)
  const expand = (id: string) => setExpanded((current) => new Set(current).add(id))
  const limited = <T,>(id: string, rows: T[], limit: number) => (isOpen(id) ? rows : rows.slice(0, limit))

  const total = data.events.length + data.places.length
  const categoriesActive = filters.categories.size > 0
  const eventCategories = FEED_CATEGORIES.filter((category) => category.eventTypes?.length)
  const eventCategoriesActive = eventCategories.filter((category) => filters.categories.has(category.id)).length
  const placeCategories = FEED_CATEGORIES.filter((category) => category.attractionKinds?.length)
  const placeCategoriesActive = placeCategories.filter((category) => filters.categories.has(category.id)).length
  const barrierFiltersCount =
    Number(Boolean(filters.hearingLoopOnly)) +
    Number(Boolean(filters.accessibleToiletOnly)) +
    Number(Boolean(filters.accessibleInfoOnly))
  const filtersActive =
    filters.query !== '' ||
    filters.source !== 'all' ||
    categoriesActive ||
    filters.onlyFree ||
    filters.indoorOnly ||
    Boolean(filters.stepFreeOnly) ||
    barrierFiltersCount > 0 ||
    filters.range !== 'day'

  const mapPoints = useMemo<FeedMapPoint[]>(() => {
    const points: FeedMapPoint[] = []
    for (const event of data.events) {
      const { latitude, longitude } = event.location
      if (latitude == null || longitude == null) continue
      points.push({ id: event.id, lat: latitude, lon: longitude, label: event.title, variant: 'event' })
    }
    for (const place of data.places) {
      points.push({
        id: `attraction:${place.id}`,
        lat: place.latitude,
        lon: place.longitude,
        label: place.name,
        variant: 'place',
      })
    }
    return points
  }, [data.events, data.places])

  const withoutLocation = data.events.filter((event) => event.distanceM == null).length

  return (
    <section className="feed" aria-labelledby="feed-title">
      <header className="feed__head">
        <div>
          <h2 id="feed-title">Propozycje</h2>
          <p className="feed__meta" aria-live="polite">
            {data.loading
              ? 'Szukam…'
              : filters.range === 'next30'
                ? `${countLabel(data.events.length, 'wydarzenie', 'wydarzenia', 'wydarzeń')} w ciągu 30 dni od ${dateLong(freeTime.date)}`
                : `${countLabel(total, 'propozycja', 'propozycje', 'propozycji')} na ${freeTime.timeFrom}–${freeTime.timeTo}`}
          </p>
        </div>
        <div className="seg seg--view" role="group" aria-label="Widok" ref={viewSeg}>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            Lista
          </button>
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
            Mapa
          </button>
        </div>
      </header>

      <div className="feed__filters">
        <label className="feed-search">
          <span className="sr-only">Szukaj wydarzeń i miejsc</span>
          <input
            type="search"
            placeholder="Szukaj: koncert, kawiarnia, park, Oliwa…"
            value={filters.query}
            onChange={(event) => patchFilters({ query: event.target.value })}
          />
        </label>

        <div className="feed__filter-row">
          <div className="seg" role="group" aria-label="Pokaż" ref={sourceSeg}>
            {SOURCE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={filters.source === option.value}
                onClick={() => patchFilters({ source: option.value })}
              >
                {option.label}
              </button>
            ))}
          </div>
          <label className="feed__radius">
            <span>Budżet</span>
            <select
              value={budgetValue}
              onChange={(event) =>
                setFreeTime({ budget: event.target.value === 'none' ? null : Number(event.target.value) })
              }
            >
              {budgetOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="check-chip check-chip--kids" title="Wydarzenia dla dzieci i rodzin, miejsca przyjazne rodzinom — także w planie dnia">
            <input
              type="checkbox"
              checked={freeTime.withKids}
              onChange={(event) => setFreeTime({ withKids: event.target.checked })}
            />
            Z dziećmi
          </label>
          <label className="check-chip">
            <input
              type="checkbox"
              checked={filters.indoorOnly}
              onChange={(event) => patchFilters({ indoorOnly: event.target.checked })}
            />
            Pod dachem
          </label>
          <div className="feed__where">
            {isDesktop && (
              <div className="ctx-fields ctx-fields--inline feed__start">
                <StartField layout="inline" />
              </div>
            )}
            <label className="feed__radius">
              <span>Odległość</span>
              <select
                value={freeTime.radiusKm}
                onChange={(event) => setFreeTime({ radiusKm: Number(event.target.value) })}
              >
                {RADIUS_OPTIONS.map((km) => (
                  <option key={km} value={km}>
                    do {km} km
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="feed-panels">
          <div className="feed-panels__tabs" role="group" aria-label="Więcej filtrów">
            <button
              type="button"
              className="feed-panels__tab"
              aria-expanded={openPanel === 'events'}
              onClick={() => togglePanel('events')}
            >
              Dni i wydarzenia
              {(eventCategoriesActive || filters.range !== 'day') && (
                <span className="feed-more__count">
                  {[
                    filters.range !== 'day' ? '30 dni' : null,
                    eventCategoriesActive ? `${eventCategoriesActive} ${plural(eventCategoriesActive, 'rodzaj', 'rodzaje', 'rodzajów')}` : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              )}
            </button>
            <button
              type="button"
              className="feed-panels__tab"
              aria-expanded={openPanel === 'places'}
              onClick={() => togglePanel('places')}
            >
              Miejsca i lokale
              {placeCategoriesActive > 0 && (
                <span className="feed-more__count">
                  {placeCategoriesActive} {plural(placeCategoriesActive, 'rodzaj', 'rodzaje', 'rodzajów')}
                </span>
              )}
            </button>
            <button
              type="button"
              className="feed-panels__tab"
              aria-expanded={openPanel === 'a11y'}
              onClick={() => togglePanel('a11y')}
            >
              Udogodnienia
              {barrierFiltersCount > 0 && (
                <span className="feed-more__count">
                  {barrierFiltersCount} {plural(barrierFiltersCount, 'filtr', 'filtry', 'filtrów')}
                </span>
              )}
            </button>
          </div>
          {openPanel === 'events' && (
            <div className="feed-more__body">
              <p className="feed-more__group">Które dni (dotyczy tylko wydarzeń — miejsca pokazujemy dla wybranego dnia)</p>
              <div className="seg seg--small" role="group" aria-label="Zakres dni wydarzeń" ref={rangeSeg}>
                <button
                  type="button"
                  aria-pressed={filters.range === 'day'}
                  onClick={() => patchFilters({ range: 'day' })}
                >
                  Tylko {dateShort(freeTime.date)}
                </button>
                <button
                  type="button"
                  aria-pressed={filters.range === 'next30'}
                  onClick={() => patchFilters({ range: 'next30' })}
                >
                  Kolejne 30 dni
                </button>
              </div>
              <p className="feed-more__group">Wydarzenia</p>
              <div className="chip-row" role="group" aria-label="Kategorie wydarzeń">
                {eventCategories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className="chip"
                    aria-pressed={filters.categories.has(category.id)}
                    onClick={() => toggleCategory(category.id)}
                  >
                    {category.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {openPanel === 'places' && (
            <div className="feed-more__body">
              <div className="chip-row" role="group" aria-label="Kategorie miejsc">
                {placeCategories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className="chip"
                    aria-pressed={filters.categories.has(category.id)}
                    onClick={() => toggleCategory(category.id)}
                  >
                    {category.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {openPanel === 'a11y' && (
            <div className="feed-more__body">
              <p className="feed-more__group">Tylko potwierdzone</p>
              <div className="chip-row" role="group" aria-label="Udogodnienia">
                <button
                  type="button"
                  className="chip"
                  aria-pressed={Boolean(filters.stepFreeOnly)}
                  onClick={() => patchFilters({ stepFreeOnly: !filters.stepFreeOnly })}
                >
                  Bez schodów / dla wózków
                </button>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={Boolean(filters.accessibleToiletOnly)}
                  onClick={() => patchFilters({ accessibleToiletOnly: !filters.accessibleToiletOnly })}
                >
                  Toaleta dla OzN
                </button>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={Boolean(filters.hearingLoopOnly)}
                  onClick={() => patchFilters({ hearingLoopOnly: !filters.hearingLoopOnly })}
                >
                  Pętla indukcyjna
                </button>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={Boolean(filters.accessibleInfoOnly)}
                  onClick={() => patchFilters({ accessibleInfoOnly: !filters.accessibleInfoOnly })}
                >
                  Z opisem dostępności
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {data.error && <p className="notice notice--warn">{data.error}</p>}
      {data.placesHint && filters.source !== 'events' && filters.range === 'day' && (
        <p className="notice notice--warn">{data.placesHint}</p>
      )}

      {view === 'map' ? (
        <div className="feed__map">
          <FeedMap
            points={mapPoints}
            start={freeTime.start}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          {withoutLocation > 0 && (
            <p className="feed__note">
              {countLabel(withoutLocation, 'wydarzenie', 'wydarzenia', 'wydarzeń')} bez lokalizacji w
              źródle — są tylko na liście.
            </p>
          )}
        </div>
      ) : (
        <div className={`feed__sections ${data.loading ? 'is-loading' : ''}`}>
          {!data.loading && total === 0 && !data.error && (
            <div className="feed__empty">
              <p className="feed__empty-title">Nic nie pasuje do Twojego czasu.</p>
              <p>Spróbuj szerszego okna godzin, innego dnia albo większej odległości.</p>
              {filtersActive && (
                <button
                  type="button"
                  className="btn btn--ghost btn--compact"
                  onClick={() =>
                    patchFilters({
                      query: '',
                      source: 'all',
                      categories: new Set(),
                      onlyFree: false,
                      indoorOnly: false,
                      stepFreeOnly: false,
                      hearingLoopOnly: false,
                      accessibleToiletOnly: false,
                      accessibleInfoOnly: false,
                      range: 'day',
                    })
                  }
                >
                  Wyczyść filtry
                </button>
              )}
            </div>
          )}

          {filters.range === 'next30' ? (
            <>
              {sections.days.map(([day, events]) => (
                <FeedSection
                  key={day}
                  id={`feed-day-${day}`}
                  title={dateLong(day)}
                  total={events.length}
                  limit={LIMITS.day}
                  expanded={isOpen(day)}
                  onExpand={() => expand(day)}
                >
                  {limited(day, events, LIMITS.day).map((event) => renderEvent(event, { showDate: true }))}
                </FeedSection>
              ))}
              <FeedSection
                id="feed-places-30"
                title={`Miejsca otwarte ${dateShort(freeTime.date)} w Twoim czasie`}
                hint="Miejsca nie zależą od zakresu dat wydarzeń — pokazujemy je dla dnia z paska u góry."
                variant="place"
                total={data.places.length}
                limit={LIMITS.places}
                expanded={isOpen('places')}
                onExpand={() => expand('places')}
              >
                {limited('places', data.places, LIMITS.places).map(renderPlace)}
              </FeedSection>
            </>
          ) : (
            <>
              <FeedSection
                id="feed-timed"
                title="Zaczynają się w Twoim czasie"
                total={sections.timed.length}
                limit={LIMITS.timed}
                expanded={isOpen('timed')}
                onExpand={() => expand('timed')}
              >
                {limited('timed', sections.timed, LIMITS.timed).map((event) => renderEvent(event))}
              </FeedSection>
              <FeedSection
                id="feed-flexible"
                title="Możesz wpaść w dowolnej chwili"
                hint="Wystawy i wydarzenia trwające cały dzień — najbliższe pierwsze."
                total={sections.flexible.length}
                limit={LIMITS.flexible}
                expanded={isOpen('flexible')}
                onExpand={() => expand('flexible')}
              >
                {limited('flexible', sections.flexible, LIMITS.flexible).map((event) => renderEvent(event))}
              </FeedSection>
              <FeedSection
                id="feed-places"
                title="Miejsca otwarte w tym czasie"
                hint={`Muzea, parki, kawiarnie, restauracje, baseny do ${freeTime.radiusKm} km od startu — najbliższe pierwsze.`}
                variant="place"
                total={data.places.length}
                limit={LIMITS.places}
                expanded={isOpen('places')}
                onExpand={() => expand('places')}
              >
                {limited('places', data.places, LIMITS.places).map(renderPlace)}
              </FeedSection>
              <FeedSection
                id="feed-unknown"
                title="Godzina nieznana — sprawdź na stronie"
                total={sections.unknown.length}
                limit={LIMITS.unknown}
                expanded={isOpen('unknown')}
                onExpand={() => expand('unknown')}
              >
                {limited('unknown', sections.unknown, LIMITS.unknown).map((event) => renderEvent(event))}
              </FeedSection>
            </>
          )}

          {!data.loading && data.hiddenByDistance > 0 && (
            <p className="feed__note">
              {countLabel(data.hiddenByDistance, 'wydarzenie jest', 'wydarzenia są', 'wydarzeń jest')}{' '}
              dalej niż {freeTime.radiusKm} km.
              {freeTime.radiusKm < MAX_RADIUS_KM && (
                <>
                  {' '}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setFreeTime({ radiusKm: MAX_RADIUS_KM })}
                  >
                    Pokaż do {MAX_RADIUS_KM} km
                  </button>
                </>
              )}
            </p>
          )}
        </div>
      )}

      {openEvent && (
        <EventDetailSheet
          event={openEvent}
          focusDate={freeTime.date}
          onClose={closeSheet}
          inPlan={planStopKeys.has(`event:${openEvent.id}`)}
          onAddToPlan={(event) => {
            const stop = planStopFromEvent(event)
            if (!stop) return
            const day = openEvent.next_date ?? freeTime.date
            actions.addStop(stop, filters.range === 'next30' && day !== freeTime.date ? { date: day } : undefined)
            setSelectedId(null)
          }}
        />
      )}
      {openPlace && (
        <AttractionDetailSheet
          attraction={openPlace}
          onClose={closeSheet}
          inPlan={planStopKeys.has(`attraction:${openPlace.id}`)}
          onAddToPlan={(attraction) => {
            actions.addStop(planStopFromAttraction(attraction))
            setSelectedId(null)
          }}
        />
      )}
    </section>
  )
}
