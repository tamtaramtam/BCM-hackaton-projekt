import type { MessageKey } from '../i18n/messages'
import { tr } from '../i18n/runtime'

/** Komunikaty Supabase Auth → tekst w języku strony. */
const RULES: [RegExp, MessageKey][] = [
  [/invalid login credentials|invalid_credentials/i, 'authBadLogin'],
  [/email not confirmed|email_not_confirmed/i, 'authConfirmEmail'],
  [/user already registered|already been registered|user_already_exists|email_exists/i, 'authExists'],
  [/password should be at least|weak_password|password is too weak/i, 'authWeak'],
  [/unable to validate email|invalid format|email address .* is invalid|email_address_invalid/i, 'authBadEmail'],
  [/signups? not allowed|signup_disabled/i, 'authSignupOff'],
  [/rate limit|too many requests|over_email_send_rate_limit|over_request_rate_limit/i, 'authRate'],
  [/failed to fetch|network ?error|load failed/i, 'authNetwork'],
  [/duplicate key.*nick|profiles_nick_unique/i, 'authNickTaken'],
  [/database error saving new user/i, 'authCreateFailed'],
]

export function translateAuthError(err: unknown): string {
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : ''
  const haystack = `${message} ${code}`
  for (const [pattern, text] of RULES) {
    if (pattern.test(haystack)) return tr(text)
  }
  // Błędy Supabase mają status / code — nieznany = ogólny tekst (bez angielskiego komunikatu).
  const fromSupabase =
    !!err && typeof err === 'object' && ('status' in err || 'code' in err || '__isAuthError' in err)
  if (fromSupabase || !message) return tr('authGeneric')
  // Nasze własne komunikaty (zwykły Error) są już po polsku.
  return message
}
