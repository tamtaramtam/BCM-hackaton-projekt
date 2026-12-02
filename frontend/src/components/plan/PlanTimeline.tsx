import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { tr } from '../../i18n/runtime'
import { stopKeyFromItem } from '../../lib/dayPlanner/planResponse'
import { legModeLabel } from '../../lib/dayPlanner/travelMode'
import { buildGoogleMapsLegUrl } from '../../lib/googleMapsDirections'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import type { PlanItem, RouteLeg } from '../../types/dayPlan'
import { StopCard } from './StopCard'

const LONG_WALK_MIN = 10

function travelTitle(item: Extract<PlanItem, { kind: 'travel' }>): string {
  const lines = item.lines?.filter(Boolean).join(', ')
  if (lines) return `Dojazd liniami ${lines}`
  const sole = item.legs?.length === 1 ? item.legs[0] : null
  if (sole?.type === 'bike') return 'Dojazd rowerem'
  if (sole?.type === 'car') return 'Dojazd samochodem'
  if (sole?.type === 'walk') return 'Dojście pieszo'
  return 'Dojazd'
}

function directChipClass(type: string | undefined): string {
  if (type === 'bike') return 'walk-chip walk-chip--bike'
  if (type === 'car') return 'walk-chip walk-chip--car'
  return 'walk-chip'
}

/** Daleki odcinek pieszy → link do Google Maps (transit), żeby zobaczyć komunikację. */
function longWalkGoogleUrl(legs: RouteLeg[]): string | null {
  const leg = legs.find(
    (row) =>
      row.type === 'walk' &&
      (row.minutes ?? 0) > LONG_WALK_MIN &&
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

const HOLD_MS = 260

/** Oś czasu planu narysowana jak linia tramwajowa: szyna, przystanki, numery linii. */
export function PlanTimeline() {
  const { plan, actions } = useDayPlanner()
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)
  const listRef = useRef<HTMLOListElement>(null)
  const holdRef = useRef<number | null>(null)
  const busy = plan.status === 'loading'
  const { stops, items } = plan

  const updateScrollState = useCallback(() => {
    const el = listRef.current
    if (!el) {
      setCanPrev(false)
      setCanNext(false)
      return
    }
    const max = el.scrollWidth - el.clientWidth
    if (max <= 1) {
      setCanPrev(false)
      setCanNext(false)
      return
    }
    setCanPrev(el.scrollLeft > 2)
    setCanNext(el.scrollLeft < max - 2)
  }, [])

  const scrollStep = useCallback((direction: -1 | 1) => {
    const el = listRef.current
    if (!el) return
    const stop = el.querySelector<HTMLElement>('.dayplan__item--stop')
    const step = Math.max(stop?.offsetWidth ?? 0, Math.round(el.clientWidth * 0.55), 220)
    el.scrollBy({ left: direction * step, behavior: 'smooth' })
  }, [])

  const stopHold = useCallback(() => {
    if (holdRef.current != null) {
      window.clearInterval(holdRef.current)
      holdRef.current = null
    }
  }, [])

  const startHold = useCallback(
    (direction: -1 | 1) => {
      stopHold()
      scrollStep(direction)
      holdRef.current = window.setInterval(() => scrollStep(direction), HOLD_MS)
    },
    [scrollStep, stopHold],
  )

  useEffect(() => {
    const el = listRef.current
    if (!el) return

    updateScrollState()
    const onScroll = () => updateScrollState()
    el.addEventListener('scroll', onScroll, { passive: true })

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollState) : null
    ro?.observe(el)

    // Pionowe kółko ma przewijać stronę. Poziomo: Shift+kółko albo gest trackpada (deltaX).
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return
      if (event.shiftKey && Math.abs(event.deltaY) > 0) {
        el.scrollLeft += event.deltaY
        event.preventDefault()
        return
      }
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && Math.abs(event.deltaX) > 0) {
        el.scrollLeft += event.deltaX
        event.preventDefault()
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })

    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('wheel', onWheel)
      ro?.disconnect()
      stopHold()
    }
  }, [items.length, stopHold, updateScrollState])

  const needsControls = canPrev || canNext

  const bindHold = (direction: -1 | 1) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      startHold(direction)
    },
    onPointerUp: stopHold,
    onPointerCancel: stopHold,
    onLostPointerCapture: stopHold,
    onClick: (event: MouseEvent<HTMLButtonElement>) => event.preventDefault(),
  })

  return (
    <div className={`dayplan__scroller${needsControls ? ' has-controls' : ''}`}>
      <ol
        className="dayplan__timeline"
        ref={listRef}
        tabIndex={needsControls ? 0 : undefined}
        aria-label="Oś planu"
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            scrollStep(-1)
          } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            scrollStep(1)
          }
        }}
      >
        {items.map((item, index) => {
          const key = stopKeyFromItem(item)
          const stop = key ? stops.find((row) => row.key === key) : undefined
          const stopIndex = key ? stops.findIndex((row) => row.key === key) : -1

          if (item.kind === 'travel') {
            const legs = item.legs ?? []
            const googleUrl = longWalkGoogleUrl(legs)
            return (
              <li key={`travel-${index}-${item.depart}`} className="dayplan__item dayplan__item--travel">
                <div className="dayplan__rail" aria-hidden="true" />
                <div className="dayplan__travel" aria-label={travelTitle(item)}>
                  <div className="dayplan__travel-row">
                    <span className="dayplan__travel-time">
                      {item.depart}–{item.arrive}
                    </span>
                    <span className="dayplan__legs">
                      {legs.length > 0
                        ? legs.map((leg, legIndex) =>
                            leg.type === 'ride' ? (
                              <span
                                key={legIndex}
                                className={`line-badge line-badge--timed line-badge--${leg.mode === 'bus' ? 'bus' : 'tram'}`}
                                title={leg.headsign ? `Kierunek: ${leg.headsign}` : undefined}
                              >
                                <span className="sr-only">
                                  {leg.mode === 'bus' ? 'Autobus' : leg.mode === 'tram' ? 'Tramwaj' : 'Linia'}
                                </span>
                                <span className="line-badge__num">{leg.line}</span>
                                <span className="line-badge__min">{leg.minutes ?? 0} min</span>
                              </span>
                            ) : (
                              <span key={legIndex} className={directChipClass(leg.type)}>
                                {legModeLabel(leg.type, leg.minutes)}
                              </span>
                            ),
                          )
                        : (item.lines ?? []).map((line) => (
                            <span key={line} className="line-badge line-badge--tram">
                              {line}
                            </span>
                          ))}
                      {legs.length === 0 && (item.lines ?? []).length === 0 && (
                        <span className="walk-chip">pieszo {item.duration_min} min</span>
                      )}
                    </span>
                    {/* łączny czas tylko gdy odcinków jest kilka — przy samym spacerze byłby powtórzeniem */}
                    {legs.length > 1 && (
                      <span className="dayplan__travel-dur">razem {item.duration_min} min</span>
                    )}
                    {legs.length === 0 && (item.lines ?? []).length > 0 && (
                      <span className="dayplan__travel-dur">{item.duration_min} min</span>
                    )}
                  </div>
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
                </div>
              </li>
            )
          }

          if (item.kind === 'break') {
            return (
              <li key={`break-${index}-${item.start}`} className="dayplan__item dayplan__item--break">
                <div className="dayplan__rail" aria-hidden="true" />
                <div className="dayplan__break">
                  Przerwa {item.start}–{item.end} ({item.minutes} min)
                </div>
              </li>
            )
          }

          if (!stop) return null

          return (
            <li
              key={stop.key}
              className={`dayplan__item dayplan__item--stop dayplan__item--${item.kind} ${dragKey === stop.key ? 'is-dragging' : ''}`}
              draggable={!busy}
              onDragStart={() => setDragKey(stop.key)}
              onDragEnd={() => setDragKey(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragKey) actions.reorderStop(dragKey, stop.key)
                setDragKey(null)
              }}
            >
              <div className="dayplan__rail" aria-hidden="true">
                <span className="dayplan__stop-dot" />
              </div>
              <StopCard
                item={item}
                stop={stop}
                index={stopIndex}
                count={stops.length}
                busy={busy}
                alternatives={plan.alternatives[stop.key] ?? []}
                onMove={(direction) => actions.moveStop(stop.key, direction)}
                onPatch={(patch) => actions.patchStop(stop.key, patch)}
                onRemove={() => actions.removeStop(stop.key)}
                onSwap={(alternative) => void actions.swapStop(stop.key, alternative)}
                onReplace={() => void actions.replaceStop(stop.key)}
                onAddAlternative={(alternative) => void actions.addAlternative(alternative)}
              />
            </li>
          )
        })}
      </ol>

      {needsControls && (
        <div className="dayplan__scroll-bar" role="group" aria-label="Przewijanie osi planu">
          <button
            type="button"
            className="dayplan__scroll-btn dayplan__scroll-btn--prev"
            aria-label={tr('planScrollPrev')}
            disabled={!canPrev}
            {...bindHold(-1)}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            className="dayplan__scroll-btn dayplan__scroll-btn--next"
            aria-label={tr('planScrollNext')}
            disabled={!canNext}
            {...bindHold(1)}
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>
      )}
    </div>
  )
}
