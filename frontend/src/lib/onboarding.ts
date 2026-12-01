const ONBOARDING_COOKIE = 'gdansk_onboarding'
const MAX_AGE_SECONDS = 60 * 60 * 24 * 180

export type OnboardingState = {
  version: 2
  finished: boolean
  survey_done: boolean
  survey_skipped: boolean
  account_prompt_done: boolean
}

export function defaultOnboarding(): OnboardingState {
  return {
    version: 2,
    finished: false,
    survey_done: false,
    survey_skipped: false,
    account_prompt_done: false,
  }
}

function readRaw(name: string): string | null {
  const prefix = `${encodeURIComponent(name)}=`
  for (const part of document.cookie.split('; ')) {
    if (part.startsWith(prefix)) {
      return decodeURIComponent(part.slice(prefix.length))
    }
  }
  return null
}

export function loadOnboarding(): OnboardingState {
  const raw = readRaw(ONBOARDING_COOKIE)
  if (!raw) return defaultOnboarding()
  try {
    const saved = JSON.parse(raw) as Partial<OnboardingState>
    if (saved.version !== 2) return defaultOnboarding()
    return { ...defaultOnboarding(), ...saved, version: 2 }
  } catch {
    return defaultOnboarding()
  }
}

export function saveOnboarding(state: OnboardingState): void {
  document.cookie = [
    `${encodeURIComponent(ONBOARDING_COOKIE)}=${encodeURIComponent(JSON.stringify(state))}`,
    'Path=/',
    `Max-Age=${MAX_AGE_SECONDS}`,
    'SameSite=Lax',
  ].join('; ')
}

/** Reset cookie onboardingu — do ponownego testu ankiety. */
export function resetOnboarding(): OnboardingState {
  const next = defaultOnboarding()
  saveOnboarding(next)
  return next
}
