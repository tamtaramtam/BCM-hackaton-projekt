import { useState } from 'react'
import { Layout } from '../components/Layout'
import { AccessibilitySheet } from '../components/context/AccessibilitySheet'
import { DesktopShell } from '../components/layout/DesktopShell'
import { MobileShell } from '../components/layout/MobileShell'
import { SimplifiedHome } from '../components/layout/SimplifiedHome'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { useAccessibilityDisplay } from '../context/accessibilityDisplay'
import { DayPlannerProvider } from '../lib/dayPlanner/DayPlannerProvider'
import { useDayPlanner } from '../lib/dayPlanner/useDayPlanner'
import { loadOnboarding, resetOnboarding } from '../lib/onboarding'
import { useMediaQuery } from '../lib/useMediaQuery'

export function HomePage() {
  return (
    <DayPlannerProvider>
      <Home />
    </DayPlannerProvider>
  )
}

function Home() {
  const { profile, freeTime, reloadProfile } = useDayPlanner()
  const { settings, activeCount, setSimplified, cycleTextScale } = useAccessibilityDisplay()
  const isDesktop = useMediaQuery('(min-width: 1100px)')
  const [showOnboarding, setShowOnboarding] = useState(() => !loadOnboarding().finished)
  const [onboardingKey, setOnboardingKey] = useState(0)
  const [accessibilityOpen, setAccessibilityOpen] = useState(false)

  const planA11yCount =
    (profile.profile_skipped ? 0 : profile.accessibility_needs.length) +
    (freeTime.mobility.max_transfers === 0 ? 1 : 0)
  const totalA11yCount = activeCount + planA11yCount

  const textBadge =
    settings.textScale === 'xlarge' ? 'A++' : settings.textScale === 'large' ? 'A+' : 'Aa'

  function replaySurvey() {
    resetOnboarding()
    setOnboardingKey((key) => key + 1)
    setShowOnboarding(true)
  }

  return (
    <Layout
      className={
        settings.simplified
          ? 'app-shell--simple'
          : isDesktop
            ? 'app-shell--desktop'
            : 'app-shell--mobile'
      }
      onReplaySurvey={replaySurvey}
      headerActions={
        <div className="header-a11y-group">
          <button
            type="button"
            className={`btn btn--ghost btn--compact header-a11y-btn ${settings.textScale !== 'normal' ? 'is-active' : ''}`}
            onClick={cycleTextScale}
            aria-label={`Zmień rozmiar tekstu (teraz: ${
              settings.textScale === 'normal'
                ? 'normalny'
                : settings.textScale === 'large'
                  ? 'duży'
                  : 'bardzo duży'
            })`}
            title="Powiększ lub zmniejsz tekst"
          >
            {textBadge}
          </button>
          <button
            type="button"
            className={`btn btn--ghost btn--compact header-a11y-btn header-a11y-simple ${settings.simplified ? 'is-active' : ''}`}
            aria-pressed={settings.simplified}
            onClick={() => setSimplified(!settings.simplified)}
          >
            {settings.simplified ? 'Tryb uproszczony ✓' : 'Tryb uproszczony'}
          </button>
          <button
            type="button"
            className={`btn btn--ghost btn--compact header-a11y-btn ${totalA11yCount > 0 ? 'is-active' : ''}`}
            onClick={() => setAccessibilityOpen(true)}
          >
            Dostępność
            {totalA11yCount > 0 && (
              <span className="header-a11y-badge" aria-label={`Aktywne ułatwienia: ${totalA11yCount}`}>
                {totalA11yCount}
              </span>
            )}
          </button>
        </div>
      }
    >
      {showOnboarding && (
        <OnboardingFlow
          key={onboardingKey}
          onFinished={() => {
            setShowOnboarding(false)
            reloadProfile()
          }}
        />
      )}
      {settings.simplified ? (
        <SimplifiedHome onOpenAccessibility={() => setAccessibilityOpen(true)} />
      ) : isDesktop ? (
        <DesktopShell />
      ) : (
        <MobileShell onOpenAccessibility={() => setAccessibilityOpen(true)} />
      )}
      <AccessibilitySheet open={accessibilityOpen} onClose={() => setAccessibilityOpen(false)} />
    </Layout>
  )
}
