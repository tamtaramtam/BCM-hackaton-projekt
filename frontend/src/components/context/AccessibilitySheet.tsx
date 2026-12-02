import { useState } from 'react'
import { useLanguage } from '../../context/language'
import { useAccessibilityDisplay, type TextScale } from '../../context/accessibilityDisplay'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import type { AccessibilityNeed } from '../../types/user'
import { Sheet } from '../ui/Sheet'

const MOVING: Array<{ id: AccessibilityNeed; label: string; hint: string }> = [
  { id: 'mobilnosc', label: 'Chodzę wolniej', hint: 'Krótsze dojścia, wolniejsze tempo, najwyżej jedna przesiadka.' },
  { id: 'wózek', label: 'Poruszam się na wózku', hint: 'Tylko kursy przystosowane i miejsca bez potwierdzonych barier.' },
  { id: 'bez_schodow', label: 'Unikam schodów', hint: 'Krótsze dojścia; omijamy miejsca z opisanymi schodami.' },
]

const COMFORT: Array<{ id: AccessibilityNeed; label: string; hint: string }> = [
  { id: 'latwy_jezyk', label: 'Prosty język', hint: 'Krótsze opisy planu i mniej punktów w ciągu dnia.' },
  { id: 'sluch', label: 'Słabiej słyszę', hint: 'Wyżej miejsca z pętlą indukcyjną lub PJM — tylko gdy podaje to źródło.' },
  { id: 'wzrok', label: 'Słabiej widzę', hint: 'Wyżej miejsca z audiodeskrypcją — tylko gdy podaje to źródło.' },
  { id: 'cisza', label: 'Wolę ciche miejsca', hint: 'Mniej głośnych koncertów i imprez.' },
]

const TEXT_SCALES: Array<{ value: TextScale; label: string; sample: string }> = [
  { value: 'normal', label: 'Normalny', sample: 'A' },
  { value: 'large', label: 'Duży', sample: 'A+' },
  { value: 'xlarge', label: 'Bardzo duży', sample: 'A++' },
]

type AccessibilitySheetProps = {
  open: boolean
  onClose: () => void
  onRequestTour?: () => void
}

export function AccessibilitySheet({ open, onClose, onRequestTour }: AccessibilitySheetProps) {
  const { profile, freeTime, saveAccessibility } = useDayPlanner()
  const { t } = useLanguage()
  return (
    <Sheet open={open} onClose={onClose} title={t('settings')} variant="auto">
      {open && (
        <AccessibilityForm
          initialNeeds={profile.profile_skipped ? [] : profile.accessibility_needs}
          initialNoTransfers={freeTime.mobility.max_transfers === 0}
          onRequestTour={onRequestTour}
          onSave={(needs, noTransfers) => {
            saveAccessibility(needs, noTransfers)
            onClose()
          }}
        />
      )}
    </Sheet>
  )
}

function AccessibilityForm({
  initialNeeds,
  initialNoTransfers,
  onSave,
  onRequestTour,
}: {
  initialNeeds: AccessibilityNeed[]
  initialNoTransfers: boolean
  onSave: (needs: AccessibilityNeed[], noTransfers: boolean) => void
  onRequestTour?: () => void
}) {
  const {
    settings,
    activeCount,
    setSimplified,
    setTextScale,
    setHighContrast,
    setDarkMode,
    setReducedMotion,
    resetDisplay,
  } = useAccessibilityDisplay()
  const [needs, setNeeds] = useState<Set<AccessibilityNeed>>(() => new Set(initialNeeds))
  const [noTransfers, setNoTransfers] = useState(initialNoTransfers)
  const { t } = useLanguage()

  function toggle(id: AccessibilityNeed) {
    setNeeds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function renderOption(option: { id: AccessibilityNeed; label: string; hint: string }) {
    return (
      <label key={option.id} className="a11y-option">
        <input type="checkbox" checked={needs.has(option.id)} onChange={() => toggle(option.id)} />
        <span>
          <span className="a11y-option__label">{option.label}</span>
          <span className="a11y-option__hint">{option.hint}</span>
        </span>
      </label>
    )
  }

  return (
    <form
      className="a11y-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSave([...needs], noTransfers)
      }}
    >
      <fieldset className="a11y-display-group">
        <legend>Wygląd i czytelność</legend>

        <label className="a11y-option">
          <input
            type="checkbox"
            checked={settings.simplified}
            onChange={(event) => setSimplified(event.target.checked)}
          />
          <span>
            <span className="a11y-option__label">Tryb uproszczony</span>
            <span className="a11y-option__hint">
              Jedna kolumna, duże przyciski i trzy proste kroki — wygodny dla seniorów i początkujących.
            </span>
          </span>
        </label>

        <div className="a11y-scale-row">
          <span className="a11y-scale-row__label" id="a11y-text-size-label">
            Rozmiar tekstu
          </span>
          <div className="a11y-scale-seg" role="group" aria-labelledby="a11y-text-size-label">
            {TEXT_SCALES.map((scale) => (
              <button
                key={scale.value}
                type="button"
                className="a11y-scale-btn"
                aria-pressed={settings.textScale === scale.value}
                onClick={() => setTextScale(scale.value)}
              >
                {scale.sample} {scale.label}
              </button>
            ))}
          </div>
        </div>

        <label className="a11y-option">
          <input
            type="checkbox"
            checked={settings.highContrast}
            onChange={(event) => setHighContrast(event.target.checked)}
          />
          <span>
            <span className="a11y-option__label a11y-contrast-label">
              <svg className="a11y-contrast-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M12 2.5 21 21H3L12 2.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                <path d="M12 5.8 18.2 18.8H12V5.8Z" fill="currentColor" />
                <path d="M12 18.8c-1.8 0-3.4.8-4.3 2.2h8.6c-.9-1.4-2.5-2.2-4.3-2.2Z" fill="currentColor" />
              </svg>
              {t('contrastChange')}
            </span>
            <span className="a11y-option__hint">
              Czarny tekst na białym tle, grubsze ramki i mocniejsze zaznaczenie aktywnego pola.
            </span>
          </span>
        </label>

        <label className="a11y-option">
          <input
            type="checkbox"
            checked={settings.darkMode}
            onChange={(event) => setDarkMode(event.target.checked)}
          />
          <span>
            <span className="a11y-option__label a11y-contrast-label">
              <svg className="a11y-contrast-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path
                  d="M15.2 3.1a8.4 8.4 0 1 0 5.7 14.6A8.7 8.7 0 0 1 15.2 3.1Z"
                  fill="currentColor"
                />
              </svg>
              {t('darkMode')}
            </span>
            <span className="a11y-option__hint">{t('darkModeHint')}</span>
          </span>
        </label>

        <label className="a11y-option">
          <input
            type="checkbox"
            checked={settings.reducedMotion}
            onChange={(event) => setReducedMotion(event.target.checked)}
          />
          <span>
            <span className="a11y-option__label">Mniej ruchu</span>
            <span className="a11y-option__hint">Wyłącza animacje i przesuwanie paneli.</span>
          </span>
        </label>

        {activeCount > 0 && (
          <button type="button" className="link-button" onClick={resetDisplay}>
            Przywróć standardowy wygląd
          </button>
        )}

        {onRequestTour && (
          <div className="a11y-tour-replay">
            <button type="button" className="btn btn--ghost" onClick={onRequestTour}>
              {t('tourReplay')}
            </button>
            <p className="a11y-option__hint">{t('tourReplayHint')}</p>
          </div>
        )}
      </fieldset>

      <p className="a11y-form__lead">
        Plan dnia i trasy dopasujemy do ustawień poniżej. Informacje o barierach bierzemy wyłącznie ze źródeł.
      </p>

      <fieldset>
        <legend>Jak się poruszasz</legend>
        {MOVING.map(renderOption)}
        <label className="a11y-option">
          <input
            type="checkbox"
            checked={noTransfers}
            onChange={(event) => setNoTransfers(event.target.checked)}
          />
          <span>
            <span className="a11y-option__label">Bez przesiadek</span>
            <span className="a11y-option__hint">Tylko trasy jednym tramwajem lub autobusem.</span>
          </span>
        </label>
      </fieldset>

      <fieldset>
        <legend>Wygoda i potrzeby</legend>
        {COMFORT.map(renderOption)}
      </fieldset>

      <div className="a11y-form__actions">
        <button type="submit" className="btn btn--primary">
          Zapisz ustawienia planu
        </button>
      </div>
    </form>
  )
}
