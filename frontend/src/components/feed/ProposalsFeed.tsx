import { Children, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Attraction } from '../../api'
import { formatDistance } from '../../lib/geo'
import { isFlexibleEvent, planStopFromAttraction, planStopFromEvent } from '../../lib/planStops'
import { countLabel, dateLong, dateShort, noun, plural } from '../../lib/text'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { useSegIndicator } from '../../lib/useSegIndicator'
import { useLanguage } from '../../context/language'
import { eventTypeLabel, feedCategoryLabel } from '../../i18n/dictionaries'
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

const LIMITS = { timed: 8, flexible: 8, unknown: 4, places: 8, day: 8 }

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

const PAGER_SLOTS = 5

/** Okno numerów stron: najwyżej 5 pól, przesuwane wokół bieżącej strony. */
function pageWindow(current: number, totalPages: number, maxSlots = PAGER_SLOTS): number[] {
  if (totalPages <= maxSlots) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }
  const half = Math.floor(maxSlots / 2)
  let start = Math.max(1, current - half)
  let end = start + maxSlots - 1
  if (end > totalPages) {
    end = totalPages
    start = end - maxSlots + 1
  }
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}

type SectionProps = {
  id: string
  title: string
  hint?: string
  variant?: 'event' | 'place'
  pageSize: number
  children: ReactNode
}

function FeedSection({ id, title, hint, variant = 'event', pageSize, children }: SectionProps) {
  const { t } = useLanguage()
  const items = Children.toArray(children)
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const [page, setPage] = useState(1)
  const safePage = Math.min(page, totalPages)

  useEffect(() => {
    setPage(1)
  }, [id, total, pageSize])

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  if (total === 0) return null

  const visible = items.slice((safePage - 1) * pageSize, safePage * pageSize)
  const padCount = totalPages > 1 ? Math.max(0, pageSize - visible.length) : 0
  const slots = pageWindow(safePage, totalPages)

  return (
    <section className={`feed-section feed-section--${variant}`} aria-labelledby={id}>
      <header className="feed-section__head">
        <h3 id={id}>{title}</h3>
        <span className="feed-section__count">{total}</span>
      </header>
      {hint && <p className="feed-section__hint">{hint}</p>}
      <ul className="feed-section__grid">
        {visible}
        {Array.from({ length: padCount }, (_, index) => (
          <li key={`pad-${id}-${index}`} className="feed-card feed-card--pad" aria-hidden="true" />
        ))}
      </ul>
      {totalPages > 1 && (
        <nav className="feed-pager" aria-label={t('feedPager')}>
          <button
            type="button"
            className="feed-pager__btn feed-pager__btn--arrow"
            disabled={safePage <= 1}
            aria-label={t('feedPagerPrev')}
            onClick={() => setPage(safePage - 1)}
          >
            <span aria-hidden="true">‹</span>
          </button>
          {slots.map((number) => (
            <button
              key={number}
              type="button"
              className="feed-pager__btn"
              aria-label={t('feedPagerPage', { page: number })}
              aria-current={number === safePage ? 'page' : undefined}
              onClick={() => setPage(number)}
            >
              {number}
            </button>
          ))}
          <button
            type="button"
            className="feed-pager__btn feed-pager__btn--arrow"
            disabled={safePage >= totalPages}
            aria-label={t('feedPagerNext')}
            onClick={() => setPage(safePage + 1)}
          >
            <span aria-hidden="true">›</span>
          </button>
        </nav>
      )}
    </section>
  )
}

export function ProposalsFeed() {
  const viewSeg = useSegIndicator<HTMLDivElement>()
  const sourceSeg = useSegIndicator<HTMLDivElement>()
  const rangeSeg = useSegIndicator<HTMLDivElement>()
  // Jeden otwarty panel filtrów naraz: kliknięcie innego podmienia zawartość pod przyciskami.
  const [openPanel, setOpenPanel] = useState<'events' | 'places' | 'a11y' | null>(null)
  const togglePanel = (panel: 'events' | 'places' | 'a11y') =>
    setOpenPanel((current) => (current === panel ? null : panel))
  const { freeTime, setFreeTime, planStopKeys, actions } = useDayPlanner()
  const { t } = useLanguage()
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
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const data = useFeedData(freeTime, filters)
  const closeSheet = useCallback(() => setSelectedId(null), [])

  function patchFilters(patch: Partial<FeedFilters>) {
    setFilters((current) => ({ ...current, ...patch }))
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
        kind={eventTypeLabel(event.specification.event_type)}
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
    <section className="feed" aria-labelledby="feed-title" data-tour="feed">
      <header className="feed__head">
        <div>
          <h2 id="feed-title">{t('proposals')}</h2>
          <p className="feed__meta" aria-live="polite">
            {data.loading
              ? t('searching')
              : filters.range === 'next30'
                ? t('in30Days', { count: noun(data.events.length, 'event'), date: dateLong(freeTime.date) })
                : t('proposalsFor', {
                    count: noun(total, 'proposal'),
                    from: freeTime.timeFrom,
                    to: freeTime.timeTo,
                  })}
          </p>
        </div>
        <div className="seg seg--view" role="group" aria-label="Widok" ref={viewSeg}>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            {t('list')}
          </button>
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
            {t('map')}
          </button>
        </div>
      </header>

      <div className="feed__filters" data-tour="filters">
        <label className="feed-search">
          <span className="sr-only">{t('searchEvents')}</span>
          <input
            type="search"
            placeholder={t('searchPlaceholder')}
            value={filters.query}
            onChange={(event) => patchFilters({ query: event.target.value })}
          />
        </label>

        <div className="feed__filter-row">
          <div className="seg" role="group" aria-label={t('show')} ref={sourceSeg}>
            {SOURCE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={filters.source === option.value}
                onClick={() => patchFilters({ source: option.value })}
              >
                {option.value === 'all' ? t('everything') : option.value === 'events' ? t('events') : t('places')}
              </button>
            ))}
          </div>
          <label className="feed__radius">
            <span>{t('budget')}</span>
            <select
              value={budgetValue}
              onChange={(event) =>
                setFreeTime({ budget: event.target.value === 'none' ? null : Number(event.target.value) })
              }
            >
              {budgetOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === 'none'
                    ? t('budgetNone')
                    : option.value === '0'
                      ? t('budgetFree')
                      : t('budgetUpTo', { amount: option.value })}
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
            {t('withKids')}
          </label>
          <label className="check-chip">
            <input
              type="checkbox"
              checked={filters.indoorOnly}
              onChange={(event) => patchFilters({ indoorOnly: event.target.checked })}
            />
            {t('underRoof')}
          </label>
          <div className="feed__where">
            <label className="feed__radius">
              <span>{t('distance')}</span>
              <select
                value={freeTime.radiusKm}
                onChange={(event) => setFreeTime({ radiusKm: Number(event.target.value) })}
              >
                {RADIUS_OPTIONS.map((km) => (
                  <option key={km} value={km}>
                    {t('upToKm', { km })}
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
              {t('daysAndEvents')}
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
              {t('placesAndVenues')}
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
              {t('facilities')}
              {barrierFiltersCount > 0 && (
                <span className="feed-more__count">
                  {barrierFiltersCount} {plural(barrierFiltersCount, 'filtr', 'filtry', 'filtrów')}
                </span>
              )}
            </button>
          </div>
          {openPanel === 'events' && (
            <div className="feed-more__body">
              <p className="feed-more__group">{t('whichDays')}</p>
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
                    {feedCategoryLabel(category.id)}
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
                    {feedCategoryLabel(category.id)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {openPanel === 'a11y' && (
            <div className="feed-more__body">
              <div className="chip-row" role="group" aria-label={t('facilities')}>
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
              <p className="feed__empty-title">{t('emptyFeedTitle')}</p>
              <p>{t('emptyFeedLead')}</p>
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
                  pageSize={LIMITS.day}
                >
                  {events.map((event) => renderEvent(event, { showDate: true }))}
                </FeedSection>
              ))}
              <FeedSection
                id="feed-places-30"
                title={`Miejsca otwarte ${dateShort(freeTime.date)} w Twoim czasie`}
                hint="Miejsca nie zależą od zakresu dat wydarzeń — pokazujemy je dla dnia z paska u góry."
                variant="place"
                pageSize={LIMITS.places}
              >
                {data.places.map(renderPlace)}
              </FeedSection>
            </>
          ) : (
            <>
              <FeedSection
                id="feed-timed"
                title="Zaczynają się w Twoim czasie"
                pageSize={LIMITS.timed}
              >
                {sections.timed.map((event) => renderEvent(event))}
              </FeedSection>
              <FeedSection
                id="feed-flexible"
                title="Możesz wpaść w dowolnej chwili"
                hint="Wystawy i wydarzenia trwające cały dzień — najbliższe pierwsze."
                pageSize={LIMITS.flexible}
              >
                {sections.flexible.map((event) => renderEvent(event))}
              </FeedSection>
              <FeedSection
                id="feed-places"
                title="Miejsca otwarte w tym czasie"
                hint={`Muzea, parki, kawiarnie, restauracje, baseny do ${freeTime.radiusKm} km od startu — najbliższe pierwsze.`}
                variant="place"
                pageSize={LIMITS.places}
              >
                {data.places.map(renderPlace)}
              </FeedSection>
              <FeedSection
                id="feed-unknown"
                title="Godzina nieznana — sprawdź na stronie"
                pageSize={LIMITS.unknown}
              >
                {sections.unknown.map((event) => renderEvent(event))}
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
