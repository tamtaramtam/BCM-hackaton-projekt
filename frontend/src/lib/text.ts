import { shiftIsoDate, toLocalIsoDate } from '../api'
import { getActiveLanguage, tr } from '../i18n/runtime'

const DATE_LOCALE = { pl: 'pl-PL', en: 'en-GB', uk: 'uk-UA' } as const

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

type Noun = 'point' | 'transfer' | 'event' | 'proposal' | 'kind' | 'filter'

const NOUNS: Record<keyof typeof DATE_LOCALE, Record<Noun, [string, string, string]>> = {
  pl: {
    point: ['punkt', 'punkty', 'punktów'],
    transfer: ['przesiadka', 'przesiadki', 'przesiadek'],
    event: ['wydarzenie', 'wydarzenia', 'wydarzeń'],
    proposal: ['propozycja', 'propozycje', 'propozycji'],
    kind: ['rodzaj', 'rodzaje', 'rodzajów'],
    filter: ['filtr', 'filtry', 'filtrów'],
  },
  en: {
    point: ['stop', 'stops', 'stops'],
    transfer: ['transfer', 'transfers', 'transfers'],
    event: ['event', 'events', 'events'],
    proposal: ['idea', 'ideas', 'ideas'],
    kind: ['kind', 'kinds', 'kinds'],
    filter: ['filter', 'filters', 'filters'],
  },
  uk: {
    point: ['пункт', 'пункти', 'пунктів'],
    transfer: ['пересадка', 'пересадки', 'пересадок'],
    event: ['подія', 'події', 'подій'],
    proposal: ['пропозиція', 'пропозиції', 'пропозицій'],
    kind: ['вид', 'види', 'видів'],
    filter: ['фільтр', 'фільтри', 'фільтрів'],
  },
}

/** Liczebnik w języku strony: „2 punkty”, „2 stops”, „2 пункти”. */
export function noun(count: number, kind: Noun): string {
  const lang = getActiveLanguage()
  const [one, few, many] = NOUNS[lang][kind]
  if (lang === 'en') return `${count} ${count === 1 ? one : few}`
  return countLabel(count, one, few, many)
}

function isoToDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** „Dziś”, „Today”, „Сьогодні” albo data w języku strony. */
export function dayLabel(isoDate: string, today = toLocalIsoDate()): string {
  if (isoDate === today) return tr('today')
  if (isoDate === shiftIsoDate(today, 1)) return tr('tomorrow')
  return dateLong(isoDate)
}

/** „wt., 1 grudnia” — pełna data bez roku, w języku strony. */
export function dateLong(isoDate: string): string {
  return isoToDate(isoDate).toLocaleDateString(DATE_LOCALE[getActiveLanguage()], {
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
    return `${fallback} ${tr('networkDown')}`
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
  return detail ? `${fallback} ${detail}` : `${fallback} ${tr('errorWithCode', { code: match[1] })}`
}
