import { useState } from 'react'
import { Layout } from '../components/Layout'
import { AccessibilitySheet } from '../components/context/AccessibilitySheet'
import { DesktopShell } from '../components/layout/DesktopShell'
import { MobileShell } from '../components/layout/MobileShell'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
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
  const { reloadProfile } = useDayPlanner()
  const isDesktop = useMediaQuery('(min-width: 1100px)')
  const [showOnboarding, setShowOnboarding] = useState(() => !loadOnboarding().finished)
  const [onboardingKey, setOnboardingKey] = useState(0)
  const [accessibilityOpen, setAccessibilityOpen] = useState(false)

  function replaySurvey() {
    resetOnboarding()
    setOnboardingKey((key) => key + 1)
    setShowOnboarding(true)
  }

  return (
    <Layout
      className={isDesktop ? 'app-shell--desktop' : 'app-shell--mobile'}
      onReplaySurvey={replaySurvey}
      headerActions={
        <button
          type="button"
          className="btn btn--ghost btn--compact header-a11y"
          onClick={() => setAccessibilityOpen(true)}
        >
          Ułatwienia
        </button>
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
      {isDesktop ? (
        <DesktopShell />
      ) : (
        <MobileShell onOpenAccessibility={() => setAccessibilityOpen(true)} />
      )}
      <AccessibilitySheet open={accessibilityOpen} onClose={() => setAccessibilityOpen(false)} />
    </Layout>
  )
}
