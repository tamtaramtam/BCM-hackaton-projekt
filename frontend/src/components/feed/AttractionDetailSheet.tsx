import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Attraction } from '../../api'

type AttractionDetailSheetProps = {
  attraction: Attraction
  onClose: () => void
  onAddToPlan?: (attraction: Attraction) => void
  inPlan?: boolean
}

function DetailRow({
  label,
  value,
  always = false,
}: {
  label: string
  value: string | null | undefined
  /** Kluczowe pole: zamiast ukrywać, mówimy wprost, że źródło go nie podaje. */
  always?: boolean
}) {
  if (!value && !always) return null
  return (
    <div className="event-sheet__row">
      <dt>{label}</dt>
      <dd className={value ? undefined : 'is-missing'}>{value || 'brak danych w źródle'}</dd>
    </div>
  )
}

function formatAttractionPrice(attraction: Attraction): string {
  if (attraction.is_free === true) return 'Wstęp wolny'
  if (attraction.is_free === false) return 'Płatne (wg OSM)'
  return 'Cena: brak danych'
}

function indoorLabel(attraction: Attraction): string | null {
  if (attraction.indoor === true) return 'W środku'
  if (attraction.indoor === false) return 'Na zewnątrz'
  return null
}

export function AttractionDetailSheet({
  attraction,
  onClose,
  onAddToPlan,
  inPlan = false,
}: AttractionDetailSheetProps) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setVisible(true))
    closeRef.current?.focus()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const link = attraction.website || attraction.source_url

  return createPortal(
    <div
      className={`event-sheet ${visible ? 'is-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(mouseEvent) => {
        if (mouseEvent.target === mouseEvent.currentTarget) onClose()
      }}
    >
      <div className="event-sheet__panel">
        <header className="event-sheet__head">
          <p className="event-sheet__eyebrow">{attraction.kind_label}</p>
          <button
            ref={closeRef}
            type="button"
            className="event-sheet__close"
            onClick={onClose}
            aria-label="Zamknij szczegóły"
          >
            ×
          </button>
        </header>

        <h2 id={titleId} className="event-sheet__title">
          {attraction.name}
        </h2>

        <div className="event-sheet__hero-meta">
          <p>
            <strong>{attraction.date_label ?? 'Stałe miejsce'}</strong>
          </p>
          <p>{attraction.address ?? 'Gdańsk'}</p>
          <p className="event-sheet__price">{formatAttractionPrice(attraction)}</p>
        </div>

        <dl className="event-sheet__grid">
          <DetailRow label="Źródło" value={attraction.source_name || 'OpenStreetMap'} />
          <DetailRow
            label="Odległość"
            value={
              attraction.distance_m != null
                ? attraction.distance_m < 1000
                  ? `${Math.round(attraction.distance_m)} m`
                  : `${(attraction.distance_m / 1000).toFixed(1)} km`
                : null
            }
          />
          <DetailRow label="Godziny (OSM)" value={attraction.opening_hours_raw} always />
          <DetailRow label="Status dnia" value={attraction.date_label} />
          <DetailRow label="Pod dachem" value={indoorLabel(attraction)} always />
          <DetailRow
            label="Czas wizyty"
            value={
              attraction.visit_minutes != null
                ? `ok. ${attraction.visit_minutes} min`
                : null
            }
          />
          <DetailRow label="Dostępność" value={attraction.accessibility_notes} always />
          <DetailRow label="Telefon" value={attraction.phone} />
        </dl>

        <div className="event-sheet__actions">
          {onAddToPlan && (
            <button
              type="button"
              className="btn btn--primary"
              disabled={inPlan}
              onClick={() => onAddToPlan(attraction)}
            >
              {inPlan ? 'Już w planie' : 'Dodaj do planu'}
            </button>
          )}
          <a
            className={`btn ${onAddToPlan ? 'btn--ghost' : 'btn--primary'}`}
            href={link}
            target="_blank"
            rel="noreferrer"
          >
            {attraction.website ? 'Strona miejsca' : 'OpenStreetMap'}
          </a>
          {attraction.website && (
            <a
              className="btn btn--ghost"
              href={attraction.source_url}
              target="_blank"
              rel="noreferrer"
            >
              OSM
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
