import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchPlan, toLocalIsoDate } from '../../api'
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
    return lines ? `Dojazd · ${lines}` : 'Dojazd'
  }
  return 'Przerwa'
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
        summary:
          nextStops.length > 0
            ? `Plan: ${nextStops.length} punkt(ów) · start ${nextTimeFrom}`
            : null,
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
          <p className="ws-panel__source">{planDate}</p>
        </div>
        <p className="ws-panel__meta">{loading ? '…' : `${stops.length} pkt`}</p>
      </header>

      <div className="dayplan__toolbar">
        <label className="dayplan__time-from">
          <span>Start dnia</span>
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
          className="btn btn--primary btn--compact"
          disabled={loading || autoBusy}
          onClick={() => void autoPlan()}
        >
          {autoBusy ? 'Układam…' : 'Ułóż automatycznie'}
        </button>
        {googleMapsUrl ? (
          <a
            className="btn btn--ghost btn--compact"
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
          >
            Otwórz w Google Maps
          </a>
        ) : (
          <button type="button" className="btn btn--ghost btn--compact" disabled>
            Otwórz w Google Maps
          </button>
        )}
        <button
          type="button"
          className="btn btn--ghost btn--compact"
          disabled={loading || (stops.length === 0 && items.length === 0)}
          onClick={onClear}
        >
          Wyczyść
        </button>
      </div>

      {error && <p className="ws-banner ws-banner--warn">{error}</p>}
      {summary && <p className="dayplan__summary">{summary}</p>}
      <p className="dayplan__hint">
        Przeciągnij punkty albo ↑↓ · zmień godzinę startu — dojazd przesunie się razem z wydarzeniem
        (wyjazd możliwie późno).
      </p>

      <div className="dayplan__body">
        <ol className="dayplan__timeline">
          {items.length === 0 && !loading && (
            <li className="dayplan__empty">
              Dodaj wydarzenie lub atrakcję z listy albo ułóż plan automatycznie.
            </li>
          )}
          {items.map((item, index) => {
            const key = stopKeyFromItem(item)
            const stop = key ? stops.find((row) => row.key === key) : null
            const stopIndex = key ? stops.findIndex((row) => row.key === key) : -1

            if (item.kind === 'travel') {
              return (
                <li
                  key={`travel-${index}-${item.depart}`}
                  className="dayplan__item dayplan__item--travel"
                >
                  <div className="dayplan__rail" aria-hidden="true" />
                  <div className="dayplan__card dayplan__card--muted">
                    <p className="dayplan__kind">Dojazd</p>
                    <h3>{itemTitle(item)}</h3>
                    <p className="dayplan__meta">
                      {item.depart} → {item.arrive} · {item.duration_min} min
                    </p>
                  </div>
                </li>
              )
            }

            if (item.kind === 'break' && stop) {
              return (
                <li
                  key={`break-${index}-${item.start}`}
                  className="dayplan__item dayplan__item--break"
                >
                  <div className="dayplan__rail" aria-hidden="true" />
                  <div className="dayplan__card">
                    <p className="dayplan__kind">Przerwa</p>
                    <h3>
                      {item.start} → {item.end}
                    </h3>
                    <label className="dayplan__field">
                      <span>Czas przerwy (min)</span>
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
                  className={`dayplan__item dayplan__item--${item.kind} ${dragKey === stop.key ? 'is-dragging' : ''}`}
                  draggable={!loading}
                  onDragStart={() => setDragKey(stop.key)}
                  onDragEnd={() => setDragKey(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => onDropOn(stop.key)}
                >
                  <div className="dayplan__rail" aria-hidden="true" />
                  <div className="dayplan__card">
                    <div className="dayplan__card-top">
                      <p className="dayplan__kind">
                        {item.kind === 'event' ? 'Wydarzenie' : 'Atrakcja'}
                      </p>
                      <div className="dayplan__reorder">
                        <button
                          type="button"
                          className="dayplan__icon-btn"
                          disabled={loading || stopIndex <= 0}
                          onClick={() => moveStop(stop.key, -1)}
                          aria-label="Wyżej"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="dayplan__icon-btn"
                          disabled={loading || stopIndex >= stops.length - 1}
                          onClick={() => moveStop(stop.key, 1)}
                          aria-label="Niżej"
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                    <h3>{stop.title}</h3>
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
                        <span>Wizyta (min)</span>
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
                    <p className="dayplan__meta">
                      Na osi: {item.start} → {item.end}
                      {item.end_time_estimated ? ' · koniec szacowany' : ''}
                    </p>
                    <button
                      type="button"
                      className="dayplan__remove"
                      onClick={() => removeStop(stop.key)}
                    >
                      Usuń
                    </button>
                  </div>
                </li>
              )
            }

            // break bez powiązanego stopu (np. z auto planu) — tylko podgląd
            return (
              <li
                key={`${item.kind}-${index}-${formatHm(index)}`}
                className={`dayplan__item dayplan__item--${item.kind}`}
              >
                <div className="dayplan__rail" aria-hidden="true" />
                <div className="dayplan__card dayplan__card--muted">
                  <p className="dayplan__kind">
                    {item.kind === 'break' ? 'Przerwa' : item.kind}
                  </p>
                  <h3>{itemTitle(item)}</h3>
                  <p className="dayplan__meta">
                    {item.kind === 'break'
                      ? `${item.start} → ${item.end} · ${item.minutes} min`
                      : ''}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>

        <div className="dayplan__map">
          <PlanRouteMap items={items} start={start} />
        </div>
      </div>
    </section>
  )
}
