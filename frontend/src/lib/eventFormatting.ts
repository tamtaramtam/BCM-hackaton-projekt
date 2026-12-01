import type { Event } from '../types/event'

export function formatEventPrice(event: Event): string {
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

export function formatEventDate(event: Event): string {
  if (!event.start_date) return 'Termin do ustalenia'

  const [year, month, day] = event.start_date.split('-').map(Number)
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return event.start_date
  }

  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return event.start_date
  }

  const formattedDate = new Intl.DateTimeFormat('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  }).format(date)

  return event.start_time
    ? `${formattedDate} · ${event.start_time}`
    : formattedDate
}
