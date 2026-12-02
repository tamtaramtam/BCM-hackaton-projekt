import {
  ACCESSIBILITY_LABELS,
  AGE_RANGE_LABELS,
  INTEREST_LABELS,
  TRANSPORT_LABELS,
} from '../types/labels'
import type {
  AccessibilityNeed,
  AgeRange,
  Interest,
  ProfilePreferences,
  TransportPreference,
} from '../types/user'

const INTEREST_IDS = Object.keys(INTEREST_LABELS) as Interest[]
const AGE_IDS = Object.keys(AGE_RANGE_LABELS) as AgeRange[]
const TRANSPORT_IDS = Object.keys(TRANSPORT_LABELS) as TransportPreference[]
const ACCESS_IDS = Object.keys(ACCESSIBILITY_LABELS) as AccessibilityNeed[]

function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const INTEREST_SYNONYMS: Record<string, Interest> = {
  koncert: 'muzyka',
  koncerty: 'muzyka',
  jazz: 'muzyka',
  muzyka: 'muzyka',
  mecz: 'sport',
  bieganie: 'sport',
  silownia: 'sport',
  pilates: 'sport',
  joga: 'sport',
  plaża: 'natura',
  plaza: 'natura',
  las: 'natura',
  morze: 'natura',
  park: 'parki',
  parki: 'parki',
  kawa: 'jedzenie',
  kawiarnia: 'jedzenie',
  restauracja: 'jedzenie',
  pizza: 'jedzenie',
  jedzenie: 'jedzenie',
  dzieci: 'rodzina',
  rodzina: 'rodzina',
  spacer: 'spacery',
  spacery: 'spacery',
  deptak: 'spacery',
  kino: 'film',
  film: 'film',
  spektakl: 'teatr',
  teatr: 'teatr',
  sztuka: 'kultura',
  kultura: 'kultura',
  muzeum: 'muzea',
  muzea: 'muzea',
  wystawa: 'wystawy',
  galeria: 'galerie',
  warsztat: 'warsztaty',
  rekodzielo: 'rekodzielo',
  festiwal: 'festiwale',
  basen: 'baseny',
  zoo: 'zoo',
  ksiazka: 'biblioteki',
  ksiazki: 'biblioteki',
  biblioteka: 'biblioteki',
  wieza: 'widoki',
  widok: 'widoki',
  impreza: 'rozrywka',
  klub: 'rozrywka',
  spotkanie: 'spotkania',
  nauka: 'edukacja',
  wyklad: 'edukacja',
}

function lookup<T extends string>(raw: string, ids: T[], labels: Record<T, string>): T | null {
  const token = fold(raw)
  if (!token) return null
  const direct = ids.find((id) => fold(id) === token || fold(id.replace(/_/g, ' ')) === token)
  if (direct) return direct
  const byLabel = ids.find((id) => fold(labels[id]) === token)
  return byLabel ?? null
}

function parts(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String)
  return String(raw ?? '')
    .split(/[,;|/]+/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function interestFromPhrase(part: string): Interest[] {
  const exact = lookup(part, INTEREST_IDS, INTEREST_LABELS)
  if (exact) return [exact]
  const found = new Set<Interest>()
  for (const word of fold(part).split(' ')) {
    if (word.length < 3) continue
    const id = lookup(word, INTEREST_IDS, INTEREST_LABELS) ?? INTEREST_SYNONYMS[word] ?? null
    if (id) found.add(id)
  }
  if (found.size > 0) return [...found]
  const folded = fold(part)
  for (const id of INTEREST_IDS) {
    const label = fold(INTEREST_LABELS[id])
    if (folded.includes(fold(id)) || (label && folded.includes(label))) found.add(id)
  }
  return [...found]
}

/** Słowa użytkownika → id zainteresowań z aplikacji. Nieznane frazy odpadają. */
export function matchInterests(raw: unknown): Interest[] {
  const found = new Set<Interest>()
  for (const part of parts(raw)) {
    for (const id of interestFromPhrase(part)) found.add(id)
  }
  return [...found]
}

export function matchAge(raw: unknown): AgeRange | null {
  const text = String(raw ?? '')
  const direct = lookup(text, AGE_IDS, AGE_RANGE_LABELS)
  if (direct) return direct
  const folded = fold(text)
  if (!folded) return null
  if (folded.includes('ponizej') || folded.includes('under 18') || folded.includes('nastolat')) {
    return 'under_18'
  }
  if (folded.includes('senior') || folded.includes('emeryt') || /\b6\d\b|\b7\d\b|\b80\b/.test(folded)) {
    return '60_plus'
  }
  if (/\b4[1-9]\b|\b5\d\b/.test(folded)) return '41_59'
  if (/\b2[6-9]\b|\b3\d\b|\b40\b/.test(folded)) return '26_40'
  if (/\b1[0-7]\b/.test(folded)) return 'under_18'
  if (/\b18\b|\b19\b|\b2[0-5]\b/.test(folded) || folded.includes('student')) return '18_25'
  return null
}

export function matchTransport(raw: unknown): TransportPreference | null {
  const direct = lookup(String(raw ?? ''), TRANSPORT_IDS, TRANSPORT_LABELS)
  if (direct) return direct
  const folded = fold(String(raw ?? ''))
  if (!folded) return null
  if (folded.includes('pieszo') || folded.includes('piechot')) return 'pieszo'
  if (folded.includes('rower')) return 'rower'
  if (folded.includes('tramwaj')) return 'tramwaj'
  if (folded.includes('autobus') || folded.includes('bus')) return 'autobus'
  if (folded.includes('samoch') || folded.includes('auto')) return 'samochod'
  if (folded.includes('dowol') || folded.includes('bez prefer')) return 'dowolny'
  return null
}

export function matchAccessibility(raw: unknown): AccessibilityNeed[] {
  const found = new Set<AccessibilityNeed>()
  for (const part of parts(raw)) {
    const id = lookup(part, ACCESS_IDS, ACCESSIBILITY_LABELS)
    if (id) found.add(id)
    else {
      const folded = fold(part)
      if (folded.includes('wozek')) found.add('wózek')
      else if (folded.includes('schod')) found.add('bez_schodow')
      else if (folded.includes('wzrok') || folded.includes('niewidom')) found.add('wzrok')
      else if (folded.includes('sluch') || folded.includes('nieslysz')) found.add('sluch')
      else if (folded.includes('cich') || folded.includes('spokoj')) found.add('cisza')
      else if (folded.includes('prosty jezyk') || folded.includes('latwy jezyk')) found.add('latwy_jezyk')
      else if (folded.includes('mobil')) found.add('mobilnosc')
    }
  }
  return [...found]
}

export function surveyFromAgent(params: Record<string, unknown>): {
  preferences: ProfilePreferences
  error: string | null
} {
  const interests = matchInterests(params.interests ?? params.zainteresowania)
  const age = matchAge(params.age_range ?? params.wiek)
  if (!age) {
    return {
      preferences: emptySurvey(null, interests),
      error:
        'Brakuje przedziału wieku. Dopytaj i wywołaj ponownie z age_range: under_18, 18_25, 26_40, 41_59 albo 60_plus.',
    }
  }
  if (interests.length < 3) {
    return {
      preferences: emptySurvey(age, interests),
      error: `Za mało znanych zainteresowań (${interests.join(', ') || 'brak'}). Podaj co najmniej 3 id z listy aplikacji.`,
    }
  }
  return {
    error: null,
    preferences: {
      age_range: age,
      interests,
      discounts: [],
      preferred_transport: matchTransport(params.preferred_transport ?? params.transport),
      accessibility_needs: matchAccessibility(params.accessibility_needs ?? params.ulatwienia),
      profile_skipped: false,
      profile_completed: true,
    },
  }
}

function emptySurvey(age: AgeRange | null, interests: Interest[]): ProfilePreferences {
  return {
    age_range: age,
    interests,
    discounts: [],
    preferred_transport: null,
    accessibility_needs: [],
    profile_skipped: false,
    profile_completed: false,
  }
}
