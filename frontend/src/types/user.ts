export type AgeRange = 'under_18' | '18_25' | '26_40' | '41_59' | '60_plus'

export type Interest =
  | 'muzyka'
  | 'sport'
  | 'kultura'
  | 'rodzina'
  | 'rekodzielo'
  | 'natura'
  | 'jedzenie'
  | 'edukacja'
  | 'spotkania'
  | 'spacery'
  | 'film'
  | 'teatr'
  | 'wystawy'
  | 'muzea'
  | 'galerie'
  | 'warsztaty'
  | 'festiwale'
  | 'parki'
  | 'baseny'
  | 'rozrywka'
  | 'zoo'
  | 'biblioteki'
  | 'widoki'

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
  profile_skipped: boolean
  profile_completed: boolean
}

/** Gość bez konta — cookie. */
export type GuestProfileCookie = {
  version: 1
  preferences: ProfilePreferences
  first_name?: string | null
  residence?: string | null
  /** „Bez przesiadek” — trasy tylko jednym tramwajem / autobusem. */
  no_transfers?: boolean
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
}

export const GUEST_PROFILE_COOKIE = 'gdansk_guest_profile'

export const emptyPreferences = (): ProfilePreferences => ({
  age_range: null,
  interests: [],
  discounts: [],
  preferred_transport: null,
  accessibility_needs: [],
  profile_skipped: false,
  profile_completed: false,
})
