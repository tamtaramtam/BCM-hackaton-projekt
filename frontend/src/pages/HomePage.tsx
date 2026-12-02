import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { AccessibilitySheet } from '../components/context/AccessibilitySheet'
import { DesktopShell } from '../components/layout/DesktopShell'
import { MobileShell } from '../components/layout/MobileShell'
import { SimplifiedHome } from '../components/layout/SimplifiedHome'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { AgentChrome } from '../components/assistant/AssistantDrawer'
import { useAccessibilityDisplay } from '../context/accessibilityDisplay'
import { useLanguage } from '../context/language'
import { LanguageToggle } from '../components/accessibility/LanguageToggle'
import { ContrastToggle } from '../components/accessibility/ContrastToggle'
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
  const { profile, freeTime, reloadProfile } = useDayPlanner()
  const { settings, activeCount, setSimplified, stepTextScale } = useAccessibilityDisplay()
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

  const planA11yCount =
    (profile.profile_skipped ? 0 : profile.accessibility_needs.length) +
    (freeTime.mobility.max_transfers === 0 ? 1 : 0)
  const totalA11yCount = activeCount + planA11yCount

  const textBadge =
    settings.textScale === 'xlarge' ? '150%' : settings.textScale === 'large' ? '120%' : '100%'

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
          <div className="header-text-size" role="group" aria-label="Rozmiar tekstu">
            {settings.textScale !== 'normal' && (
              <span className="header-text-size__value" aria-live="polite">
                {textBadge}
              </span>
            )}
            <button
              type="button"
              className="btn btn--ghost btn--compact header-a11y-btn"
              onClick={() => stepTextScale(-1)}
              disabled={settings.textScale === 'normal'}
              aria-label={t('decreaseText')}
              title={t('decreaseText')}
            >
              A−
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--compact header-a11y-btn"
              onClick={() => stepTextScale(1)}
              disabled={settings.textScale === 'xlarge'}
              aria-label={t('increaseText')}
              title={t('increaseText')}
            >
              A+
            </button>
          </div>
          <ContrastToggle />
          <LanguageToggle />
          <button
            type="button"
            className={`btn btn--ghost btn--compact header-a11y-btn header-a11y-simple ${settings.simplified ? 'is-active' : ''}`}
            aria-pressed={settings.simplified}
            onClick={() => setSimplified(!settings.simplified)}
          >
            {settings.simplified
              ? `${t('simplifiedMode')} ✓`
              : t('simplifiedMode')}
          </button>
          <button
            type="button"
            className={`btn btn--ghost btn--compact header-a11y-btn ${totalA11yCount > 0 ? 'is-active' : ''}`}
            onClick={() => setAccessibilityOpen(true)}
          >
            {t('accessibility')}
            {totalA11yCount > 0 && (
              <span className="header-a11y-badge" aria-label={`${t('activeAccessibility')}: ${totalA11yCount}`}>
                {totalA11yCount}
              </span>
            )}
          </button>
        </div>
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
      <AccessibilitySheet open={accessibilityOpen} onClose={() => setAccessibilityOpen(false)} />
      </AgentChrome>
    </Layout>
  )
}
