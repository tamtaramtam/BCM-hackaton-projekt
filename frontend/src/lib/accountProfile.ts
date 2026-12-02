import { supabase } from './supabase'
import { loadGuestProfile, saveGuestProfile } from './profileCookie'
import {
  ACCESSIBILITY_LABELS,
  AGE_RANGE_LABELS,
  DISCOUNT_LABELS,
  INTEREST_LABELS,
  TRANSPORT_LABELS,
} from '../types/labels'
import {
  emptyPreferences,
  type AccessibilityNeed,
  type AgeRange,
  type DiscountBenefit,
  type Interest,
  type ProfilePreferences,
  type TransportPreference,
} from '../types/user'
import { isValidResidence } from '../data/gdanskDistricts'
import { isValidName, isValidPhone, normalizePhone } from './formValidation'

export const PROFILE_UPDATED_EVENT = 'gdansk-profile-updated'

export type AccountDraft = {
  nick: string
  email: string
  first_name: string
  last_name: string
  phone: string
  residence: string
  /** „Bez przesiadek” — zapisywane w danych konta i na urządzeniu (nie w tabeli profiles). */
  no_transfers: boolean
  preferences: ProfilePreferences
}

type ProfileRow = {
  nick?: string | null
  email?: string | null
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  residence?: string | null
  age_range?: string | null
  interests?: string[] | null
  discounts?: string[] | null
  preferred_transport?: string | null
  accessibility_needs?: string[] | null
  profile_skipped?: boolean | null
  profile_completed?: boolean | null
}

function pickEnum<T extends string>(value: unknown, allowed: Record<T, string>): T | null {
  return typeof value === 'string' && value in allowed ? (value as T) : null
}

function pickList<T extends string>(value: unknown, allowed: Record<T, string>): T[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is T => typeof item === 'string' && item in allowed)
}

function prefsFromRow(row: ProfileRow | null): ProfilePreferences {
  if (!row) return emptyPreferences()
  return {
    age_range: pickEnum<AgeRange>(row.age_range, AGE_RANGE_LABELS),
    interests: pickList<Interest>(row.interests, INTEREST_LABELS),
    discounts: pickList<DiscountBenefit>(row.discounts, DISCOUNT_LABELS),
    preferred_transport: pickEnum<TransportPreference>(row.preferred_transport, TRANSPORT_LABELS),
    accessibility_needs: pickList<AccessibilityNeed>(row.accessibility_needs, ACCESSIBILITY_LABELS),
    profile_skipped: Boolean(row.profile_skipped),
    profile_completed: Boolean(row.profile_completed),
  }
}

function prefsAreEmpty(prefs: ProfilePreferences): boolean {
  return (
    !prefs.age_range &&
    prefs.interests.length === 0 &&
    prefs.discounts.length === 0 &&
    !prefs.preferred_transport &&
    prefs.accessibility_needs.length === 0
  )
}

/** Puste pola z konta uzupełnij tym, co użytkownik już podał w ankiecie na tym urządzeniu. */
function mergePrefs(saved: ProfilePreferences, guest: ProfilePreferences): ProfilePreferences {
  if (prefsAreEmpty(saved) && !saved.profile_completed) return guest
  return {
    age_range: saved.age_range ?? guest.age_range,
    interests: saved.interests.length > 0 ? saved.interests : guest.interests,
    discounts: saved.discounts.length > 0 ? saved.discounts : guest.discounts,
    preferred_transport: saved.preferred_transport ?? guest.preferred_transport,
    accessibility_needs:
      saved.accessibility_needs.length > 0 ? saved.accessibility_needs : guest.accessibility_needs,
    profile_skipped: saved.profile_skipped,
    profile_completed: saved.profile_completed,
  }
}

/**
 * Zainteresowania, które przyjmuje każda wersja bazy (enum z 001_user_profiles). Nowsze
 * (parki, baseny, zoo…) zapisujemy zawsze w danych konta (auth metadata), więc wybór działa
 * nawet wtedy, gdy w bazie nie ma jeszcze migracji 008.
 */
const BASE_INTERESTS = new Set<Interest>([
  'muzyka',
  'sport',
  'kultura',
  'rodzina',
  'rekodzielo',
  'natura',
  'jedzenie',
  'edukacja',
  'spotkania',
  'spacery',
])

/** Pełna lista z danych konta ma pierwszeństwo nad przyciętą kolumną w tabeli profiles. */
function withMetaInterests(prefs: ProfilePreferences, meta: Record<string, unknown>): ProfilePreferences {
  const fromMeta = pickList<Interest>(meta.interests, INTEREST_LABELS)
  return fromMeta.length > 0 ? { ...prefs, interests: fromMeta } : prefs
}

/** Wersja listy, którą przyjmie także starsza baza: tylko podstawowe wartości, 0 albo 3–5 pozycji. */
function legacyInterests(interests: Interest[]): Interest[] {
  const base = interests.filter((item) => BASE_INTERESTS.has(item)).slice(0, 5)
  return base.length >= 3 ? base : []
}

function isSchemaMismatch(message: string): boolean {
  const lower = message.toLowerCase()
  return lower.includes('invalid input value for enum') || lower.includes('profiles_interests_count')
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export async function loadAccountDraft(
  userId: string,
  fallback: { email: string; nick: string; meta: Record<string, unknown> },
): Promise<AccountDraft> {
  if (!supabase) throw new Error('Supabase nie jest skonfigurowane.')

  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw new Error(error.message)

  const row = (data ?? null) as ProfileRow | null
  const guest = loadGuestProfile()
  const meta = fallback.meta

  return {
    nick: text(row?.nick) || text(meta.nick) || fallback.nick,
    email: text(row?.email) || fallback.email,
    first_name: text(row?.first_name) || text(meta.first_name) || text(guest.first_name),
    last_name: text(row?.last_name) || text(meta.last_name),
    phone: text(row?.phone) || text(meta.phone),
    residence: text(row?.residence) || text(meta.residence) || text(guest.residence),
    no_transfers:
      typeof meta.no_transfers === 'boolean' ? meta.no_transfers : Boolean(guest.no_transfers),
    preferences: withMetaInterests(mergePrefs(prefsFromRow(row), guest.preferences), meta),
  }
}

export function validateAccountDraft(draft: AccountDraft): string | null {
  const nick = draft.nick.trim()
  if (nick.length < 2 || nick.length > 40) {
    return 'Nick musi mieć od 2 do 40 znaków.'
  }
  if (!isValidName(draft.first_name) || !isValidName(draft.last_name)) {
    return 'Imię i nazwisko mogą zawierać tylko litery, spację i myślnik.'
  }
  if (!isValidPhone(draft.phone)) {
    return 'Podaj polski numer telefonu: 9 cyfr, np. 501 234 567.'
  }
  if (!isValidResidence(draft.residence.trim())) {
    return 'Wybierz dzielnicę z listy.'
  }
  const count = draft.preferences.interests.length
  if (count > 0 && count < 3) {
    return 'Zaznacz co najmniej 3 zainteresowania albo żadnego.'
  }
  if (count > 25) {
    return 'Możesz wybrać najwyżej 25 zainteresowań.'
  }
  return null
}

function completedPrefs(prefs: ProfilePreferences): ProfilePreferences {
  const filled =
    Boolean(prefs.age_range) ||
    prefs.interests.length > 0 ||
    prefs.discounts.length > 0 ||
    Boolean(prefs.preferred_transport) ||
    prefs.accessibility_needs.length > 0
  const profile_completed = Boolean(prefs.age_range && prefs.interests.length >= 3)
  return {
    ...prefs,
    profile_completed,
    profile_skipped: !filled && !profile_completed,
  }
}

function friendlySaveError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('profiles_nick_unique') || lower.includes('nick')) {
    return 'Ten nick jest już zajęty. Wybierz inny.'
  }
  if (lower.includes('profiles_interests_count')) {
    return 'Zainteresowania: wybierz co najmniej 3 albo zostaw puste.'
  }
  if (lower.includes('invalid input value for enum')) {
    return 'Baza nie przyjmuje jeszcze jednej z wybranych wartości. Uruchom najnowsze migracje Supabase.'
  }
  return message
}

export async function saveAccountDraft(
  userId: string,
  draft: AccountDraft,
  meta: Record<string, unknown>,
): Promise<ProfilePreferences> {
  if (!supabase) throw new Error('Supabase nie jest skonfigurowane.')

  const problem = validateAccountDraft(draft)
  if (problem) throw new Error(problem)

  const nick = draft.nick.trim()
  const email = draft.email.trim()
  const first_name = draft.first_name.trim() || null
  const last_name = draft.last_name.trim() || null
  const phone = normalizePhone(draft.phone) || null
  const residence = draft.residence.trim() || null
  const preferences = completedPrefs(draft.preferences)

  const row = {
    id: userId,
    nick,
    email,
    first_name,
    last_name,
    phone,
    residence,
    age_range: preferences.age_range,
    interests: preferences.interests,
    discounts: preferences.discounts,
    preferred_transport: preferences.preferred_transport,
    accessibility_needs: preferences.accessibility_needs,
    profile_skipped: preferences.profile_skipped,
    profile_completed: preferences.profile_completed,
  }
  let { error } = await supabase.from('profiles').upsert(row, { onConflict: 'id' })
  if (error && isSchemaMismatch(error.message)) {
    // Starsza baza nie zna części zainteresowań — w tabeli zapisujemy wersję zgodną,
    // a pełna lista trafia niżej do danych konta.
    ;({ error } = await supabase
      .from('profiles')
      .upsert({ ...row, interests: legacyInterests(preferences.interests) }, { onConflict: 'id' }))
  }
  if (error) throw new Error(friendlySaveError(error.message))

  const { error: authError } = await supabase.auth.updateUser({
    data: {
      ...meta,
      nick,
      first_name,
      last_name,
      phone,
      residence,
      interests: preferences.interests,
      no_transfers: draft.no_transfers,
    },
  })
  if (authError) {
    console.warn('Profil zapisany, ale nie udało się odświeżyć danych logowania:', authError.message)
  }

  saveGuestProfile({
    version: 1,
    preferences,
    first_name,
    residence,
    no_transfers: draft.no_transfers,
  })
  window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT))
  return preferences
}
