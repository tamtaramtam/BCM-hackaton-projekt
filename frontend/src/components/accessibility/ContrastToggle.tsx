import { useAccessibilityDisplay } from '../../context/accessibilityDisplay'
import { useLanguage } from '../../context/language'

/** Ikonka wysokiego kontrastu (◐) — przełącznik obok rozmiaru tekstu i trybu uproszczonego. */
export function ContrastToggle({ className = '' }: { className?: string }) {
  const { settings, setHighContrast } = useAccessibilityDisplay()
  const { t } = useLanguage()
  const on = settings.highContrast
  const label = on ? t('highContrastOn') : t('highContrastOff')
  return (
    <button
      type="button"
      className={`btn btn--ghost btn--compact header-a11y-btn contrast-toggle ${on ? 'is-active' : ''} ${className}`}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => setHighContrast(!on)}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
        <path d="M12 2.5 21 21H3L12 2.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 5.8 18.2 18.8H12V5.8Z" fill="currentColor" />
        <path d="M12 18.8c-1.8 0-3.4.8-4.3 2.2h8.6c-.9-1.4-2.5-2.2-4.3-2.2Z" fill="currentColor" />
      </svg>
    </button>
  )
}
