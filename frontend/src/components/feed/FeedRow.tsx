import { useState, type ReactNode } from 'react'
import type { AccessibilitySummary } from '../../types/accessibility'
import type { ReservationInfo } from '../../types/reservation'
import { BarrierSummary } from '../accessibility/BarrierInfo'
import { ReservationBadge } from '../reservation/ReservationBox'

export type FeedRowProps = {
  itemKey: string
  variant: 'event' | 'place'
  /** Kolumna czasu: duża godzina albo krótki opis („do 18:00”, „cały dzień”). */
  time: ReactNode
  kind: string
  title: string
  meta: Array<string | null | undefined>
  price: string
  distance?: string | null
  imageUrl?: string | null
  accessibility?: AccessibilitySummary | null
  accessibilityNotes?: string | null
  reservation?: ReservationInfo | null
  sourceName?: string | null
  active?: boolean
  planned: boolean
  /** Etykieta przycisku dodawania, gdy inna niż „Dodaj” (np. „Zaplanuj na 5.12”). */
  addLabel?: string
  /** Powód, dla którego nie da się dodać (np. brak lokalizacji w źródle). */
  addDisabledReason?: string | null
  onOpen: () => void
  onAdd: () => void
  onRemove: () => void
}

/** Karta propozycji w siatce: opcjonalne zdjęcie, kategoria i godzina, tytuł i miejsce, cena i „+” na dole. */
export function FeedRow({
  itemKey,
  variant,
  time,
  kind,
  title,
  meta,
  price,
  distance,
  imageUrl,
  accessibility,
  accessibilityNotes,
  reservation,
  sourceName,
  active = false,
  planned,
  addLabel,
  addDisabledReason,
  onOpen,
  onAdd,
  onRemove,
}: FeedRowProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const showImage = Boolean(imageUrl) && failedUrl !== imageUrl
  const metaLines = meta.filter(Boolean) as string[]
  return (
    <li
      className={`feed-card feed-card--${variant}${showImage ? '' : ' feed-card--no-media'} ${active ? 'is-active' : ''} ${planned ? 'is-planned' : ''}`}
    >
      <button type="button" className="feed-card__open" onClick={onOpen} aria-expanded={active}>
        {showImage && (
          <span className="feed-card__media">
            <img
              src={imageUrl ?? undefined}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFailedUrl(imageUrl ?? null)}
            />
          </span>
        )}
        <span className="feed-card__content">
          <span className="feed-card__top">
            <span className="feed-card__kind">{kind}</span>
            <span className="feed-card__time">{time}</span>
          </span>
          <span className="feed-card__title">{title}</span>
          <span className="feed-card__details">
            {metaLines[0] && <span className="feed-card__meta">{metaLines[0]}</span>}
            {distance ? (
              <span className="feed-card__distance">{distance}</span>
            ) : (
              metaLines[1] && <span className="feed-card__meta">{metaLines[1]}</span>
            )}
          </span>
          <span className="feed-card__extras">
            <BarrierSummary
              accessibility={accessibility}
              rawNotes={accessibilityNotes}
              sourceName={sourceName}
              maxPills={8}
            />
            <ReservationBadge itemKey={itemKey} reservation={reservation} />
          </span>
        </span>
      </button>
      <div className="feed-card__foot">
        <span className="feed-card__price">{price}</span>
        {planned ? (
          <button
            type="button"
            className="feed-card__add is-planned"
            onClick={onRemove}
            aria-label={`„${title}” jest w planie. Usuń z planu`}
          >
            <span aria-hidden="true">✓</span>
            <span className="feed-card__add-text">W planie</span>
          </button>
        ) : (
          <button
            type="button"
            className={`feed-card__add ${addLabel ? 'feed-card__add--wide' : ''}`}
            onClick={onAdd}
            disabled={Boolean(addDisabledReason)}
            title={addDisabledReason ?? undefined}
            aria-label={
              addDisabledReason
                ? `Nie można dodać „${title}”: ${addDisabledReason}`
                : `${addLabel ?? 'Dodaj do planu'}: „${title}”`
            }
          >
            <span aria-hidden="true">+</span>
            {addLabel && <span className="feed-card__add-text">{addLabel}</span>}
          </button>
        )}
      </div>
    </li>
  )
}
