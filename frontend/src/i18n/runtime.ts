import { messages, type Language, type MessageKey } from './messages'

let active: Language = 'pl'

export function setActiveLanguage(language: Language) {
  active = language
}

export function getActiveLanguage(): Language {
  return active
}

export function translate(
  language: Language,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  let text: string = messages[language][key] ?? messages.pl[key]
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value))
    }
  }
  return text
}

/** Tekst w języku wybranym na stronie. Działa też poza Reactem. */
export function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(active, key, vars)
}
