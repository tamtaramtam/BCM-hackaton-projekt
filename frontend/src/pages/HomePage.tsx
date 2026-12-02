import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { AccessibilitySheet } from '../components/context/AccessibilitySheet'
import { DesktopShell } from '../components/layout/DesktopShell'
import { MobileShell } from '../components/layout/MobileShell'
import { SimplifiedHome } from '../components/layout/SimplifiedHome'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { AgentChrome } from '../components/assistant/AssistantDrawer'
import { AppTour } from '../components/tour/AppTour'
import { useAuth } from '../context/AuthContext'
import { useAccessibilityDisplay } from '../context/accessibilityDisplay'
import { useLanguage } from '../context/language'
import { LanguageToggle } from '../components/accessibility/LanguageToggle'
import { Icon } from '../components/ui/Icon'
import { clearTourSeen, hasSeenTour, tourSubjectId } from '../lib/appTour'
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

type PlanEntryState = {
  survey?: boolean
}

function Home() {
  const location = useLocation()
  const fromLanding = Boolean((location.state as PlanEntryState | null)?.survey)
  const { user } = useAuth()
  const { profile, freeTime, reloadProfile } = useDayPlanner()
  const { settings, activeCount } = useAccessibilityDisplay()
  const { t } = useLanguage()
  const isDesktop = useMediaQuery('(min-width: 1100px)')
  const [showOnboarding, setShowOnboarding] = useState(
    () => fromLanding || !loadOnboarding().finished,
  )
  const [entryStep, setEntryStep] = useState<'welcome' | 'choose'>(() =>
    fromLanding ? 'choose' : 'welcome',
  )
  const [onboardingKey, setOnboardingKey] = useState(0)
  const [accessibilityOpen, setAccessibilityOpen] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const subjectId = tourSubjectId(user?.id)

  // Po ankiecie (ukończonej lub pominiętej) — też dla gościa bez konta / cookies.
  useEffect(() => {
    if (showOnboarding || !isDesktop || settings.simplified) return
    if (hasSeenTour(subjectId)) return
    const timer = window.setTimeout(() => setTourOpen(true), 450)
    return () => window.clearTimeout(timer)
  }, [showOnboarding, isDesktop, settings.simplified, subjectId])

  function startTour() {
    clearTourSeen(subjectId)
    setAccessibilityOpen(false)
    window.setTimeout(() => setTourOpen(true), 200)
  }

  const planA11yCount =
    (profile.profile_skipped ? 0 : profile.accessibility_needs.length) +
    (freeTime.mobility.max_transfers === 0 ? 1 : 0)
  const totalA11yCount = activeCount + planA11yCount

  function replaySurvey() {
    resetOnboarding()
    setEntryStep('welcome')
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
          <LanguageToggle />
        </div>
      }
      headerBesideLogout={
        <button
          type="button"
          className={`btn btn--ghost btn--compact header-a11y-btn ${totalA11yCount > 0 ? 'is-active' : ''}`}
          onClick={() => setAccessibilityOpen(true)}
          data-tour="settings"
        >
          <Icon name="settings" />
          {t('settings')}
          {totalA11yCount > 0 && (
            <span className="header-a11y-badge" aria-label={`${t('activeAccessibility')}: ${totalA11yCount}`}>
              {totalA11yCount}
            </span>
          )}
        </button>
      }
    >
      <AgentChrome>
      {showOnboarding && (
        <OnboardingFlow
          key={onboardingKey}
          initialStep={entryStep}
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
      <AccessibilitySheet
        open={accessibilityOpen}
        onClose={() => setAccessibilityOpen(false)}
        onRequestTour={isDesktop && !settings.simplified ? startTour : undefined}
      />
      <AppTour userId={subjectId} open={tourOpen} onClose={() => setTourOpen(false)} />
      </AgentChrome>
    </Layout>
  )
}
