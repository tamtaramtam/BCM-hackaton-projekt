import { shiftIsoDate, toLocalIsoDate } from '../api'

/** Polska odmiana liczebnika: 1 punkt, 2 punkty, 5 punktów. */
export function plural(count: number, one: string, few: string, many: string): string {
  if (count === 1) return one
  const lastTwo = count % 100
  const last = count % 10
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few
  return many
}

export function countLabel(count: number, one: string, few: string, many: string): string {
  return `${count} ${plural(count, one, few, many)}`
}

function isoToDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** „Dziś”, „Jutro” albo „pt., 5 grudnia”. */
export function dayLabel(isoDate: string, today = toLocalIsoDate()): string {
  if (isoDate === today) return 'Dziś'
  if (isoDate === shiftIsoDate(today, 1)) return 'Jutro'
  return isoToDate(isoDate).toLocaleDateString('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  })
}

/** „wt., 1 grudnia” — pełna data bez roku. */
export function dateLong(isoDate: string): string {
  return isoToDate(isoDate).toLocaleDateString('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  })
}

/** „1.12” */
export function dateShort(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number)
  return `${d}.${String(m).padStart(2, '0')}`
}

export function formatZl(amount: number): string {
  return `${Number.isInteger(amount) ? amount : amount.toFixed(2).replace('.', ',')} zł`
}

/** Komunikat błędu API po ludzku: status + szczegół z backendu (bez stosu). */
export function describeError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback
  if (/Failed to fetch|NetworkError|Load failed/i.test(err.message)) {
    return `${fallback} Serwer nie odpowiada — sprawdź połączenie i spróbuj ponownie.`
  }
  const match = /→ (\d{3}) ([\s\S]*)$/.exec(err.message)
  if (!match) return fallback
  let detail = match[2]
  try {
    const parsed = JSON.parse(detail) as { detail?: unknown }
    if (typeof parsed.detail === 'string') detail = parsed.detail
    else detail = ''
  } catch {
    // zostaw surowy tekst
  }
  detail = detail.trim().slice(0, 200)
  return detail ? `${fallback} ${detail}` : `${fallback} (błąd ${match[1]}).`
}
