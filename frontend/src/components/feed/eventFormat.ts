import type { Event } from '../../types/event'

export function formatPrice(event: Event): string {
  if (event.price.is_free) return 'Wstęp wolny'
  if (event.price.missing || event.price.amount_min == null) return 'Cena: brak danych'
  if (
    event.price.amount_max != null &&
    event.price.amount_max !== event.price.amount_min
  ) {
    return `${event.price.amount_min}–${event.price.amount_max} zł`
  }
  return `${event.price.amount_min} zł`
}

function shortDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}.${m}`
}

function timePart(value: string | null | undefined): string | null {
  return value ? String(value).slice(0, 5) : null
}

/** Data pokazywana na kafelku: dzień z zapytania, nie „od kiedy wystawa wisi w źródle”. */
export function formatWhen(event: Event, focusDate?: string): string {
  const focus =
    event.matching_dates?.[0] ?? focusDate ?? event.start_date ?? null
  const focusLabel = shortDate(focus) ?? 'brak daty'
  const precision = event.schedule_precision ?? 'exact'
  const startedEarlier =
    Boolean(focus && event.start_date && event.start_date < focus)

  if (event.all_day) {
    return startedEarlier && event.end_date
      ? `${focusLabel} · cały dzień · do ${shortDate(event.end_date)}`
      : `${focusLabel} · cały dzień`
  }

  const startTime = timePart(event.start_time)
  const endTime = timePart(event.end_time)
  const clock =
    startTime && endTime
      ? `${startTime}–${endTime}`
      : startTime
        ? startTime
        : null

  if (precision === 'range' || (precision === 'weekly' && startedEarlier)) {
    const until = shortDate(event.end_date)
    if (startedEarlier && until) {
      return clock
        ? `${focusLabel} · ${clock} · trwa do ${until}`
        : `${focusLabel} · trwa do ${until}`
    }
    if (until && event.start_date && event.end_date && event.start_date !== event.end_date) {
      return clock
        ? `${focusLabel} · ${clock} · do ${until}`
        : `${focusLabel} · do ${until}`
    }
  }

  if (clock) return `${focusLabel} · ${clock}`
  return focusLabel
}

export function formatWhenDetailed(event: Event, focusDate?: string): string {
  const focus =
    event.matching_dates?.[0] ?? focusDate ?? event.start_date ?? null
  const precision = event.schedule_precision ?? 'exact'
  const startedEarlier = Boolean(focus && event.start_date && event.start_date < focus)
  const until = shortDate(event.end_date)

  // Wydarzenie trwające (wystawa, cykl): bez dzisiejszej daty — tylko okres „od … do …”.
  if (
    startedEarlier &&
    until &&
    (event.all_day || precision === 'range' || precision === 'weekly')
  ) {
    const startTime = timePart(event.start_time)
    const endTime = timePart(event.end_time)
    const clock = event.all_day
      ? 'cały dzień'
      : startTime && endTime
        ? `${startTime}–${endTime}`
        : startTime
    const period = `trwa od ${shortDate(event.start_date)} do ${until}`
    return clock ? `${period} · ${clock}` : period
  }
  return formatWhen(event, focusDate)
}

export function formatPlace(event: Event): string {
  return (
    event.location.district ??
    event.location.name ??
    event.location.address ??
    'brak miejsca'
  )
}

export function formatPlaceFull(event: Event): string {
  const parts = [
    event.location.name,
    event.location.address,
    event.location.district,
    event.location.city,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : 'brak danych o miejscu'
}

/** Miejsce rozbite na czytelne wiersze (nazwa / adres / dzielnica), bez powtórzeń ze scrapera i bez samego miasta. */
export function formatPlaceParts(event: Event): { name: string | null; address: string | null; area: string | null } {
  const norm = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const name = event.location.name?.trim() || null
  let address = event.location.address?.trim() || null
  if (address) {
    // Źródło często dokleja nazwę miejsca (czasem dwukrotnie) i miasto do adresu — zostawiamy samą ulicę.
    const nameKey = name ? norm(name) : null
    const areaKeys = [event.location.district, event.location.city].filter(Boolean).map((v) => norm(String(v)))
    const pieces = address
      .split(',')
      .map((piece) => piece.trim())
      .filter((piece) => piece && norm(piece) !== nameKey && !areaKeys.includes(norm(piece)))
    address = pieces.length > 0 ? [...new Set(pieces)].join(', ') : null
  }
  // „Okolica” tylko gdy to prawdziwa dzielnica — samo „Gdańsk” (miasto) nic nie mówi,
  // a dzielnicy już obecnej w adresie nie powtarzamy.
  const district = event.location.district?.trim() || null
  const city = event.location.city?.trim() || null
  const area =
    district &&
    norm(district) !== norm(city ?? '') &&
    norm(district) !== 'gdańsk' &&
    !(address && norm(address).includes(norm(district)))
      ? district
      : null
  return { name, address, area }
}

/**
 * Czy dopisek do ceny wnosi coś ponad wiersz „Cena”? Odrzucamy powtórzenia typu
 * „Wstęp wolny” / „bezpłatny” / „bilety 10 zł”, gdy cena mówi już to samo.
 */
export function priceNoteAddsInfo(note: string | null | undefined, priceText: string): boolean {
  if (!note?.trim()) return false
  const filler =
    /\b(wstęp|wstep|wolny|bezpłatn\w*|bezplatn\w*|darmow\w*|za\s+darmo|free|cena|ceny|bilet\w*|zł|zl|pln|od|do|normaln\w*|ulgow\w*)\b/giu
  const strip = (value: string) =>
    value
      .toLowerCase()
      .replace(filler, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  const rest = strip(note)
  if (!rest) return false
  const priceWords = new Set(strip(priceText).split(' ').filter(Boolean))
  return rest.split(' ').some((word) => !priceWords.has(word))
}
