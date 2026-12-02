import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  LANGUAGE_STORAGE_KEY,
  LanguageContext,
  loadLanguage,
  translate,
  type Language,
  type LanguageApi,
  type LanguageKey,
} from './language'

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(loadLanguage)

  useEffect(() => {
    document.documentElement.lang = language
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
    } catch {
      // tryb prywatny / brak localStorage — język działa nadal w bieżącej sesji
    }
  }, [language])

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next)
  }, [])

  const t = useCallback(
    (key: LanguageKey) => translate(language, key),
    [language],
  )

  const value = useMemo<LanguageApi>(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
