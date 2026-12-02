import { useEffect, useId, useRef, useState } from 'react'
import { useLanguage } from '../../context/language'
import { formatDistance } from '../../lib/geo'
import type { PlanAlternative, PlanAttractionItem, PlanEventItem, PlanStop } from '../../types/dayPlan'
import { asReservationInfo } from '../../types/reservation'
import { BarrierSummary } from '../accessibility/BarrierInfo'
import { ReservationBadge } from '../reservation/ReservationBox'

type StopCardProps = {
  item: PlanEventItem | PlanAttractionItem
  stop: PlanStop
  index: number
  count: number
  busy: boolean
  alternatives: PlanAlternative[]
  onMove: (direction: -1 | 1) => void
  onPatch: (patch: Partial<PlanStop>) => void
  onRemove: () => void
  onSwap: (alternative: PlanAlternative) => void
  onReplace: () => void
  /** Dodaj propozycję z planu B jako dodatkowy punkt (bez usuwania obecnego). */
  onAddAlternative?: (alternative: PlanAlternative) => void
}

function indoorText(indoor: boolean | null | undefined): string | null {
  if (indoor === true) return 'pod dachem'
  if (indoor === false) return 'na zewnątrz'
  return null
}

/** Przystanek na linii planu: godzina, co to jest, zamiana na plan B, edycja czasu. */
export function StopCard({
  item,
  stop,
  index,
  count,
  busy,
  alternatives,
  onMove,
  onPatch,
  onRemove,
  onSwap,
  onReplace,
  onAddAlternative,
}: StopCardProps) {
  const { t } = useLanguage()
  const [swapOpen, setSwapOpen] = useState(false)
  const swapRef = useRef<HTMLDivElement | null>(null)
  const menuId = useId()
  const title = item.kind === 'event' ? item.event.title : item.attraction.name
  const sourceUrl = item.kind === 'event' ? item.event.source_url : item.attraction.website || item.attraction.source_url
  const reasons = item.match_reasons?.filter(Boolean) ?? []
  const indoor = indoorText(item.indoor)

  useEffect(() => {
    if (!swapOpen) return
    function onDown(event: MouseEvent) {
      if (swapRef.current && !swapRef.current.contains(event.target as Node)) setSwapOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setSwapOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [swapOpen])

  return (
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
            disabled={busy || index <= 0}
            onClick={() => onMove(-1)}
            aria-label={`Przesuń „${title}” wcześniej`}
          >
            <span aria-hidden="true">↑</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={busy || index >= count - 1}
            onClick={() => onMove(1)}
            aria-label={`Przesuń „${title}” później`}
          >
            <span aria-hidden="true">↓</span>
          </button>
        </div>
      </div>

      <p className="dayplan__kind">
        {item.kind === 'event' ? 'Wydarzenie' : item.attraction.kind_label}
        {indoor ? `, ${indoor}` : ''}
        {stop.origin === 'manual' ? ', wybrane przez Ciebie' : ''}
      </p>
      <h3>
        {sourceUrl ? (
          <a href={sourceUrl} target="_blank" rel="noreferrer">
            {title}
          </a>
        ) : (
          title
        )}
      </h3>
      {reasons.length > 0 && <p className="dayplan__reasons">Pasuje: {reasons.join(', ')}</p>}
      <BarrierSummary
        accessibility={item.kind === 'event' ? item.event.accessibility : item.attraction.accessibility}
        rawNotes={item.kind === 'event' ? item.event.accessibility_notes : item.attraction.accessibility_notes}
        sourceName={item.kind === 'event' ? item.event.source_name : item.attraction.source_name}
        maxPills={3}
      />
      <ReservationBadge
        itemKey={stop.key}
        reservation={
          item.kind === 'event'
            ? item.event.reservation
            : asReservationInfo(item.attraction.reservation)
        }
        showUnknown
      />
      {item.end_time_estimated && <p className="dayplan__note">{t('estimatedEnd')}</p>}

      <div className="dayplan__card-actions">
        <div className="swap" ref={swapRef}>
          <button
            type="button"
            className="btn btn--ghost btn--compact"
            aria-expanded={swapOpen}
            aria-controls={menuId}
            disabled={busy}
            onClick={() => setSwapOpen((open) => !open)}
          >
            Zamień
          </button>
          {swapOpen && (
            <div className="swap__menu" id={menuId}>
              {alternatives.length > 0 ? (
                <>
                  <p className="swap__title">Plan B o podobnej porze, blisko — zamień albo dodaj:</p>
                  <ul>
                    {alternatives.map((alternative) => (
                      <li key={alternative.id} className="swap__row">
                        <button
                          type="button"
                          className="swap__option"
                          onClick={() => {
                            setSwapOpen(false)
                            onSwap(alternative)
                          }}
                        >
                          <span className="swap__option-time">{alternative.start}</span>
                          <span className="swap__option-body">
                            <span className="swap__option-title">{alternative.title}</span>
                            <span className="swap__option-meta">
                              {[
                                alternative.place,
                                formatDistance(alternative.distance_m),
                                indoorText(alternative.indoor),
                              ]
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          </span>
                          <span className="swap__option-action">Zamień</span>
                        </button>
                        {onAddAlternative && (
                          <button
                            type="button"
                            className="swap__add"
                            aria-label={`Dodaj „${alternative.title}” do planu jako kolejny punkt`}
                            title="Dodaj do planu (obecny punkt zostaje)"
                            onClick={() => {
                              setSwapOpen(false)
                              onAddAlternative(alternative)
                            }}
                          >
                            <span aria-hidden="true">+</span>
                            <span className="swap__add-text">Dodaj</span>
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="swap__title">Planer nie podał zamienników dla tego punktu.</p>
              )}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setSwapOpen(false)
                  onReplace()
                }}
              >
                Poszukaj innej propozycji
              </button>
            </div>
          )}
        </div>
        <details className="dayplan__edit">
          <summary>Zmień godziny</summary>
          <div className="dayplan__fields">
            <label className="dayplan__field">
              <span>Start</span>
              <input
                type="time"
                value={stop.preferredStart || item.start}
                disabled={busy}
                onChange={(event) =>
                  onPatch({
                    preferredStart: event.target.value || null,
                    breakBeforeMinutes: 0,
                    startUserSet: true,
                  })
                }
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
                disabled={busy}
                onChange={(event) => {
                  const visitMinutes = Math.max(15, Number(event.target.value) || 15)
                  onPatch({
                    visitMinutes,
                    visitUserSet: true,
                    visitEstimated: false,
                    visitBaseline: stop.visitUserSet ? stop.visitBaseline ?? stop.visitMinutes : stop.visitMinutes,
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
                disabled={busy}
                onChange={(event) =>
                  onPatch({ breakBeforeMinutes: Math.max(0, Number(event.target.value) || 0) })
                }
              />
            </label>
          </div>
        </details>
        <button type="button" className="link-button dayplan__remove" disabled={busy} onClick={onRemove}>
          Usuń z planu
        </button>
      </div>
    </div>
  )
}
