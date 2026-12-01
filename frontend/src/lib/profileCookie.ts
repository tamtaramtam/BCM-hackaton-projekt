import {
  GUEST_PROFILE_COOKIE,
  emptyPreferences,
  type GuestProfileCookie,
} from '../types/user'

const MAX_AGE_SECONDS = 60 * 60 * 24 * 180 // 180 dni

function readRawCookie(name: string): string | null {
  const prefix = `${encodeURIComponent(name)}=`
  const parts = document.cookie.split('; ')
  for (const part of parts) {
    if (part.startsWith(prefix)) {
      return decodeURIComponent(part.slice(prefix.length))
    }
  }
  return null
}

export function loadGuestProfile(): GuestProfileCookie {
  const raw = readRawCookie(GUEST_PROFILE_COOKIE)
  if (!raw) {
    return {
      version: 1,
      preferences: emptyPreferences(),
      first_name: null,
      residence: null,
    }
  }

  try {
    const parsed = JSON.parse(raw) as GuestProfileCookie
    return {
      version: 1,
      preferences: {
        ...emptyPreferences(),
        ...parsed.preferences,
      },
      first_name: parsed.first_name ?? null,
      residence: parsed.residence ?? null,
    }
  } catch {
    return {
      version: 1,
      preferences: emptyPreferences(),
      first_name: null,
      residence: null,
    }
  }
}

export function saveGuestProfile(profile: GuestProfileCookie): void {
  const payload: GuestProfileCookie = {
    version: 1,
    preferences: profile.preferences,
    first_name: profile.first_name ?? null,
    residence: profile.residence ?? null,
  }

  document.cookie = [
    `${encodeURIComponent(GUEST_PROFILE_COOKIE)}=${encodeURIComponent(JSON.stringify(payload))}`,
    'Path=/',
    `Max-Age=${MAX_AGE_SECONDS}`,
    'SameSite=Lax',
  ].join('; ')
}

export function clearGuestProfile(): void {
  document.cookie = [
    `${encodeURIComponent(GUEST_PROFILE_COOKIE)}=`,
    'Path=/',
    'Max-Age=0',
    'SameSite=Lax',
  ].join('; ')
}
