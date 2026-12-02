import { shiftIsoDate, toLocalIsoDate } from '../api'

const RELATIVE: Record<string, number> = {
  dzis: 0,
  dzisiaj: 0,
  today: 0,
  jutro: 1,
  tomorrow: 1,
  pojutrze: 2,
}

const WEEKDAY: Record<string, number> = {
  niedziela: 0,
  niedziele: 0,
  poniedzialek: 1,
  wtorek: 2,
  sroda: 3,
  srode: 3,
  czwartek: 4,
  piatek: 5,
  sobota: 6,
  sobote: 6,
}

function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function weekdayOf(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).getDay()
}

function realDate(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

/** Dzień planu z mowy: YYYY-MM-DD, jutro, pojutrze albo dzień tygodnia. */
export function parsePlanDate(
  raw: unknown,
  today = toLocalIsoDate(),
): { date: string } | { error: string } {
  const text = fold(String(raw ?? ''))
  if (!text) return { error: 'Podaj datę jako YYYY-MM-DD, jutro, pojutrze albo dzień tygodnia.' }

  let date: string | null = null
  if (RELATIVE[text] != null) {
    date = shiftIsoDate(today, RELATIVE[text])
  } else if (WEEKDAY[text] != null) {
    const delta = (WEEKDAY[text] - weekdayOf(today) + 7) % 7
    date = shiftIsoDate(today, delta)
  } else if (realDate(text)) {
    date = text
  } else {
    for (const part of text.split(' ')) {
      if (RELATIVE[part] != null) {
        date = shiftIsoDate(today, RELATIVE[part])
        break
      }
      if (WEEKDAY[part] != null) {
        const delta = (WEEKDAY[part] - weekdayOf(today) + 7) % 7
        date = shiftIsoDate(today, delta)
        break
      }
      if (realDate(part)) {
        date = part
        break
      }
    }
  }

  if (!date) return { error: 'Nie rozumiem daty. Podaj YYYY-MM-DD, na przykład 2026-12-03, albo jutro.' }
  const max = shiftIsoDate(today, 90)
  if (date < today) return { error: `Dzień ${date} już minął. Najwcześniej można planować ${today}.` }
  if (date > max) return { error: `Dzień ${date} jest dalej niż 90 dni. Najdalej ${max}.` }
  return { date }
}
