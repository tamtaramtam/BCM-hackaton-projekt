import { useEffect, useRef, useState } from 'react'
import { stopKeyFromItem } from '../../lib/dayPlanner/planResponse'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import type { PlanItem } from '../../types/dayPlan'
import { StopCard } from './StopCard'

function travelTitle(item: Extract<PlanItem, { kind: 'travel' }>): string {
  const lines = item.lines?.filter(Boolean).join(', ')
  return lines ? `Dojazd liniami ${lines}` : 'Dojazd'
}

/** Oś czasu planu narysowana jak linia tramwajowa: szyna, przystanki, numery linii. */
export function PlanTimeline() {
  const { plan, actions } = useDayPlanner()
  const [dragKey, setDragKey] = useState<string | null>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const busy = plan.status === 'loading'
  const { stops, items } = plan

  useEffect(() => {
    const el = listRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      el.scrollLeft += event.deltaY
      event.preventDefault()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <ol className="dayplan__timeline" ref={listRef}>
      {items.map((item, index) => {
        const key = stopKeyFromItem(item)
        const stop = key ? stops.find((row) => row.key === key) : undefined
        const stopIndex = key ? stops.findIndex((row) => row.key === key) : -1

        if (item.kind === 'travel') {
          const legs = item.legs ?? []
          return (
            <li key={`travel-${index}-${item.depart}`} className="dayplan__item dayplan__item--travel">
              <div className="dayplan__rail" aria-hidden="true" />
              <div className="dayplan__travel" aria-label={travelTitle(item)}>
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
  )
}
