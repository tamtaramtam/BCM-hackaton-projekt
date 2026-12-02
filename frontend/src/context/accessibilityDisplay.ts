import { createContext, useContext } from 'react'

export type TextScale = 'normal' | 'large' | 'xlarge'

export type DisplayAccessibilitySettings = {
  simplified: boolean
  textScale: TextScale
  highContrast: boolean
  darkMode: boolean
  reducedMotion: boolean
}

export const DISPLAY_A11Y_STORAGE_KEY = 'gdansk_display_a11y_v1'

export const DEFAULT_DISPLAY_A11Y: DisplayAccessibilitySettings = {
  simplified: false,
  textScale: 'normal',
  highContrast: false,
  darkMode: false,
  reducedMotion: false,
}

export type AccessibilityDisplayApi = {
  settings: DisplayAccessibilitySettings
  announcement: string
  activeCount: number
  setSimplified: (enabled: boolean) => void
  setTextScale: (scale: TextScale) => void
  cycleTextScale: () => void
  /** A- / A+: o jeden stopień mniejszy lub większy tekst. */
  stepTextScale: (direction: 1 | -1) => void
  setHighContrast: (enabled: boolean) => void
  setDarkMode: (enabled: boolean) => void
  setReducedMotion: (enabled: boolean) => void
  resetDisplay: () => void
}

export const AccessibilityDisplayContext = createContext<AccessibilityDisplayApi | null>(null)

export function loadDisplayA11y(): DisplayAccessibilitySettings {
  try {
    const raw = window.localStorage.getItem(DISPLAY_A11Y_STORAGE_KEY)
    if (!raw) return DEFAULT_DISPLAY_A11Y
    const parsed = JSON.parse(raw) as Partial<DisplayAccessibilitySettings>
    const textScale: TextScale =
      parsed.textScale === 'large' || parsed.textScale === 'xlarge' ? parsed.textScale : 'normal'
    return {
      simplified: Boolean(parsed.simplified),
      textScale,
      highContrast: Boolean(parsed.highContrast),
      darkMode: Boolean(parsed.darkMode),
      reducedMotion: Boolean(parsed.reducedMotion),
    }
  } catch {
    return DEFAULT_DISPLAY_A11Y
  }
}

export function saveDisplayA11y(settings: DisplayAccessibilitySettings): void {
  try {
    window.localStorage.setItem(DISPLAY_A11Y_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // tryb prywatny / brak localStorage — nie blokujemy aplikacji
  }
}

export function applyDisplayA11yToDocument(settings: DisplayAccessibilitySettings): void {
  const root = document.documentElement
  root.dataset.a11yText = settings.textScale
  root.dataset.a11yContrast = settings.highContrast ? 'high' : 'normal'
  root.dataset.theme = settings.darkMode ? 'dark' : 'light'
  root.dataset.a11ySimple = settings.simplified ? 'true' : 'false'
  root.dataset.a11yMotion = settings.reducedMotion ? 'reduce' : 'normal'
}

export function useAccessibilityDisplay(): AccessibilityDisplayApi {
  const ctx = useContext(AccessibilityDisplayContext)
  if (!ctx) {
    throw new Error('useAccessibilityDisplay musi być używane wewnątrz AccessibilityDisplayProvider')
  }
  return ctx
}
