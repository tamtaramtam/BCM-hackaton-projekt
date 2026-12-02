import { useAccessibilityDisplay } from '../../context/accessibilityDisplay'

/** Ikonka wysokiego kontrastu (◐) — przełącznik obok rozmiaru tekstu i trybu uproszczonego. */
export function ContrastToggle({ className = '' }: { className?: string }) {
  const { settings, setHighContrast } = useAccessibilityDisplay()
  const on = settings.highContrast
  const label = on ? 'Wyłącz wysoki kontrast' : 'Włącz wysoki kontrast'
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
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
      </svg>
    </button>
  )
}
