import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Event } from '../../types/event'
import { AUDIENCE_LABELS, EVENT_GENRE_LABELS, EVENT_TYPE_LABELS } from '../../types/eventLabels'
import { BarrierDetails } from '../accessibility/BarrierInfo'
import { ReservationPanel } from '../reservation/ReservationBox'
import { formatPlaceParts, formatPrice, formatWhenDetailed, priceNoteAddsInfo } from './eventFormat'
import { useBackdropClose } from '../../lib/useBackdropClose'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type EventDetailSheetProps = {
  event: Event
  focusDate?: string
  onClose: () => void
  onAddToPlan?: (event: Event) => void
  inPlan?: boolean
}

function DetailRow({
  label,
  value,
  always = false,
}: {
  label: string
  value: string | null | undefined
  /** Kluczowe pole: zamiast ukrywać, mówimy wprost, że brak danych. */
  always?: boolean
}) {
  if (!value && !always) return null
  return (
    <div className="event-sheet__row">
      <dt>{label}</dt>
      <dd className={value ? undefined : 'is-missing'}>{value || 'brak danych'}</dd>
    </div>
  )
}

export function EventDetailSheet({
  event,
  focusDate,
  onClose,
  onAddToPlan,
  inPlan = false,
}: EventDetailSheetProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const [visible, setVisible] = useState(false)
  const backdrop = useBackdropClose(onClose)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)
  const showImage = Boolean(event.image_url) && failedImageUrl !== event.image_url

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const frame = window.requestAnimationFrame(() => setVisible(true))
    closeRef.current?.focus()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function onKey(keyboardEvent: KeyboardEvent) {
      if (keyboardEvent.key === 'Escape') {
        onClose()
        return
      }
      if (keyboardEvent.key !== 'Tab' || !panelRef.current) return
      const nodes = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (node) => node.offsetParent !== null,
      )
      if (nodes.length === 0) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (keyboardEvent.shiftKey && document.activeElement === first) {
        keyboardEvent.preventDefault()
        last.focus()
      } else if (!keyboardEvent.shiftKey && document.activeElement === last) {
        keyboardEvent.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
      opener?.focus?.()
    }
  }, [onClose])

  const typeLabel =
    EVENT_TYPE_LABELS[event.specification.event_type] ?? event.specification.event_type
  const genres = event.specification.genres
    .map((genre) => EVENT_GENRE_LABELS[genre] ?? genre)
    .filter(Boolean)
  const place = formatPlaceParts(event)
  const audience = event.audience
    .map((tag) => AUDIENCE_LABELS[tag] ?? tag)
    .filter(Boolean)

  return createPortal(
    <div
      className={`event-sheet ${visible ? 'is-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      {...backdrop}
    >
      <div className="event-sheet__panel" ref={panelRef}>
        <header className="event-sheet__head">
          <p className="event-sheet__eyebrow">{typeLabel}</p>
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
          {event.title}
        </h2>

        {showImage && (
          <figure className="event-sheet__media">
            <img
              src={event.image_url ?? undefined}
              alt={event.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFailedImageUrl(event.image_url ?? null)}
            />
          </figure>
        )}

        <dl className="event-sheet__grid event-sheet__facts">
          <DetailRow label="Kiedy" value={formatWhenDetailed(event, focusDate)} always />
          <DetailRow label="Miejsce" value={place.name} />
          <DetailRow label="Adres" value={place.address} />
          <DetailRow label="Okolica" value={place.area} />
          {!place.name && !place.address && !place.area && <DetailRow label="Miejsce" value={null} always />}
          <DetailRow label="Cena" value={formatPrice(event).replace(/^Cena: /, '')} always />
          {priceNoteAddsInfo(event.price.note, formatPrice(event)) && (
            <DetailRow label="Cena — szczegóły" value={event.price.note} />
          )}
        </dl>

        {event.description ? (
          <p className="event-sheet__desc">{event.description}</p>
        ) : (
          <p className="event-sheet__desc event-sheet__desc--missing">
            Pełny opis wydarzenia jest na stronie{event.source_name ? ` ${event.source_name}` : ''}.{' '}
            <a href={event.source_url} target="_blank" rel="noreferrer">
              Przeczytaj opis
            </a>
          </p>
        )}

        <ReservationPanel
          itemKey={`event:${event.id}`}
          reservation={event.reservation}
          sourceUrl={event.source_url}
          phone={event.contact.phone}
        />

        <BarrierDetails
          accessibility={event.accessibility}
          rawNotes={event.accessibility_notes}
          sourceName={event.source_name}
        />

        <dl className="event-sheet__grid">
          <DetailRow label="Organizator" value={event.organizer} always />
          <DetailRow
            label="Forma"
            value={
              event.is_online == null ? null : event.is_online ? 'Online' : 'Na miejscu'
            }
          />
          <DetailRow
            label="Gatunki"
            value={genres.length > 0 ? genres.join(', ') : null}
          />
          <DetailRow
            label="Dla kogo"
            value={audience.length > 0 ? audience.join(', ') : null}
          />
          <DetailRow
            label="Atrakcje"
            value={event.attractions.length > 0 ? event.attractions.join(', ') : null}
          />
          <DetailRow label="Dojazd" value={event.travel.how_to_get} />
          <DetailRow label="Komunikacja" value={event.travel.public_transport_hint} />
          <DetailRow label="Parking" value={event.travel.parking} />
          <DetailRow label="Telefon" value={event.contact.phone} />
          <DetailRow label="E-mail" value={event.contact.email} />
        </dl>

        <div className="event-sheet__actions">
          {onAddToPlan && (
            <button
              type="button"
              className="btn btn--primary"
              disabled={inPlan || event.location.latitude == null || event.location.longitude == null}
              onClick={() => onAddToPlan(event)}
              title={
                event.location.latitude == null
                  ? 'Brak współrzędnych — nie da się dodać do trasy'
                  : undefined
              }
            >
              {inPlan ? 'Już w planie' : 'Dodaj do planu'}
            </button>
          )}
          <a
            className={`btn ${onAddToPlan ? 'btn--ghost' : 'btn--primary'}`}
            href={event.source_url}
            target="_blank"
            rel="noreferrer"
          >
            Zobacz stronę
          </a>
          {event.ticket_url && (
            <a
              className="btn btn--ghost"
              href={String(event.ticket_url)}
              target="_blank"
              rel="noreferrer"
            >
              Bilety
            </a>
          )}
          {event.registration_url && (
            <a
              className="btn btn--ghost"
              href={String(event.registration_url)}
              target="_blank"
              rel="noreferrer"
            >
              Zapisy
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
