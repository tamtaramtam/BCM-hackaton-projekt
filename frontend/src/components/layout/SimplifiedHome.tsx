import { useCallback, useMemo, useState } from 'react'
import { shiftIsoDate, toLocalIsoDate, type Attraction } from '../../api'
import { useAccessibilityDisplay } from '../../context/accessibilityDisplay'
import { ContrastToggle } from '../accessibility/ContrastToggle'
import { useTimeRangeDraft } from '../../lib/useTimeRangeDraft'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import type { StartPoint } from '../../lib/dayPlanner/types'
import { formatDistance } from '../../lib/geo'
import { planStopFromAttraction, planStopFromEvent } from '../../lib/planStops'
import { stopKeyFromItem } from '../../lib/dayPlanner/planResponse'
import { countLabel, dateLong, dayLabel, formatZl } from '../../lib/text'
import { buildGoogleMapsLegUrl } from '../../lib/googleMapsDirections'
import { tr } from '../../i18n/runtime'
import type { PlanTravelItem, RouteLeg } from '../../types/dayPlan'
import { EVENT_TYPE_LABELS } from '../../types/eventLabels'
import { asReservationInfo } from '../../types/reservation'
import { BarrierSummary } from '../accessibility/BarrierInfo'
import {
  PlanReservationReminder,
  ReservationBadge,
  type PlanReservationAlertItem,
} from '../reservation/ReservationBox'
import { useAgentSurface } from '../assistant/agentSurface'
import { StartPointPicker } from '../context/StartPointPicker'
import { TransportModeField } from '../context/ContextFields'
import { WeatherPill } from '../context/WeatherPill'
import { AttractionDetailSheet } from '../feed/AttractionDetailSheet'
import { EventDetailSheet } from '../feed/EventDetailSheet'
import { formatPlace, formatPrice } from '../feed/eventFormat'
import { useFeedData, type FeedEvent, type FeedFilters, type SourceFilter } from '../feed/useFeedData'

const DISTRICTS: StartPoint[] = [
  { name: 'Stare Miasto', lat: 54.354407, lon: 18.650066, source: 'search' },
  { name: 'Dworzec Gdańsk Główny', lat: 54.356434, lon: 18.644195, source: 'search' },
  { name: 'Port Lotniczy Gdańsk', lat: 54.382632, lon: 18.467623, source: 'search' },
  { name: 'Orunia', lat: 54.323903, lon: 18.632939, source: 'search' },
  { name: 'Wrzeszcz', lat: 54.37777, lon: 18.607344, source: 'search' },
  { name: 'Zaspa', lat: 54.391994, lon: 18.597409, source: 'search' },
  { name: 'Przymorze', lat: 54.409525, lon: 18.598261, source: 'search' },
  { name: 'Oliwa', lat: 54.408789, lon: 18.556846, source: 'search' },
  { name: 'Morena', lat: 54.357844, lon: 18.580268, source: 'search' },
]

const TIME_PRESETS = [
  { label: 'Przed południem (10–14)', from: '10:00', to: '14:00' },
  { label: 'Po południu (12–18)', from: '12:00', to: '18:00' },
  { label: 'Wieczorem (17–21)', from: '17:00', to: '21:00' },
  { label: 'Cały dzień (10–20)', from: '10:00', to: '20:00' },
]

const BUDGET_PRESETS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Bez limitu' },
  { value: 0, label: 'Tylko za darmo' },
  { value: 50, label: 'Do 50 zł' },
]

const SIMPLE_MODIFIERS = [
  { id: 'closer' as const, label: 'Coś bliżej' },
  { id: 'no_evening' as const, label: 'Bez wieczoru' },
  { id: 'cheaper' as const, label: 'Tylko za darmo' },
  { id: 'indoor_only' as const, label: 'Pod dachem' },
  { id: 'fewer_transfers' as const, label: 'Bez przesiadek' },
]

function plainTravelText(item: PlanTravelItem): string {
  const legs = item.legs ?? []
  if (legs.length === 0) {
    const lines = item.lines?.filter(Boolean) ?? []
    return lines.length > 0
      ? `Dojazd ${item.depart}–${item.arrive} (${item.duration_min} min): linia ${lines.join(', ')}`
      : `Dojście pieszo ${item.depart}–${item.arrive} (${item.duration_min} min)`
  }
  const parts = legs.map((leg) => {
    if (leg.type === 'ride') {
      const mode = leg.mode === 'bus' ? 'autobus' : leg.mode === 'tram' ? 'tramwaj' : 'linia'
      const label = `${mode} ${leg.line ?? ''}`.trim()
      return `${label} · ${leg.minutes ?? 0} min`
    }
    if (leg.type === 'bike') return `rowerem ${leg.minutes ?? 0} min`
    if (leg.type === 'car') return `samochodem ${leg.minutes ?? 0} min`
    return `pieszo ${leg.minutes ?? 0} min`
  })
  const sole = legs.length === 1 ? legs[0] : null
  const head =
    sole?.type === 'bike'
      ? 'Rowerem'
      : sole?.type === 'car'
        ? 'Samochodem'
        : sole?.type === 'walk'
          ? 'Pieszo'
          : 'Dojazd'
  return `${head} ${item.depart}–${item.arrive} (${item.duration_min} min): ${parts.join(', potem ')}`
}

function longWalkGoogleUrl(legs: RouteLeg[] | undefined): string | null {
  const leg = (legs ?? []).find(
    (row) =>
      row.type === 'walk' &&
      (row.minutes ?? 0) > 10 &&
      row.from?.lat != null &&
      row.to?.lat != null,
  )
  if (!leg?.from || !leg.to) return null
  return buildGoogleMapsLegUrl({
    from: { lat: leg.from.lat, lon: leg.from.lon },
    to: { lat: leg.to.lat, lon: leg.to.lon },
    travelMode: 'transit',
  })
}

function attractionPriceText(place: Attraction): string {
  if (place.is_free === true) return 'Wstęp wolny'
  if (place.is_free === false) return 'Płatne'
  return 'Cena: brak danych'
}

/** Tryb uproszczony (C3): jedna kolumna, duży tekst, wyraźne kroki, pełne etykiety i bariery. */
export function SimplifiedHome({ onOpenAccessibility }: { onOpenAccessibility: () => void }) {
  const { settings, setSimplified, setTextScale } = useAccessibilityDisplay()
  const { freeTime, setFreeTime, plan, weather, profile, saveAccessibility, planStopKeys, actions } =
    useDayPlanner()
  const time = useTimeRangeDraft(
    { from: freeTime.timeFrom, to: freeTime.timeTo },
    (range) => setFreeTime({ timeFrom: range.from, timeTo: range.to }),
  )

  const { openDesk } = useAgentSurface()
  const today = toLocalIsoDate()
  const quickDays = [today, shiftIsoDate(today, 1), shiftIsoDate(today, 2)]
  const [startPickerOpen, setStartPickerOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(12)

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

  const data = useFeedData(freeTime, filters)
  const closeSheet = useCallback(() => setSelectedId(null), [setSelectedId])
  const busy = plan.status === 'loading'
  const noTransfers = freeTime.mobility.max_transfers === 0

  function patchFilters(patch: Partial<FeedFilters>) {
    setFilters((current) => ({ ...current, ...patch }))
    setVisibleCount(12)
  }

  function toggleNoTransfers(checked: boolean) {
    saveAccessibility(profile.profile_skipped ? [] : profile.accessibility_needs, checked)
  }

  const combined = useMemo(() => {
    const sortedEvents = [...data.events].sort((a, b) => {
      const ta = a.start_time ? String(a.start_time).slice(0, 5) : '99:99'
      const tb = b.start_time ? String(b.start_time).slice(0, 5) : '99:99'
      return ta.localeCompare(tb) || (a.distanceM ?? 1e9) - (b.distanceM ?? 1e9)
    })
    return { events: sortedEvents, places: data.places }
  }, [data.events, data.places])

  const openEvent =
    selectedId && !selectedId.startsWith('attraction:')
      ? data.events.find((event) => event.id === selectedId) ??
        (() => {
          const hit = plan.items.find((item) => item.kind === 'event' && item.event.id === selectedId)
          return hit && hit.kind === 'event' ? hit.event : null
        })()
      : null
  const openPlace = selectedId?.startsWith('attraction:')
    ? data.places.find((place) => `attraction:${place.id}` === selectedId) ??
      (() => {
        const hit = plan.items.find(
          (item) => item.kind === 'attraction' && `attraction:${item.attraction.id}` === selectedId,
        )
        return hit && hit.kind === 'attraction' ? hit.attraction : null
      })()
    : null

  const totalProposals = combined.events.length + combined.places.length
  const shownEvents = combined.events.slice(0, visibleCount)
  const remainingSlots = Math.max(0, visibleCount - shownEvents.length)
  const shownPlaces = combined.places.slice(0, remainingSlots)

  const reservationAlerts = useMemo<PlanReservationAlertItem[]>(() => {
    const rows: PlanReservationAlertItem[] = []
    for (const item of plan.items) {
      if (item.kind === 'event' && item.event.reservation) {
        rows.push({
          key: `event:${item.event.id}`,
          title: item.event.title,
          reservation: item.event.reservation,
        })
      } else if (item.kind === 'attraction') {
        const res = asReservationInfo(item.attraction.reservation)
        if (res) {
          rows.push({
            key: `attraction:${item.attraction.id}`,
            title: item.attraction.name,
            reservation: res,
          })
        }
      }
    }
    return rows
  }, [plan.items])

  return (
    <>
      <div className="simple-banner" role="region" aria-label="Pasek trybu uproszczonego">
        <div className="simple-banner__inner">
          <span className="simple-banner__title">Tryb uproszczony — prosty układ i duże przyciski</span>
          <div className="simple-banner__controls">
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              aria-pressed={settings.textScale === 'normal'}
              onClick={() => setTextScale('normal')}
            >
              A
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              aria-pressed={settings.textScale === 'large'}
              onClick={() => setTextScale('large')}
            >
              A+
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              aria-pressed={settings.textScale === 'xlarge'}
              onClick={() => setTextScale('xlarge')}
            >
              A++
            </button>
            <ContrastToggle />
            <button
              type="button"
              className="btn btn--primary btn--compact"
              onClick={() => setSimplified(false)}
            >
              Wróć do pełnego widoku
            </button>
          </div>
        </div>
      </div>

      <main className="simple-home">
        {/* KROK 1: KIEDY I SKĄD RUSZASZ */}
        <section className="simple-step" aria-labelledby="simple-step-1">
          <header className="simple-step__head">
            <span className="simple-step__kicker">Krok 1 z 3</span>
            <h2 id="simple-step-1">Kiedy masz wolne i skąd ruszasz?</h2>
            <p className="simple-step__lead">Wybierz dzień, godziny i dzielnicę. Resztą zajmie się aplikacja.</p>
          </header>

          <div className="simple-block">
            <span className="simple-block__label">Dzień</span>
            <div className="simple-btn-row" role="group" aria-label="Wybierz dzień">
              {quickDays.map((day) => (
                <button
                  key={day}
                  type="button"
                  className="simple-choice"
                  aria-pressed={freeTime.date === day}
                  onClick={() => setFreeTime({ date: day })}
                >
                  {day === today || day === shiftIsoDate(today, 1)
                    ? `${dayLabel(day, today)} (${dateLong(day)})`
                    : dateLong(day)}
                </button>
              ))}
              <label className="simple-time-inputs">
                <span>Inny dzień:</span>
                <input
                  type="date"
                  min={today}
                  value={freeTime.date}
                  onChange={(event) => {
                    if (event.target.value) setFreeTime({ date: event.target.value })
                  }}
                />
              </label>
            </div>
          </div>

          <div className="simple-block">
            <span className="simple-block__label">Godziny wolnego czasu</span>
            <div className="simple-btn-row" role="group" aria-label="Gotowe pory dnia">
              {TIME_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="simple-choice"
                  aria-pressed={freeTime.timeFrom === preset.from && freeTime.timeTo === preset.to}
                  onClick={() => setFreeTime({ timeFrom: preset.from, timeTo: preset.to })}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="simple-time-inputs">
              <label>
                <span>Od:</span>
                <input
                  type="time"
                  step={900}
                  value={time.draft.from}
                  aria-invalid={Boolean(time.error)}
                  onChange={(event) => time.change('from', event.target.value)}
                />
              </label>
              <label>
                <span>Do:</span>
                <input
                  type="time"
                  step={900}
                  value={time.draft.to}
                  title="Godzina końca: najpóźniej 23:59 (północ)"
                  aria-invalid={Boolean(time.error)}
                  onChange={(event) => time.change('to', event.target.value)}
                />
              </label>
            </div>
            {time.error && (
              <p className="ctx-error" role="alert">
                {time.error}
              </p>
            )}
            {!time.error && time.note && <p className="ctx-note">{time.note}</p>}
          </div>

          <div className="simple-block">
            <TransportModeField layout="stacked" />
          </div>

          <div className="simple-block">
            <span className="simple-block__label">Skąd ruszasz (obecnie: {freeTime.start.name})</span>
            <div className="simple-btn-row" role="group" aria-label="Wybierz dzielnicę startu">
              {DISTRICTS.map((district) => (
                <button
                  key={district.name}
                  type="button"
                  className="simple-choice"
                  aria-pressed={freeTime.start.name === district.name}
                  onClick={() => setFreeTime({ start: district })}
                >
                  {district.name}
                </button>
              ))}
              <button
                type="button"
                className="btn btn--ghost"
                aria-expanded={startPickerOpen}
                onClick={() => setStartPickerOpen((open) => !open)}
              >
                {startPickerOpen ? 'Ukryj wyszukiwarkę adresu' : 'Wpisz inny adres lub przystanek'}
              </button>
            </div>
            {startPickerOpen && (
              <div className="ctx-inline-picker">
                <StartPointPicker
                  value={freeTime.start}
                  onChange={(start) => setFreeTime({ start })}
                  onDone={() => setStartPickerOpen(false)}
                />
              </div>
            )}
          </div>

          <div className="simple-block">
            <span className="simple-block__label">Budżet</span>
            <div className="simple-btn-row" role="group" aria-label="Wybierz budżet">
              {BUDGET_PRESETS.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  className="simple-choice"
                  aria-pressed={freeTime.budget === option.value}
                  onClick={() => setFreeTime({ budget: option.value })}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="simple-block">
            <span className="simple-block__label">Wygoda i bariery</span>
            <div className="simple-btn-row">
              <label className="check-chip">
                <input
                  type="checkbox"
                  checked={Boolean(filters.stepFreeOnly)}
                  onChange={(event) => patchFilters({ stepFreeOnly: event.target.checked })}
                />
                Bez schodów / dla wózków
              </label>
              <label className="check-chip">
                <input
                  type="checkbox"
                  checked={Boolean(filters.accessibleToiletOnly)}
                  onChange={(event) => patchFilters({ accessibleToiletOnly: event.target.checked })}
                />
                Toaleta dla OzN
              </label>
              <label className="check-chip">
                <input
                  type="checkbox"
                  checked={Boolean(filters.hearingLoopOnly)}
                  onChange={(event) => patchFilters({ hearingLoopOnly: event.target.checked })}
                />
                Pętla indukcyjna
              </label>
              <label className="check-chip">
                <input
                  type="checkbox"
                  checked={filters.indoorOnly}
                  onChange={(event) => patchFilters({ indoorOnly: event.target.checked })}
                />
                Pod dachem
              </label>
              <label className="check-chip">
                <input
                  type="checkbox"
                  checked={noTransfers}
                  onChange={(event) => toggleNoTransfers(event.target.checked)}
                />
                Bez przesiadek
              </label>
              <button type="button" className="btn btn--ghost" onClick={onOpenAccessibility}>
                Więcej ustawień dostępności
              </button>
            </div>
          </div>

          <WeatherPill weather={weather} freeTime={freeTime} />
        </section>

        {/* KROK 2: GOTOWY PLAN DNIA */}
        <section className="simple-step simple-step--plan" aria-labelledby="simple-step-2">
          <header className="simple-step__head">
            <span className="simple-step__kicker">Krok 2 z 3</span>
            <h2 id="simple-step-2">Twój plan dnia</h2>
            <p className="simple-step__lead">
              Otwórz asystenta i opowiedz, jaki dzień chcesz. Plan ułoży się w trakcie rozmowy.
            </p>
          </header>

          <button
            type="button"
            className="btn btn--primary simple-cta"
            onClick={openDesk}
          >
            Ułóż mój plan
          </button>

          {plan.error && <p className="notice notice--error">{plan.error}</p>}

          {plan.stops.length > 0 && (
            <>
              <PlanReservationReminder items={reservationAlerts} />
              {plan.totals && (
                <p className="plan__totals">
                  {countLabel(plan.totals.events, 'punkt', 'punkty', 'punktów')} • dojazdy razem{' '}
                  {plan.totals.travel_min} min •{' '}
                  {plan.totals.known_cost > 0
                    ? `znany koszt: ${formatZl(plan.totals.known_cost)}`
                    : plan.totals.unknown_cost_items === 0
                      ? 'wszystko za darmo'
                      : 'część bez podanej ceny'}
                </p>
              )}

              <div className="simple-block">
                <span className="simple-block__label">Popraw plan jednym kliknięciem</span>
                <div className="simple-btn-row" role="group" aria-label="Zmień plan">
                  {SIMPLE_MODIFIERS.map((mod) => {
                    const active = plan.modifiers.includes(mod.id)
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        className="simple-choice"
                        disabled={busy}
                        aria-pressed={active}
                        onClick={() => {
                          const next = active
                            ? plan.modifiers.filter((id) => id !== mod.id)
                            : [...plan.modifiers, mod.id]
                          void actions.setModifiers(next, `Plan zmieniony: ${mod.label}`)
                        }}
                      >
                        {active ? `✓ ${mod.label}` : mod.label}
                      </button>
                    )
                  })}
                  {plan.undo && (
                    <button type="button" className="btn btn--ghost" disabled={busy} onClick={actions.undo}>
                      Cofnij zmianę
                    </button>
                  )}
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={actions.clear}>
                    Wyczyść plan
                  </button>
                </div>
              </div>

              <ol className="simple-list">
                {plan.items.map((item, idx) => {
                  if (item.kind === 'travel') {
                    const googleUrl = longWalkGoogleUrl(item.legs)
                    return (
                      <li key={`t-${idx}`} className="simple-plan-travel">
                        <div>{plainTravelText(item)}</div>
                        {googleUrl && (
                          <a
                            className="dayplan__google-link"
                            href={googleUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <span className="dayplan__google-icon" aria-hidden="true">
                              <svg viewBox="0 0 24 24" width="14" height="14" focusable="false">
                                <path
                                  fill="currentColor"
                                  d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"
                                />
                              </svg>
                            </span>
                            {tr('checkGoogleRoute')}
                          </a>
                        )}
                      </li>
                    )
                  }
                  if (item.kind === 'break') {
                    return (
                      <li key={`b-${idx}`} className="simple-plan-break">
                        Przerwa: {item.start}–{item.end} ({item.minutes} min)
                      </li>
                    )
                  }
                  const key = stopKeyFromItem(item)
                  const title = item.kind === 'event' ? item.event.title : item.attraction.name
                  const placeName =
                    item.kind === 'event'
                      ? formatPlace(item.event)
                      : item.attraction.address ?? 'Gdańsk'
                  const price =
                    item.kind === 'event'
                      ? formatPrice(item.event)
                      : attractionPriceText(item.attraction)
                  const sourceUrl =
                    item.kind === 'event'
                      ? item.event.source_url
                      : item.attraction.website || item.attraction.source_url

                  return (
                    <li key={key ?? idx} className="simple-plan-stop">
                      <div className="simple-card__top">
                        <span className="simple-card__time">
                          {item.start}–{item.end}
                          {item.end_time_estimated ? ' (koniec szacowany)' : ''}
                        </span>
                        <span className="simple-card__kind">
                          {item.kind === 'event' ? 'Wydarzenie' : item.attraction.kind_label}
                        </span>
                      </div>
                      <h3 className="simple-card__title">{title}</h3>
                      <ul className="simple-card__facts">
                        <li>
                          <strong>Gdzie:</strong> {placeName}
                        </li>
                        <li>
                          <strong>Cena:</strong> {price}
                        </li>
                      </ul>
                      <BarrierSummary
                        accessibility={
                          item.kind === 'event'
                            ? item.event.accessibility
                            : item.attraction.accessibility
                        }
                        rawNotes={
                          item.kind === 'event'
                            ? item.event.accessibility_notes
                            : item.attraction.accessibility_notes
                        }
                        sourceName={
                          item.kind === 'event'
                            ? item.event.source_name
                            : item.attraction.source_name
                        }
                        maxPills={4}
                        verbose
                      />
                      {key && (
                        <ReservationBadge
                          itemKey={key}
                          reservation={
                            item.kind === 'event'
                              ? item.event.reservation
                              : asReservationInfo(item.attraction.reservation)
                          }
                          showUnknown
                        />
                      )}
                      <div className="simple-card__actions">
                        <button
                          type="button"
                          className="btn btn--ghost"
                          onClick={() =>
                            setSelectedId(
                              item.kind === 'event' ? item.event.id : `attraction:${item.attraction.id}`,
                            )
                          }
                        >
                          Szczegóły i bariery
                        </button>
                        {sourceUrl && (
                          <a className="btn btn--ghost" href={sourceUrl} target="_blank" rel="noreferrer">
                            Zobacz stronę
                          </a>
                        )}
                        {key && (
                          <button
                            type="button"
                            className="btn btn--ghost"
                            disabled={busy}
                            onClick={() => void actions.replaceStop(key)}
                          >
                            Zamień na inny punkt
                          </button>
                        )}
                        {key && (
                          <button
                            type="button"
                            className="btn btn--ghost"
                            disabled={busy}
                            onClick={() => actions.removeStop(key)}
                          >
                            Usuń z planu
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>

              {plan.warnings.length > 0 && (
                <div className="notice notice--warn">
                  <strong>Warto wiedzieć:</strong>
                  <ul>
                    {plan.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>

        {/* KROK 3: PROPOZYCJE */}
        <section className="simple-step" aria-labelledby="simple-step-3">
          <header className="simple-step__head">
            <span className="simple-step__kicker">Krok 3 z 3</span>
            <h2 id="simple-step-3">Propozycje na wybrany czas</h2>
            <p className="simple-step__lead" aria-live="polite">
              {data.loading
                ? 'Szukam propozycji…'
                : `Znaleziono: ${countLabel(totalProposals, 'propozycja', 'propozycje', 'propozycji')} (${dateLong(freeTime.date)}, ${freeTime.timeFrom}–${freeTime.timeTo}).`}
            </p>
          </header>

          <label className="feed-search">
            <span className="simple-block__label">Szukaj po nazwie (opcjonalnie)</span>
            <input
              type="search"
              placeholder="Np. kawiarnia, warsztaty, muzeum, park…"
              value={filters.query}
              onChange={(event) => patchFilters({ query: event.target.value })}
            />
          </label>

          <div className="simple-btn-row" role="group" aria-label="Rodzaj propozycji">
            {(
              [
                ['all', 'Wszystko'],
                ['events', 'Tylko wydarzenia'],
                ['attractions', 'Tylko miejsca (muzea, kawiarnie, parki…)'],
              ] as Array<[SourceFilter, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="simple-choice"
                aria-pressed={filters.source === value}
                onClick={() => patchFilters({ source: value })}
              >
                {label}
              </button>
            ))}
          </div>

          {data.error && <p className="notice notice--error">{data.error}</p>}

          {!data.loading && totalProposals === 0 && !data.error && (
            <div className="notice notice--warn">
              <p>
                <strong>Brak propozycji dla obecnych filtrów.</strong> Spróbuj wyłączyć część filtrów lub sprawdzić jutrzejszy dzień.
              </p>
              <div className="simple-btn-row">
                {freeTime.date === today && (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => setFreeTime({ date: shiftIsoDate(today, 1) })}
                  >
                    Sprawdź jutro
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--ghost"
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
              </div>
            </div>
          )}

          <ul className="simple-list">
            {shownEvents.map((event: FeedEvent) => {
              const planned = planStopKeys.has(`event:${event.id}`)
              const stop = planStopFromEvent(event)
              const startTime = event.start_time ? String(event.start_time).slice(0, 5) : null
              const endTime = event.end_time ? String(event.end_time).slice(0, 5) : null
              const when = startTime
                ? endTime
                  ? `${startTime}–${endTime}`
                  : `od ${startTime}`
                : event.date_label || 'Godzina: brak danych'

              return (
                <li key={event.id} className={`simple-card ${planned ? 'is-planned' : ''}`}>
                  <div className="simple-card__top">
                    <span className="simple-card__time">{when}</span>
                    <span className="simple-card__kind">
                      {EVENT_TYPE_LABELS[event.specification.event_type] ?? event.specification.event_type}
                    </span>
                  </div>
                  <h3 className="simple-card__title">{event.title}</h3>
                  <ul className="simple-card__facts">
                    <li>
                      <strong>Gdzie:</strong> {formatPlace(event)}
                      {event.distanceM != null ? ` (${formatDistance(event.distanceM)})` : ''}
                    </li>
                    <li>
                      <strong>Cena:</strong> {formatPrice(event)}
                    </li>
                  </ul>
                  <BarrierSummary
                    accessibility={event.accessibility}
                    rawNotes={event.accessibility_notes}
                    sourceName={event.source_name}
                    maxPills={4}
                    verbose
                  />
                  <ReservationBadge
                    itemKey={`event:${event.id}`}
                    reservation={event.reservation}
                    showUnknown
                  />
                  <div className="simple-card__actions">
                    {planned ? (
                      <button
                        type="button"
                        className="btn btn--ghost"
                        onClick={() => actions.removeStop(`event:${event.id}`)}
                      >
                        ✓ W planie — usuń
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--primary"
                        disabled={!stop}
                        title={stop ? undefined : 'Brak lokalizacji — nie można dodać do trasy'}
                        onClick={() => {
                          if (stop) actions.addStop(stop)
                        }}
                      >
                        + Dodaj do planu
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => setSelectedId(event.id)}
                    >
                      Szczegóły i bariery
                    </button>
                    <a className="btn btn--ghost" href={event.source_url} target="_blank" rel="noreferrer">
                      Zobacz stronę
                    </a>
                  </div>
                </li>
              )
            })}

            {shownPlaces.map((place: Attraction) => {
              const planned = planStopKeys.has(`attraction:${place.id}`)
              return (
                <li
                  key={`place-${place.id}`}
                  className={`simple-card simple-card--place ${planned ? 'is-planned' : ''}`}
                >
                  <div className="simple-card__top">
                    <span className="simple-card__time">
                      {place.date_label ?? 'Godziny otwarcia: brak danych'}
                    </span>
                    <span className="simple-card__kind">{place.kind_label}</span>
                  </div>
                  <h3 className="simple-card__title">{place.name}</h3>
                  <ul className="simple-card__facts">
                    <li>
                      <strong>Gdzie:</strong> {place.address ?? 'Gdańsk'}
                      {place.distance_m != null ? ` (${formatDistance(place.distance_m)})` : ''}
                    </li>
                    <li>
                      <strong>Cena:</strong> {attractionPriceText(place)}
                    </li>
                  </ul>
                  <BarrierSummary
                    accessibility={place.accessibility}
                    rawNotes={place.accessibility_notes}
                    sourceName={place.source_name || 'OpenStreetMap'}
                    maxPills={4}
                    verbose
                  />
                  <ReservationBadge
                    itemKey={`attraction:${place.id}`}
                    reservation={asReservationInfo(place.reservation)}
                    showUnknown
                  />
                  <div className="simple-card__actions">
                    {planned ? (
                      <button
                        type="button"
                        className="btn btn--ghost"
                        onClick={() => actions.removeStop(`attraction:${place.id}`)}
                      >
                        ✓ W planie — usuń
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => actions.addStop(planStopFromAttraction(place))}
                      >
                        + Dodaj do planu
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => setSelectedId(`attraction:${place.id}`)}
                    >
                      Szczegóły i bariery
                    </button>
                    <a
                      className="btn btn--ghost"
                      href={place.website || place.source_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Zobacz stronę
                    </a>
                  </div>
                </li>
              )
            })}
          </ul>

          {totalProposals > visibleCount && (
            <button
              type="button"
              className="btn btn--ghost simple-cta"
              onClick={() => setVisibleCount((count) => count + 12)}
            >
              Pokaż więcej propozycji ({totalProposals - visibleCount} pozostało)
            </button>
          )}
        </section>
      </main>

      {openEvent && (
        <EventDetailSheet
          event={openEvent}
          focusDate={freeTime.date}
          onClose={closeSheet}
          inPlan={planStopKeys.has(`event:${openEvent.id}`)}
          onAddToPlan={(event) => {
            const stop = planStopFromEvent(event)
            if (!stop) return
            actions.addStop(stop)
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
    </>
  )
}
