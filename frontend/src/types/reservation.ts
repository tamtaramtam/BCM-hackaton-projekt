export type ReservationStatus =
  | 'required'
  | 'tickets'
  | 'recommended'
  | 'not_required'
  | 'unknown'

export type ReservationInfo = {
  status: ReservationStatus
  label: string
  message: string
  action_url?: string | null
  action_label?: string | null
  contact_email?: string | null
  contact_phone?: string | null
  basis?: string | null
}

const RESERVED_STORAGE_KEY = 'gdansk_reserved_stops_v1'
const RESERVED_CHANGE_EVENT = 'gdansk-reserved-changed'

export function asReservationInfo(
  value: string | ReservationInfo | null | undefined,
): ReservationInfo | null {
  if (!value || typeof value === 'string') return null
  return value
}

export function fallbackReservation(sourceUrl?: string | null, phone?: string | null): ReservationInfo {
  return {
    status: 'unknown',
    label: 'Rezerwacja: brak danych',
    message: 'Brak informacji, czy trzeba rezerwować wcześniej — sprawdź na stronie organizatora.',
    action_url: sourceUrl ?? null,
    action_label: sourceUrl ? 'Sprawdź na stronie' : null,
    contact_email: null,
    contact_phone: phone ?? null,
    basis: null,
  }
}

export function loadReservedKeys(): Set<string> {
  try {
    const raw = window.localStorage.getItem(RESERVED_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set()
  } catch {
    return new Set()
  }
}

export function toggleReservedKey(key: string): Set<string> {
  const next = loadReservedKeys()
  if (next.has(key)) next.delete(key)
  else next.add(key)
  try {
    window.localStorage.setItem(RESERVED_STORAGE_KEY, JSON.stringify([...next]))
  } catch {
    // brak localStorage (np. tryb prywatny) — ignorujemy zapis
  }
  window.dispatchEvent(new Event(RESERVED_CHANGE_EVENT))
  return next
}

export function subscribeReservedKeys(listener: () => void): () => void {
  window.addEventListener(RESERVED_CHANGE_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(RESERVED_CHANGE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}
