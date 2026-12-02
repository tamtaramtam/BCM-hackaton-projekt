import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  AccessibilityDisplayContext,
  DEFAULT_DISPLAY_A11Y,
  applyDisplayA11yToDocument,
  loadDisplayA11y,
  saveDisplayA11y,
  type AccessibilityDisplayApi,
  type DisplayAccessibilitySettings,
  type TextScale,
} from './accessibilityDisplay'

const TEXT_SCALE_LABELS: Record<TextScale, string> = {
  normal: 'normalny',
  large: 'duży',
  xlarge: 'bardzo duży',
}

export function AccessibilityDisplayProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<DisplayAccessibilitySettings>(() => {
    const initial = loadDisplayA11y()
    applyDisplayA11yToDocument(initial)
    return initial
  })
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    applyDisplayA11yToDocument(settings)
    saveDisplayA11y(settings)
  }, [settings])

  const setSimplified = useCallback((enabled: boolean) => {
    setSettings((current) => ({
      ...current,
      simplified: enabled,
      // Włączenie trybu uproszczonego podnosi tekst do dużego; wyłączenie wraca do normalnego.
      textScale: enabled ? (current.textScale === 'normal' ? 'large' : current.textScale) : 'normal',
    }))
    setAnnouncement(enabled ? 'Włączono tryb uproszczony' : 'Wyłączono tryb uproszczony')
  }, [])

  const setTextScale = useCallback((scale: TextScale) => {
    setSettings((current) => ({ ...current, textScale: scale }))
    setAnnouncement(`Rozmiar tekstu: ${TEXT_SCALE_LABELS[scale]}`)
  }, [])

  const cycleTextScale = useCallback(() => {
    setSettings((current) => {
      const next: TextScale =
        current.textScale === 'normal'
          ? 'large'
          : current.textScale === 'large'
            ? 'xlarge'
            : 'normal'
      setAnnouncement(`Rozmiar tekstu: ${TEXT_SCALE_LABELS[next]}`)
      return { ...current, textScale: next }
    })
  }, [])

  const stepTextScale = useCallback((direction: 1 | -1) => {
    setSettings((current) => {
      const order: TextScale[] = ['normal', 'large', 'xlarge']
      const index = Math.min(order.length - 1, Math.max(0, order.indexOf(current.textScale) + direction))
      const next = order[index]
      setAnnouncement(`Rozmiar tekstu: ${TEXT_SCALE_LABELS[next]}`)
      return { ...current, textScale: next }
    })
  }, [])

  const setHighContrast = useCallback((enabled: boolean) => {
    setSettings((current) => ({ ...current, highContrast: enabled }))
    setAnnouncement(enabled ? 'Włączono wysoki kontrast' : 'Wyłączono wysoki kontrast')
  }, [])

  const setDarkMode = useCallback((enabled: boolean) => {
    setSettings((current) => ({ ...current, darkMode: enabled }))
    setAnnouncement(enabled ? 'Włączono tryb ciemny' : 'Wyłączono tryb ciemny')
  }, [])

  const setReducedMotion = useCallback((enabled: boolean) => {
    setSettings((current) => ({ ...current, reducedMotion: enabled }))
    setAnnouncement(enabled ? 'Wyłączono animacje' : 'Włączono animacje')
  }, [])

  const resetDisplay = useCallback(() => {
    setSettings(DEFAULT_DISPLAY_A11Y)
    setAnnouncement('Przywrócono standardowy wygląd')
  }, [])

  const activeCount = useMemo(() => {
    let count = 0
    if (settings.simplified) count += 1
    if (settings.textScale !== 'normal') count += 1
    if (settings.highContrast) count += 1
    if (settings.darkMode) count += 1
    if (settings.reducedMotion) count += 1
    return count
  }, [settings])

  const value = useMemo<AccessibilityDisplayApi>(
    () => ({
      settings,
      announcement,
      activeCount,
      setSimplified,
      setTextScale,
      cycleTextScale,
      stepTextScale,
      setHighContrast,
      setDarkMode,
      setReducedMotion,
      resetDisplay,
    }),
    [
      settings,
      announcement,
      activeCount,
      setSimplified,
      setTextScale,
      cycleTextScale,
      stepTextScale,
      setHighContrast,
      setDarkMode,
      setReducedMotion,
      resetDisplay,
    ],
  )

  return (
    <AccessibilityDisplayContext.Provider value={value}>
      {children}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </AccessibilityDisplayContext.Provider>
  )
}
