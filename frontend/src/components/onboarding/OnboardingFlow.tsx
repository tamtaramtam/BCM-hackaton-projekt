import { useMemo, useState } from 'react'
import {
  ACCESSIBILITY_LABELS,
  AGE_RANGE_LABELS,
  INTEREST_LABELS,
  TRANSPORT_LABELS,
} from '../../types/labels'
import {
  emptyPreferences,
  type AgeRange,
  type Interest,
  type ProfilePreferences,
  type TransportPreference,
  type AccessibilityNeed,
} from '../../types/user'
import { loadGuestProfile, saveGuestProfile } from '../../lib/profileCookie'
import {
  loadOnboarding,
  saveOnboarding,
  type OnboardingState,
} from '../../lib/onboarding'
import { useAuth } from '../../context/AuthContext'
import { useAccessibilityDisplay } from '../../context/accessibilityDisplay'
import { useLanguage } from '../../context/language'
import { accessLabel, ageLabel, interestLabel, transportLabel } from '../../i18n/dictionaries'
import { SurveyBot } from './SurveyBot'

type Step = 'welcome' | 'choose' | 'bot' | 'matched' | 'age' | 'interests' | 'extras' | 'account'

type OnboardingFlowProps = {
  onFinished: () => void
  /** Wejście ze strony startowej pomija planszę powitalną i zaczyna od ankiety. */
  initialStep?: Step
}

const AGE_IDS = Object.keys(AGE_RANGE_LABELS) as AgeRange[]
const INTEREST_IDS = Object.keys(INTEREST_LABELS) as Interest[]
const TRANSPORT_IDS = Object.keys(TRANSPORT_LABELS) as TransportPreference[]
const ACCESS_IDS = Object.keys(ACCESSIBILITY_LABELS) as AccessibilityNeed[]

function Progress({ step }: { step: number }) {
  const { t } = useLanguage()
  return (
    <div className="onboarding__progress">
      <p className="onboarding__step">{t('questionOf', { step })}</p>
      <ol aria-hidden="true">
        {[1, 2, 3].map((index) => (
          <li key={index} className={index <= step ? 'is-done' : ''} />
        ))}
      </ol>
    </div>
  )
}

export function OnboardingFlow({ onFinished, initialStep = 'welcome' }: OnboardingFlowProps) {
  const { openRegister } = useAuth()
  const { setSimplified } = useAccessibilityDisplay()
  const { t } = useLanguage()
  const initial = useMemo(() => loadGuestProfile(), [])
  const [step, setStep] = useState<Step>(initialStep)
  const [prefs, setPrefs] = useState<ProfilePreferences>(initial.preferences)
  const [error, setError] = useState<string | null>(null)

  function persistOnboarding(patch: Partial<OnboardingState>) {
    const next = { ...loadOnboarding(), ...patch }
    saveOnboarding(next)
  }

  function persistPrefs(next: ProfilePreferences) {
    setPrefs(next)
    const guest = loadGuestProfile()
    saveGuestProfile({ ...guest, preferences: next })
  }

  function finishEverything(extra?: Partial<OnboardingState>) {
    persistOnboarding({
      finished: true,
      account_prompt_done: true,
      ...extra,
    })
    onFinished()
  }

  function skipAll() {
    const skipped: ProfilePreferences = {
      ...emptyPreferences(),
      profile_skipped: true,
      profile_completed: false,
    }
    persistPrefs(skipped)
    finishEverything({
      survey_done: false,
      survey_skipped: true,
    })
  }

  function goSurvey() {
    setError(null)
    setStep('choose')
  }

  function acceptBotProfile(next: ProfilePreferences) {
    persistPrefs(next)
    persistOnboarding({
      survey_done: true,
      survey_skipped: false,
    })
    setStep('matched')
  }

  function chooseAge(age: AgeRange) {
    persistPrefs({ ...prefs, age_range: age, profile_skipped: false })
    setStep('interests')
  }

  function toggleInterest(interest: Interest) {
    const selected = prefs.interests.includes(interest)
    const interests = selected
      ? prefs.interests.filter((item) => item !== interest)
      : [...prefs.interests, interest]

    setError(null)
    persistPrefs({ ...prefs, interests, profile_skipped: false })
  }

  function continueFromInterests() {
    if (prefs.interests.length < 3) {
      setError(t('interestsError'))
      return
    }
    setError(null)
    setStep('extras')
  }

  function finishSurvey() {
    const completed: ProfilePreferences = {
      ...prefs,
      profile_skipped: false,
      profile_completed: Boolean(prefs.age_range && prefs.interests.length >= 3),
    }
    persistPrefs(completed)
    persistOnboarding({
      survey_done: true,
      survey_skipped: false,
    })
    setStep('account')
  }

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className={`onboarding__panel${step === 'bot' ? ' onboarding__panel--chat' : ''}`}>
        {step === 'welcome' && (
          <>
            <h2 id="onboarding-title">{t('welcomeTitle')}</h2>
            <p className="onboarding__lead">{t('welcomeLead')}</p>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={goSurvey}>
                {t('welcomeStart')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                {t('welcomeSkip')}
              </button>
            </div>
            <div className="onboarding__a11y-box">
              <p>{t('welcomeSimpleAsk')}</p>
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                onClick={() => {
                  setSimplified(true)
                  skipAll()
                }}
              >
                {t('welcomeSimpleOn')}
              </button>
            </div>
          </>
        )}

        {step === 'choose' && (
          <>
            <h2 id="onboarding-title">{t('chooseTitle')}</h2>
            <p className="onboarding__lead">{t('chooseLead')}</p>
            <div className="survey-paths">
              <button type="button" className="choice survey-path" onClick={() => setStep('age')}>
                <strong>{t('chooseManual')}</strong>
                <span>{t('chooseManualHint')}</span>
              </button>
              <button type="button" className="choice survey-path" onClick={() => setStep('bot')}>
                <strong>{t('chooseBot')}</strong>
                <span>{t('chooseBotHint')}</span>
              </button>
            </div>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                {t('skipSurvey')}
              </button>
            </div>
          </>
        )}

        {step === 'bot' && (
          <>
            <h2 id="onboarding-title">{t('botTitle')}</h2>
            <p className="onboarding__lead">{t('botLead')}</p>
            <SurveyBot onSaved={acceptBotProfile} onManual={() => setStep('age')} />
          </>
        )}

        {step === 'matched' && (
          <>
            <h2 id="onboarding-title">{t('matchedTitle')}</h2>
            <p className="onboarding__lead">
              {prefs.age_range ? `${ageLabel(prefs.age_range)}. ` : ''}
              {t('matchedLead')}
            </p>
            <div className="choice-grid choice-grid--wrap" aria-label={t('matchedAria')}>
              {prefs.interests.map((interest) => (
                <span key={interest} className="choice is-active">
                  {interestLabel(interest)}
                </span>
              ))}
            </div>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={() => setStep('account')}>
                {t('next')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setStep('interests')}>
                {t('fixManually')}
              </button>
            </div>
          </>
        )}

        {step === 'age' && (
          <>
            <Progress step={1} />
            <h2 id="onboarding-title">{t('ageTitle')}</h2>
            <p className="onboarding__lead">{t('ageLead')}</p>
            <div className="choice-grid" role="group" aria-label={t('ageAria')}>
              {AGE_IDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`choice ${prefs.age_range === value ? 'is-active' : ''}`}
                  onClick={() => chooseAge(value)}
                >
                  {ageLabel(value)}
                </button>
              ))}
            </div>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                {t('skipSurvey')}
              </button>
            </div>
          </>
        )}

        {step === 'interests' && (
          <>
            <Progress step={2} />
            <h2 id="onboarding-title">{t('interestsTitle')}</h2>
            <p className="onboarding__lead">{t('interestsLead', { count: prefs.interests.length })}</p>
            <div className="choice-grid choice-grid--wrap" role="group" aria-label={t('interestsAria')}>
              {INTEREST_IDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`choice ${prefs.interests.includes(value) ? 'is-active' : ''}`}
                  onClick={() => toggleInterest(value)}
                  aria-pressed={prefs.interests.includes(value)}
                >
                  {interestLabel(value)}
                </button>
              ))}
            </div>
            {error && <p className="form-error">{error}</p>}
            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={continueFromInterests}>
                {t('next')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                {t('skipSurvey')}
              </button>
            </div>
          </>
        )}

        {step === 'extras' && (
          <>
            <Progress step={3} />
            <h2 id="onboarding-title">{t('transportTitle')}</h2>
            <p className="onboarding__lead">{t('optionalQuestion')}</p>
            <div className="choice-grid" role="group" aria-label={t('transportAria')}>
              {TRANSPORT_IDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`choice ${prefs.preferred_transport === value ? 'is-active' : ''}`}
                  onClick={() =>
                    persistPrefs({ ...prefs, preferred_transport: value, profile_skipped: false })
                  }
                >
                  {transportLabel(value)}
                </button>
              ))}
            </div>

            <h3 className="onboarding__sub">{t('accessTitle')}</h3>
            <div className="choice-grid choice-grid--wrap" role="group" aria-label={t('accessAria')}>
              {ACCESS_IDS.map((value) => {
                const active = prefs.accessibility_needs.includes(value)
                return (
                  <button
                    key={value}
                    type="button"
                    className={`choice ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => {
                      const accessibility_needs = active
                        ? prefs.accessibility_needs.filter((item) => item !== value)
                        : [...prefs.accessibility_needs, value]
                      persistPrefs({ ...prefs, accessibility_needs, profile_skipped: false })
                    }}
                  >
                    {accessLabel(value)}
                  </button>
                )
              })}
            </div>

            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={finishSurvey}>
                {t('finishSurvey')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={finishSurvey}>
                {t('skipQuestion')}
              </button>
            </div>
          </>
        )}

        {step === 'account' && (
          <>
            <h2 id="onboarding-title">{t('accountTitle')}</h2>
            <p className="onboarding__lead">{t('accountLead')}</p>
            <div className="onboarding__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  finishEverything({ account_prompt_done: true })
                  openRegister()
                }}
              >
                {t('register')}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => finishEverything({ account_prompt_done: true })}
              >
                {t('continueWithout')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
