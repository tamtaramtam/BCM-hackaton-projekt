/** Komunikaty Supabase Auth (po angielsku) → zrozumiały polski tekst dla użytkownika. */
const RULES: [RegExp, string][] = [
  [/invalid login credentials|invalid_credentials/i, 'Nieprawidłowy login lub hasło.'],
  [/email not confirmed|email_not_confirmed/i, 'Potwierdź adres e-mail — link wysłaliśmy na skrzynkę.'],
  [/user already registered|already been registered|user_already_exists|email_exists/i, 'Konto z tym adresem e-mail już istnieje. Zaloguj się.'],
  [/password should be at least|weak_password|password is too weak/i, 'Hasło jest za słabe — użyj co najmniej 8 znaków.'],
  [/unable to validate email|invalid format|email address .* is invalid|email_address_invalid/i, 'Nieprawidłowy adres e-mail.'],
  [/signups? not allowed|signup_disabled/i, 'Rejestracja jest teraz wyłączona.'],
  [/rate limit|too many requests|over_email_send_rate_limit|over_request_rate_limit/i, 'Za dużo prób w krótkim czasie. Spróbuj ponownie za chwilę.'],
  [/failed to fetch|network ?error|load failed/i, 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.'],
  [/duplicate key.*nick|profiles_nick_unique/i, 'Ten nick jest już zajęty. Wybierz inny.'],
  [/database error saving new user/i, 'Nie udało się utworzyć konta (np. zajęty nick). Spróbuj innego nicku.'],
]

export function translateAuthError(err: unknown): string {
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : ''
  const haystack = `${message} ${code}`
  for (const [pattern, text] of RULES) {
    if (pattern.test(haystack)) return text
  }
  // Błędy Supabase mają status / code — nieznany = ogólny tekst (bez angielskiego komunikatu).
  const fromSupabase =
    !!err && typeof err === 'object' && ('status' in err || 'code' in err || '__isAuthError' in err)
  if (fromSupabase || !message) return 'Nie udało się wykonać operacji. Spróbuj ponownie.'
  // Nasze własne komunikaty (zwykły Error) są już po polsku.
  return message
}
