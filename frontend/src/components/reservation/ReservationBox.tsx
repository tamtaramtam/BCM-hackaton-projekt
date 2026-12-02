import { useEffect, useState } from 'react'
import {
  fallbackReservation,
  loadReservedKeys,
  subscribeReservedKeys,
  toggleReservedKey,
  type ReservationInfo,
  type ReservationStatus,
} from '../../types/reservation'

const STATUS_ICON: Record<ReservationStatus, string> = {
  required: '⚠',
  tickets: '🎟',
  recommended: '📅',
  not_required: '✓',
  unknown: '—',
}

function useReservedState(itemKey: string): [boolean, () => void] {
  const [reserved, setReserved] = useState(() => loadReservedKeys().has(itemKey))

  useEffect(() => {
    const sync = () => setReserved(loadReservedKeys().has(itemKey))
    sync()
    return subscribeReservedKeys(sync)
  }, [itemKey])

  return [reserved, () => toggleReservedKey(itemKey)]
}

/** Krótka etykieta na karcie propozycji lub przystanku planu. */
export function ReservationBadge({
  itemKey,
  reservation,
  showUnknown = false,
}: {
  itemKey: string
  reservation?: ReservationInfo | null
  showUnknown?: boolean
}) {
  const [reserved] = useReservedState(itemKey)
  const info = reservation ?? fallbackReservation()

  if (reserved) {
    return (
      <span className="reservation-pill reservation-pill--done" title="Oznaczone przez Ciebie jako zarezerwowane">
        <span aria-hidden="true">✓</span>
        <span>Zarezerwowano</span>
      </span>
    )
  }

  if (info.status === 'unknown' && !showUnknown) return null

  return (
    <span className={`reservation-pill reservation-pill--${info.status}`} title={info.message}>
      <span aria-hidden="true">{STATUS_ICON[info.status]}</span>
      <span>{info.label}</span>
    </span>
  )
}

/** Pełny blok komunikatu i opcji rezerwacji w oknie szczegółów wydarzenia / miejsca. */
export function ReservationPanel({
  itemKey,
  reservation,
  sourceUrl,
  phone,
}: {
  itemKey: string
  reservation?: ReservationInfo | null
  sourceUrl?: string | null
  phone?: string | null
}) {
  const [reserved, toggle] = useReservedState(itemKey)
  const info = reservation ?? fallbackReservation(sourceUrl, phone)
  const showBookingAction =
    info.action_url && info.status !== 'not_required' && info.status !== 'unknown'
  const telHref = info.contact_phone ? `tel:${info.contact_phone.replace(/[^+\d]/g, '')}` : null

  return (
    <section
      className={`reservation-card reservation-card--${reserved ? 'done' : info.status}`}
      aria-label="Rezerwacja i zapisy"
    >
      <div className="reservation-card__head">
        <h3 className="reservation-card__title">
          <span aria-hidden="true">{reserved ? '✓' : STATUS_ICON[info.status]}</span>{' '}
          {reserved ? 'Oznaczono jako zarezerwowane' : info.label}
        </h3>
        {info.basis && <span className="reservation-card__basis">{info.basis}</span>}
      </div>

      <p className="reservation-card__message">{info.message}</p>

      <div className="reservation-card__actions">
        {showBookingAction && info.action_url && (
          <a
            className="btn btn--primary btn--compact"
            href={info.action_url}
            target="_blank"
            rel="noreferrer"
          >
            {info.action_label || 'Przejdź do rezerwacji'}
          </a>
        )}
        {info.contact_email && (
          <a className="btn btn--ghost btn--compact" href={`mailto:${info.contact_email}`}>
            Wyślij zgłoszenie ({info.contact_email})
          </a>
        )}
        {telHref && info.contact_phone && (
          <a className="btn btn--ghost btn--compact" href={telHref}>
            Zadzwoń: {info.contact_phone}
          </a>
        )}
        {info.status !== 'not_required' && (
          <button
            type="button"
            className="btn btn--compact btn--ghost"
            aria-pressed={reserved}
            onClick={toggle}
          >
            {reserved ? '✓ Zarezerwowano (cofnij)' : 'Oznacz jako zarezerwowane'}
          </button>
        )}
      </div>
    </section>
  )
}

export type PlanReservationAlertItem = {
  key: string
  title: string
  reservation: ReservationInfo
}

/** Przypomnienie w panelu planu o punktach wymagających wcześniejszej rezerwacji / biletów. */
export function PlanReservationReminder({ items }: { items: PlanReservationAlertItem[] }) {
  const [reservedKeys, setReservedKeys] = useState<Set<string>>(() => loadReservedKeys())

  useEffect(() => {
    const sync = () => setReservedKeys(loadReservedKeys())
    sync()
    return subscribeReservedKeys(sync)
  }, [])

  const pending = items.filter(
    (item) =>
      (item.reservation.status === 'required' ||
        item.reservation.status === 'tickets' ||
        item.reservation.status === 'recommended') &&
      !reservedKeys.has(item.key),
  )

  if (pending.length === 0) return null

  return (
    <div className="reservation-reminder" role="region" aria-label="Przypomnienie o rezerwacji">
      <p className="reservation-reminder__title">
        <span aria-hidden="true">⚠</span> Pamiętaj o wcześniejszej rezerwacji przed wyjściem:
      </p>
      <ul className="reservation-reminder__list">
        {pending.map((item) => (
          <li key={item.key} className="reservation-reminder__row">
            <span>
              <strong>{item.title}</strong> — {item.reservation.label.toLowerCase()}
            </span>
            <span className="reservation-reminder__btns">
              {item.reservation.action_url && (
                <a href={item.reservation.action_url} target="_blank" rel="noreferrer">
                  {item.reservation.action_label || 'Zarezerwuj'}
                </a>
              )}
              <button
                type="button"
                className="link-button"
                onClick={() => toggleReservedKey(item.key)}
              >
                Już zarezerwowałem
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
