import { createContext, useContext } from 'react'
import type { Language, MessageKey } from '../i18n/messages'
import { getActiveLanguage, setActiveLanguage, translate, tr } from '../i18n/runtime'

export type { Language, MessageKey }
export { getActiveLanguage, setActiveLanguage, translate, tr }

export type LanguageApi = {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
}

export const LANGUAGE_STORAGE_KEY = 'gdansk_language_v1'

export function loadLanguage(): Language {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
    if (stored === 'en' || stored === 'uk' || stored === 'pl') return stored
    return 'pl'
  } catch {
    return 'pl'
  }
}

export const LanguageContext = createContext<LanguageApi | null>(null)

export function useLanguage(): LanguageApi {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useLanguage musi być używane wewnątrz LanguageProvider')
  return value
}
