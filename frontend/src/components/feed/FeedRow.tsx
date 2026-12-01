import type { ReactNode } from 'react'

export type FeedRowProps = {
  variant: 'event' | 'place'
  /** Kolumna czasu: duża godzina albo krótki opis („do 18:00”, „cały dzień”). */
  time: ReactNode
  kind: string
  title: string
  meta: Array<string | null | undefined>
  price: string
  distance?: string | null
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

/** Wiersz listy jak w rozkładzie jazdy: godzina, co i gdzie, cena, przycisk „+”. */
export function FeedRow({
  variant,
  time,
  kind,
  title,
  meta,
  price,
  distance,
  active = false,
  planned,
  addLabel,
  addDisabledReason,
  onOpen,
  onAdd,
  onRemove,
}: FeedRowProps) {
  const metaLines = meta.filter(Boolean) as string[]
  return (
    <li className={`feed-row feed-row--${variant} ${active ? 'is-active' : ''} ${planned ? 'is-planned' : ''}`}>
      <button type="button" className="feed-row__open" onClick={onOpen}>
        <span className="feed-row__time">{time}</span>
        <span className="feed-row__body">
          <span className="feed-row__kind">{kind}</span>
          <span className="feed-row__title">{title}</span>
          {metaLines.map((line, index) => (
            <span key={index} className="feed-row__meta">
              {line}
            </span>
          ))}
        </span>
      </button>
      <div className="feed-row__side">
        <span className="feed-row__price">{price}</span>
        {distance && <span className="feed-row__distance">{distance}</span>}
        {planned ? (
          <button
            type="button"
            className="feed-row__add is-planned"
            onClick={onRemove}
            aria-label={`„${title}” jest w planie. Usuń z planu`}
          >
            <span aria-hidden="true">✓</span>
            <span className="feed-row__add-text">W planie</span>
          </button>
        ) : (
          <button
            type="button"
            className={`feed-row__add ${addLabel ? 'feed-row__add--wide' : ''}`}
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
            {addLabel && <span className="feed-row__add-text">{addLabel}</span>}
          </button>
        )}
      </div>
    </li>
  )
}
