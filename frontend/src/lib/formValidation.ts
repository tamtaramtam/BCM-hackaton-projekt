/** Wspólne reguły pól konta (rejestracja i ustawienia). Puste pole opcjonalne = OK. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim())
}

/** Polski numer: 9 cyfr, opcjonalnie +48 / 0048; dopuszczamy spacje i myślniki. */
export function normalizePhone(value: string): string | null {
  const compact = value.trim().replace(/[\s-]/g, '')
  if (!compact) return ''
  const match = compact.match(/^(?:\+48|0048)?(\d{9})$/)
  return match ? match[1] : null
}

export function isValidPhone(value: string): boolean {
  return normalizePhone(value) !== null
}

/** Imię / nazwisko: litery (także polskie), spacja, myślnik, apostrof. */
const NAME_RE = /^[\p{L}][\p{L}' -]{0,59}$/u

export function isValidName(value: string): boolean {
  const trimmed = value.trim()
  return trimmed === '' || NAME_RE.test(trimmed)
}
