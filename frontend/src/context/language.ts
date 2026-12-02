import { createContext, useContext } from 'react'

export type Language = 'pl' | 'en'

export type LanguageApi = {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: LanguageKey) => string
}

export type LanguageKey =
  | 'language'
  | 'polish'
  | 'english'
  | 'decreaseText'
  | 'increaseText'
  | 'simplifiedMode'
  | 'accessibility'
  | 'activeAccessibility'
  | 'highContrastOn'
  | 'highContrastOff'
  | 'login'
  | 'register'
  | 'settings'
  | 'logout'
  | 'loggedIn'
  | 'skipToContent'

const translations: Record<Language, Record<LanguageKey, string>> = {
  pl: {
    language: 'Język strony',
    polish: 'Polski',
    english: 'English',
    decreaseText: 'Zmniejsz tekst',
    increaseText: 'Powiększ tekst',
    simplifiedMode: 'Tryb uproszczony',
    accessibility: 'Dostępność',
    activeAccessibility: 'Aktywne ułatwienia',
    highContrastOn: 'Wyłącz wysoki kontrast',
    highContrastOff: 'Włącz wysoki kontrast',
    login: 'Zaloguj',
    register: 'Utwórz konto',
    settings: 'Ustawienia',
    logout: 'Wyloguj',
    loggedIn: 'Zalogowano',
    skipToContent: 'Przejdź do treści',
  },
  en: {
    language: 'Page language',
    polish: 'Polski',
    english: 'English',
    decreaseText: 'Decrease text',
    increaseText: 'Increase text',
    simplifiedMode: 'Simplified mode',
    accessibility: 'Accessibility',
    activeAccessibility: 'Active accessibility settings',
    highContrastOn: 'Turn off high contrast',
    highContrastOff: 'Turn on high contrast',
    login: 'Log in',
    register: 'Create account',
    settings: 'Settings',
    logout: 'Log out',
    loggedIn: 'Logged in',
    skipToContent: 'Skip to content',
  },
}

export const LANGUAGE_STORAGE_KEY = 'gdansk_language_v1'

export function loadLanguage(): Language {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'pl'
  } catch {
    return 'pl'
  }
}

export function translate(language: Language, key: LanguageKey): string {
  return translations[language][key]
}

export const LanguageContext = createContext<LanguageApi | null>(null)

export function useLanguage(): LanguageApi {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useLanguage musi być używane wewnątrz LanguageProvider')
  return value
}
