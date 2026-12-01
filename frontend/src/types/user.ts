export type AgeRange = 'under_18' | '18_25' | '26_40' | '41_59' | '60_plus'

export type Interest =
  | 'muzyka'
  | 'sport'
  | 'kultura'
  | 'literatura'
  | 'kino'
  | 'taniec'
  | 'teatr'
  | 'rodzina'
  | 'rekodzielo'
  | 'natura'
  | 'jedzenie'
  | 'edukacja'
  | 'spotkania'
  | 'spacery'

export type DiscountBenefit =
  | 'karta_duzej_rodziny'
  | 'senior'
  | 'mieszkanca'
  | 'student'
  | 'uczen'
  | 'niepelnosprawnosc'
  | 'bezrobotny'

export type TransportPreference =
  | 'pieszo'
  | 'rower'
  | 'tramwaj'
  | 'autobus'
  | 'samochod'
  | 'dowolny'

export type AccessibilityNeed =
  | 'mobilnosc'
  | 'wzrok'
  | 'sluch'
  | 'wózek'
  | 'bez_schodow'
  | 'latwy_jezyk'
  | 'cisza'

export type ProfilePreferences = {
  age_range: AgeRange | null
  interests: Interest[]
  discounts: DiscountBenefit[]
  preferred_transport: TransportPreference | null
  accessibility_needs: AccessibilityNeed[]
  include_paid_events: boolean
  profile_skipped: boolean
  profile_completed: boolean
}

export type SearchArea = {
  district: string | null
  street: string | null
  radius_km: number
  latitude: number | null
  longitude: number | null
}

/** Gość bez konta — cookie. */
export type GuestProfileCookie = {
  version: 1
  preferences: ProfilePreferences
  search_area: SearchArea
  first_name?: string | null
  residence?: string | null
}

/** Konto w bazie. */
export type UserProfile = {
  id: string
  nick: string
  email: string
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  residence?: string | null
  preferences: ProfilePreferences
  search_area?: SearchArea
  created_at?: string | null
  updated_at?: string | null
}

export type UserAccountCreate = {
  nick: string
  email: string
  password: string
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  residence?: string | null
  preferences?: ProfilePreferences
  search_area?: SearchArea
}

export const GUEST_PROFILE_COOKIE = 'gdansk_guest_profile'

export const emptyPreferences = (): ProfilePreferences => ({
  age_range: null,
  interests: [],
  discounts: [],
  preferred_transport: null,
  accessibility_needs: [],
  include_paid_events: true,
  profile_skipped: false,
  profile_completed: false,
})

export const emptySearchArea = (): SearchArea => ({
  district: null,
  street: null,
  radius_km: 5,
  latitude: null,
  longitude: null,
})
