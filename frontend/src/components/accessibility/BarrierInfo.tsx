import {
  fallbackAccessibility,
  type AccessibilitySummary,
  type BarrierItem,
  type BarrierStatus,
} from '../../types/accessibility'

const STATUS_ICON: Record<BarrierStatus, string> = {
  available: '✓',
  limited: '~',
  barrier: '⚠',
  unknown: '—',
}

const STATUS_SR: Record<BarrierStatus, string> = {
  available: 'Dostępne: ',
  limited: 'Częściowo: ',
  barrier: 'Bariera: ',
  unknown: 'Brak danych: ',
}

const SHORT_PILL_LABELS: Record<string, Partial<Record<BarrierStatus, string>>> = {
  stairs: {
    available: 'Bez schodów',
    limited: 'Częściowo bez schodów',
    barrier: 'Są schody',
  },
  elevator: {
    available: 'Winda',
    barrier: 'Brak windy',
  },
  toilet: {
    available: 'Toaleta OzN',
    limited: 'Toaleta na miejscu',
    barrier: 'Brak toalety OzN',
  },
  hearing_loop: {
    available: 'Pętla indukcyjna',
    barrier: 'Brak pętli',
  },
  wheelchair: {
    available: 'Dla wózków',
    limited: 'Częściowo dla wózków',
    barrier: 'Niedostępne dla wózków',
  },
  sign_language: {
    available: 'PJM',
    barrier: 'Brak PJM',
  },
  audio_description: {
    available: 'Audiodeskrypcja',
    barrier: 'Brak audiodeskrypcji',
  },
  captions: {
    available: 'Napisy',
  },
  easy_read: {
    available: 'Tekst łatwy (ETR)',
    limited: 'ETR w przygotowaniu',
  },
  quiet_support: {
    available: 'Słuchawki wyciszające',
  },
  changing_table: {
    available: 'Przewijak',
  },
  accessible_parking: {
    available: 'Parking OzN',
  },
}

function compactText(item: BarrierItem): string {
  return SHORT_PILL_LABELS[item.key]?.[item.status] ?? item.text
}

function pickSummaryItems(summary: AccessibilitySummary): BarrierItem[] {
  const knownCore = summary.core.filter((item) => item.status !== 'unknown')
  const stairs = summary.core.find((item) => item.key === 'stairs')
  const knownExtras = summary.extras.filter((item) => {
    if (item.status === 'unknown') return false
    // Unikamy duplikowania np. "Bez schodów" + "Dla wózków" na małej karcie, gdy oba są zgodne.
    if (item.key === 'wheelchair' && stairs && stairs.status === item.status) return false
    if (item.key === 'accessible_parking' && item.status === 'barrier') return false
    if (item.key === 'sensory') return false
    return true
  })
  const combined = [...knownCore, ...knownExtras]
  // Ostrzeżenia o barierach zawsze na początku — użytkownik widzi je od razu.
  const order: Record<BarrierStatus, number> = { barrier: 0, limited: 1, available: 2, unknown: 3 }
  return combined.sort((a, b) => order[a.status] - order[b.status])
}

/** Zwięzłe etykiety barier na karcie propozycji lub przystanku planu. */
export function BarrierSummary({
  accessibility,
  rawNotes,
  sourceName,
  maxPills = 3,
  verbose = false,
}: {
  accessibility?: AccessibilitySummary | null
  rawNotes?: string | null
  sourceName?: string | null
  maxPills?: number
  verbose?: boolean
}) {
  const summary = accessibility ?? fallbackAccessibility(rawNotes, sourceName)
  const items = pickSummaryItems(summary)

  // Brak danych o udogodnieniach = nic nie pokazujemy (bez pustych „brak danych”).
  if (items.length === 0) return null

  const visible = items.slice(0, maxPills)
  const rest = items.length - visible.length

  return (
    <span className="barrier-summary" aria-label="Udogodnienia i dostępność">
      {visible.map((item) => (
        <span
          key={item.key}
          className={`barrier-pill barrier-pill--${item.status}`}
          title={`${item.label}: ${item.text}`}
        >
          <span className="barrier-pill__icon" aria-hidden="true">
            {STATUS_ICON[item.status]}
          </span>
          <span className="sr-only">{STATUS_SR[item.status]}</span>
          <span className="barrier-pill__text">{verbose ? `${item.label}: ${item.text}` : compactText(item)}</span>
        </span>
      ))}
      {rest > 0 && (
        <span className="barrier-pill barrier-pill--unknown" title="Więcej informacji o dostępności w szczegółach">
          +{rest}
        </span>
      )}
    </span>
  )
}

/** Sekcja „Udogodnienia” w oknie szczegółów — tylko znane informacje; brak danych = brak sekcji. */
export function BarrierDetails({
  accessibility,
  rawNotes,
  sourceName,
  showRaw = true,
}: {
  accessibility?: AccessibilitySummary | null
  rawNotes?: string | null
  sourceName?: string | null
  /** Ukryj opis, gdy tylko powtarza kafelki (np. opis składany z tagów OpenStreetMap). */
  showRaw?: boolean
}) {
  const summary = accessibility ?? fallbackAccessibility(rawNotes, sourceName)
  const raw =
    (showRaw && (summary.raw || rawNotes?.trim() || '').replace(/\s*\((?:wg|według) [^)]*\)/gi, '').trim()) || null
  const knownCore = summary.core.filter((item) => item.status !== 'unknown')
  const stairs = summary.core.find((item) => item.key === 'stairs')
  const knownExtras = summary.extras.filter(
    (item) =>
      item.status !== 'unknown' &&
      // „wózek” o tym samym statusie co wejście tylko powtarza kafelek „Schody / wejście”
      !(item.key === 'wheelchair' && stairs && stairs.status === item.status),
  )

  // Bez żadnych informacji o dostępności sekcji w ogóle nie pokazujemy.
  if (knownCore.length === 0 && knownExtras.length === 0 && !raw) return null

  return (
    <section className="barrier-card" aria-label="Udogodnienia">
      <div className="barrier-card__head">
        <h3 className="barrier-card__title">Udogodnienia</h3>
      </div>

      {knownCore.length > 0 && (
        <ul className="barrier-grid">
          {knownCore.map((item) => (
            <li key={item.key} className={`barrier-cell barrier-cell--${item.status}`}>
              <span className="barrier-cell__label">{item.label}</span>
              <span className="barrier-cell__value">
                <span aria-hidden="true">{STATUS_ICON[item.status]}</span>
                <span className="sr-only">{STATUS_SR[item.status]}</span>
                <span>{item.text}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {knownExtras.length > 0 && (
        <div className="barrier-card__extras" aria-label="Dodatkowe udogodnienia">
          {knownExtras.map((item) => (
            <span key={item.key} className={`barrier-pill barrier-pill--${item.status}`}>
              <span className="barrier-pill__icon" aria-hidden="true">
                {STATUS_ICON[item.status]}
              </span>
              <span className="sr-only">{STATUS_SR[item.status]}</span>
              <span>{item.text}</span>
            </span>
          ))}
        </div>
      )}

      {raw && (
        <p className="barrier-card__raw">
          <span className="barrier-card__raw-label">Opis dostępności:</span>
          {raw}
        </p>
      )}
    </section>
  )
}
