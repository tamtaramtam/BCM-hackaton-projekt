import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchPlan, formatIsoDatePl, toLocalIsoDate } from '../../api'
import { buildGoogleMapsDirectionsUrl } from '../../lib/googleMapsDirections'
import { formatHm, parseHm, rebuildPlanTimeline } from '../../lib/rebuildPlanTimeline'
import type { DayPlanResponse, PlanItem, PlanStop } from '../../types/dayPlan'
import type { MapRange } from '../../types/mapRange'
import { PlanRouteMap } from './PlanRouteMap'

type DayPlanPanelProps = {
  mapRange: MapRange
  date?: string
  stops: PlanStop[]
  items: PlanItem[]
  warnings: string[]
  summary: string | null
  loading: boolean
  error: string | null
  onStopsChange: (stops: PlanStop[]) => void
  onPlanBuilt: (payload: {
    items: PlanItem[]
    warnings: string[]
    summary: string | null
    date: string
    start: { lat: number; lon: number; name: string }
  }) => void
  onClear: () => void
  onLoading: (value: boolean) => void
  onError: (message: string | null) => void
}

function itemTitle(item: PlanItem): string {
  if (item.kind === 'event') return item.event.title
  if (item.kind === 'attraction') return item.attraction.name
  if (item.kind === 'travel') {
    const lines = item.lines?.filter(Boolean).join(', ')
    return lines ? `Dojazd liniami ${lines}` : 'Dojazd'
  }
  return 'Przerwa'
}

function stopsLabel(count: number): string {
  if (count === 0) return 'brak punktów'
  if (count === 1) return '1 punkt'
  const last = count % 10
  const lastTwo = count % 100
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${count} punkty`
  return `${count} punktów`
}

function stopKeyFromItem(item: PlanItem): string | null {
  if (item.kind === 'event') return `event:${item.event.id}`
  if (item.kind === 'attraction') return `attraction:${item.attraction.id}`
  return null
}

export function DayPlanPanel({
  mapRange,
  date,
  stops,
  items,
  warnings: _warnings,
  summary,
  loading,
  error,
  onStopsChange,
  onPlanBuilt,
  onClear,
  onLoading,
  onError,
}: DayPlanPanelProps) {
  const planDate = date || toLocalIsoDate()
  const [autoBusy, setAutoBusy] = useState(false)
  const [timeFrom, setTimeFrom] = useState('10:00')
  const [dragKey, setDragKey] = useState<string | null>(null)
  const rebuildTimer = useRef<number | null>(null)

  const start = useMemo(
    () => ({
      lat: mapRange.lat,
      lon: mapRange.lon,
      name: mapRange.label || 'Start',
    }),
    [mapRange],
  )

  const googleMapsUrl = useMemo(
    () =>
      buildGoogleMapsDirectionsUrl({
        start,
        stops,
        items,
        travelMode: 'transit',
      }),
    [start, stops, items],
  )

  async function rebuildFromStops(nextStops: PlanStop[], nextTimeFrom = timeFrom) {
    onLoading(true)
    onError(null)
    try {
      const result = await rebuildPlanTimeline({
        stops: nextStops,
        date: planDate,
        start,
        timeFrom: nextTimeFrom,
      })
      onPlanBuilt({
        items: result.items,
        warnings: result.warnings,
        summary: null,
        date: planDate,
        start,
      })
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Nie udało się przeliczyć planu')
    } finally {
      onLoading(false)
    }
  }

  function scheduleRebuild(nextStops: PlanStop[], nextTimeFrom = timeFrom) {
    if (rebuildTimer.current) window.clearTimeout(rebuildTimer.current)
    rebuildTimer.current = window.setTimeout(() => {
      void rebuildFromStops(nextStops, nextTimeFrom)
    }, 350)
  }

  useEffect(() => {
    return () => {
      if (rebuildTimer.current) window.clearTimeout(rebuildTimer.current)
    }
  }, [])

  function updateStops(next: PlanStop[], rebuild: 'now' | 'debounce' | 'none' = 'now') {
    onStopsChange(next)
    if (rebuild === 'now') void rebuildFromStops(next)
    if (rebuild === 'debounce') scheduleRebuild(next)
  }

  function moveStop(key: string, direction: -1 | 1) {
    const index = stops.findIndex((stop) => stop.key === key)
    if (index < 0) return
    const target = index + direction
    if (target < 0 || target >= stops.length) return
    const next = [...stops]
    const [row] = next.splice(index, 1)
    next.splice(target, 0, row)
    updateStops(next, 'now')
  }

  function patchStop(key: string, patch: Partial<PlanStop>, rebuild: 'now' | 'debounce' = 'debounce') {
    const next = stops.map((stop) => (stop.key === key ? { ...stop, ...patch } : stop))
    updateStops(next, rebuild)
  }

  function removeStop(key: string) {
    updateStops(
      stops.filter((stop) => stop.key !== key),
      'now',
    )
  }

  function onDropOn(targetKey: string) {
    if (!dragKey || dragKey === targetKey) {
      setDragKey(null)
      return
    }
    const from = stops.findIndex((stop) => stop.key === dragKey)
    const to = stops.findIndex((stop) => stop.key === targetKey)
    if (from < 0 || to < 0) {
      setDragKey(null)
      return
    }
    const next = [...stops]
    const [row] = next.splice(from, 1)
    next.splice(to, 0, row)
    setDragKey(null)
    updateStops(next, 'now')
  }

  async function autoPlan() {
    setAutoBusy(true)
    onLoading(true)
    onError(null)
    try {
      const response: DayPlanResponse = await fetchPlan({
        start: { lat: start.lat, lon: start.lon, name: start.name },
        date: planDate,
        time_from: timeFrom,
        time_to: '22:00',
        include_attractions: true,
        max_items: 4,
        weather_aware: true,
      })
      const nextStops: PlanStop[] = []
      for (const item of response.items) {
        if (item.kind === 'event') {
          const lat = item.event.location.latitude
          const lon = item.event.location.longitude
          if (lat == null || lon == null) continue
          const startMin = parseHm(item.start)
          const endMin = parseHm(item.end)
          nextStops.push({
            key: `event:${item.event.id}`,
            kind: 'event',
            refId: item.event.id,
            title: item.event.title,
            lat,
            lon,
            preferredStart: item.start,
            visitMinutes:
              startMin != null && endMin != null ? Math.max(15, endMin - startMin) : 90,
            event: item.event,
          })
        }
        if (item.kind === 'attraction') {
          const startMin = parseHm(item.start)
          const endMin = parseHm(item.end)
          nextStops.push({
            key: `attraction:${item.attraction.id}`,
            kind: 'attraction',
            refId: item.attraction.id,
            title: item.attraction.name,
            lat: item.attraction.latitude,
            lon: item.attraction.longitude,
            preferredStart: item.start,
            visitMinutes:
              startMin != null && endMin != null
                ? Math.max(15, endMin - startMin)
                : (item.attraction.visit_minutes ?? 60),
            attraction: item.attraction,
          })
        }
      }
      const planStart = {
        lat: response.start.lat,
        lon: response.start.lon,
        name: response.start.name || start.name,
      }
      onStopsChange(nextStops)
      // Przelicz dojazdy przez /api/transit/route (ORS po drogach) — odpowiedź /api/plan
      // bywa bez path, gdy brakuje rozkładu ZTM.
      if (nextStops.length > 0) {
        const rebuilt = await rebuildPlanTimeline({
          stops: nextStops,
          date: response.date || planDate,
          start: planStart,
          timeFrom,
        })
        onPlanBuilt({
          items: rebuilt.items,
          warnings: [...(response.warnings ?? []), ...rebuilt.warnings],
          summary: response.summary,
          date: response.date,
          start: planStart,
        })
      } else {
        onPlanBuilt({
          items: response.items,
          warnings: response.warnings ?? [],
          summary: response.summary,
          date: response.date,
          start: planStart,
        })
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Nie udało się ułożyć planu')
    } finally {
      setAutoBusy(false)
      onLoading(false)
    }
  }

  return (
    <section className="ws-panel ws-dayplan" aria-labelledby="dayplan-title">
      <header className="ws-panel__head">
        <div>
          <h2 id="dayplan-title">Plan dnia</h2>
          <p className="ws-panel__source">{formatIsoDatePl(planDate)}</p>
        </div>
        <p className="ws-panel__meta" aria-live="polite">
          {loading ? 'Przeliczam…' : stopsLabel(stops.length)}
        </p>
      </header>

      <div className="dayplan__toolbar">
        <label className="dayplan__time-from">
          <span>Zaczynam o</span>
          <input
            type="time"
            value={timeFrom}
            disabled={loading}
            onChange={(event) => {
              const next = event.target.value || '10:00'
              setTimeFrom(next)
              if (stops.length > 0) scheduleRebuild(stops, next)
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn--primary"
          disabled={loading || autoBusy}
          onClick={() => void autoPlan()}
        >
          {autoBusy ? 'Układam plan…' : 'Ułóż plan za mnie'}
        </button>
        <div className="dayplan__toolbar-secondary">
          {googleMapsUrl ? (
            <a className="btn btn--ghost btn--compact" href={googleMapsUrl} target="_blank" rel="noreferrer">
              Trasa w Google Maps
            </a>
          ) : (
            <button type="button" className="btn btn--ghost btn--compact" disabled>
              Trasa w Google Maps
            </button>
          )}
          <button
            type="button"
            className="btn btn--ghost btn--compact"
            disabled={loading || (stops.length === 0 && items.length === 0)}
            onClick={onClear}
          >
            Wyczyść plan
          </button>
        </div>
      </div>

      {error && <p className="ws-banner ws-banner--warn">{error}</p>}

      <div className="dayplan__body">
        <div className="dayplan__scroll">
          {summary && <p className="dayplan__summary">{summary}</p>}
          {stops.length > 1 && (
            <p className="dayplan__hint">
              Kolejność zmienisz strzałkami albo przeciągając punkt. Dojazdy przeliczą się same.
            </p>
          )}
          <ol className="dayplan__timeline">
            {items.length === 0 && !loading && (
              <li className="dayplan__empty">
                <p>Twój plan jest pusty.</p>
                <p>
                  Dodaj wydarzenie albo miejsce z listy propozycji albo kliknij „Ułóż plan za mnie” —
                  ułożymy dzień z dojazdem komunikacją miejską.
                </p>
              </li>
            )}
            {items.map((item, index) => {
              const key = stopKeyFromItem(item)
              const stop = key ? stops.find((row) => row.key === key) : null
              const stopIndex = key ? stops.findIndex((row) => row.key === key) : -1
  
              if (item.kind === 'travel') {
                const legs = item.legs ?? []
                return (
                  <li key={`travel-${index}-${item.depart}`} className="dayplan__item dayplan__item--travel">
                    <div className="dayplan__rail" aria-hidden="true" />
                    <div className="dayplan__travel">
                      <span className="dayplan__travel-time">
                        {item.depart}–{item.arrive}
                      </span>
                      <span className="dayplan__legs">
                        {legs.length > 0
                          ? legs.map((leg, legIndex) =>
                              leg.type === 'ride' ? (
                                <span
                                  key={legIndex}
                                  className={`line-badge line-badge--${leg.mode === 'bus' ? 'bus' : 'tram'}`}
                                  title={leg.headsign ? `Kierunek: ${leg.headsign}` : undefined}
                                >
                                  <span className="sr-only">
                                    {leg.mode === 'bus' ? 'Autobus' : leg.mode === 'tram' ? 'Tramwaj' : 'Linia'}
                                  </span>
                                  {leg.line}
                                </span>
                              ) : (
                                <span key={legIndex} className="walk-chip">
                                  pieszo {leg.minutes ?? 0} min
                                </span>
                              ),
                            )
                          : (item.lines ?? []).map((line) => (
                              <span key={line} className="line-badge line-badge--tram">
                                {line}
                              </span>
                            ))}
                        {legs.length === 0 && (item.lines ?? []).length === 0 && (
                          <span className="walk-chip">pieszo</span>
                        )}
                      </span>
                      <span className="dayplan__travel-dur">{item.duration_min} min</span>
                    </div>
                  </li>
                )
              }
  
              if (item.kind === 'break' && stop) {
                return (
                  <li key={`break-${index}-${item.start}`} className="dayplan__item dayplan__item--break">
                    <div className="dayplan__rail" aria-hidden="true" />
                    <div className="dayplan__break">
                      <span>
                        Przerwa {item.start}–{item.end}
                      </span>
                      <label className="dayplan__field dayplan__field--inline">
                        <span>minut</span>
                        <input
                          type="number"
                          min={0}
                          max={240}
                          step={5}
                          value={stop.breakBeforeMinutes ?? item.minutes}
                          disabled={loading}
                          onChange={(event) => {
                            const minutes = Math.max(0, Number(event.target.value) || 0)
                            patchStop(stop.key, {
                              breakBeforeMinutes: minutes,
                              // godzina startu = przyjazd + przerwa; czyścimy preferred, by nie walczył
                              preferredStart: null,
                            })
                          }}
                        />
                      </label>
                    </div>
                  </li>
                )
              }
  
              if ((item.kind === 'event' || item.kind === 'attraction') && stop) {
                return (
                  <li
                    key={stop.key}
                    className={`dayplan__item dayplan__item--stop dayplan__item--${item.kind} ${dragKey === stop.key ? 'is-dragging' : ''}`}
                    draggable={!loading}
                    onDragStart={() => setDragKey(stop.key)}
                    onDragEnd={() => setDragKey(null)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => onDropOn(stop.key)}
                  >
                    <div className="dayplan__rail" aria-hidden="true">
                      <span className="dayplan__stop-dot" />
                    </div>
                    <div className="dayplan__card">
                      <div className="dayplan__card-top">
                        <p className="dayplan__clock">
                          {item.start}
                          <span>
                            –{item.end}
                            {item.end_time_estimated ? '*' : ''}
                          </span>
                        </p>
                        <div className="dayplan__reorder">
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={loading || stopIndex <= 0}
                            onClick={() => moveStop(stop.key, -1)}
                            aria-label={`Przesuń „${stop.title}” wyżej`}
                          >
                            <span aria-hidden="true">↑</span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={loading || stopIndex >= stops.length - 1}
                            onClick={() => moveStop(stop.key, 1)}
                            aria-label={`Przesuń „${stop.title}” niżej`}
                          >
                            <span aria-hidden="true">↓</span>
                          </button>
                        </div>
                      </div>
                      <p className="dayplan__kind">{item.kind === 'event' ? 'Wydarzenie' : 'Miejsce'}</p>
                      <h3>{stop.title}</h3>
                      {item.end_time_estimated && (
                        <p className="dayplan__note">
                          * Koniec szacowany — źródło nie podaje godziny zakończenia.
                        </p>
                      )}
                      <details className="dayplan__edit">
                        <summary>Zmień godzinę i czas pobytu</summary>
                        <div className="dayplan__fields">
                          <label className="dayplan__field">
                            <span>Start</span>
                            <input
                              type="time"
                              value={stop.preferredStart || item.start}
                              disabled={loading}
                              onChange={(event) => {
                                const value = event.target.value || null
                                patchStop(stop.key, {
                                  preferredStart: value,
                                  breakBeforeMinutes: 0,
                                })
                              }}
                            />
                          </label>
                          <label className="dayplan__field">
                            <span>Pobyt (min)</span>
                            <input
                              type="number"
                              min={15}
                              max={360}
                              step={5}
                              value={stop.visitMinutes}
                              disabled={loading}
                              onChange={(event) => {
                                patchStop(stop.key, {
                                  visitMinutes: Math.max(15, Number(event.target.value) || 15),
                                })
                              }}
                            />
                          </label>
                          <label className="dayplan__field">
                            <span>Przerwa przed (min)</span>
                            <input
                              type="number"
                              min={0}
                              max={240}
                              step={5}
                              value={stop.breakBeforeMinutes ?? 0}
                              disabled={loading}
                              onChange={(event) => {
                                patchStop(stop.key, {
                                  breakBeforeMinutes: Math.max(0, Number(event.target.value) || 0),
                                })
                              }}
                            />
                          </label>
                        </div>
                      </details>
                      <button type="button" className="link-button dayplan__remove" onClick={() => removeStop(stop.key)}>
                        Usuń z planu
                      </button>
                    </div>
                  </li>
                )
              }
  
              // przerwa bez powiązanego punktu (np. z automatycznego planu) — tylko podgląd
              return (
                <li
                  key={`${item.kind}-${index}-${formatHm(index)}`}
                  className={`dayplan__item dayplan__item--${item.kind}`}
                >
                  <div className="dayplan__rail" aria-hidden="true" />
                  <div className="dayplan__break">
                    <span>
                      {item.kind === 'break'
                        ? `Przerwa ${item.start}–${item.end} (${item.minutes} min)`
                        : itemTitle(item)}
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>

        <div className="dayplan__map">
          <PlanRouteMap items={items} start={start} />
        </div>
      </div>
    </section>
  )
}
