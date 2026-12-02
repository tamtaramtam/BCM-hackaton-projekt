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
import { SurveyBot } from './SurveyBot'

type Step = 'welcome' | 'choose' | 'bot' | 'matched' | 'age' | 'interests' | 'extras' | 'account'

type OnboardingFlowProps = {
  onFinished: () => void
  /** Wejście ze strony startowej pomija planszę powitalną i zaczyna od ankiety. */
  initialStep?: Step
}

const AGE_OPTIONS = Object.entries(AGE_RANGE_LABELS) as [AgeRange, string][]
const INTEREST_OPTIONS = Object.entries(INTEREST_LABELS) as [Interest, string][]
const TRANSPORT_OPTIONS = Object.entries(TRANSPORT_LABELS) as [
  TransportPreference,
  string,
][]
const ACCESS_OPTIONS = Object.entries(ACCESSIBILITY_LABELS) as [
  AccessibilityNeed,
  string,
][]

function Progress({ step }: { step: number }) {
  return (
    <div className="onboarding__progress">
      <p className="onboarding__step">Pytanie {step} z 3</p>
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
      setError('Wybierz co najmniej 3 zainteresowania.')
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
            <h2 id="onboarding-title">Masz wolny czas? Sprawdź, co dziś w Gdańsku.</h2>
            <p className="onboarding__lead">
              Odpowiedz na trzy krótkie pytania, a podpowiemy wydarzenia i miejsca dopasowane do
              Ciebie. Możesz to pominąć — aplikacja działa także bez ankiety i bez konta.
            </p>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={goSurvey}>
                Zrób krótką ankietę
              </button>
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                Pomiń i przejdź dalej
              </button>
            </div>
            <div className="onboarding__a11y-box">
              <p>Wolisz prostszy układ i większy tekst?</p>
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                onClick={() => {
                  setSimplified(true)
                  skipAll()
                }}
              >
                Włącz tryb uproszczony
              </button>
            </div>
          </>
        )}

        {step === 'choose' && (
          <>
            <h2 id="onboarding-title">Jak chcesz wypełnić ankietę?</h2>
            <p className="onboarding__lead">
              Możesz zaznaczyć odpowiedzi sam albo opowiedzieć asystentowi, co lubisz. On dopasuje
              to do kategorii, których używa aplikacja.
            </p>
            <div className="survey-paths">
              <button type="button" className="choice survey-path" onClick={() => setStep('age')}>
                <strong>Wypełnię sam</strong>
                <span>Trzy krótkie pytania, krok po kroku.</span>
              </button>
              <button type="button" className="choice survey-path" onClick={() => setStep('bot')}>
                <strong>Porozmawiam z asystentem</strong>
                <span>Piszesz albo mówisz, a on wybiera kategorie za Ciebie.</span>
              </button>
            </div>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                Pomiń ankietę
              </button>
            </div>
          </>
        )}

        {step === 'bot' && (
          <>
            <h2 id="onboarding-title">Ankieta z asystentem</h2>
            <p className="onboarding__lead">
              Napisz albo powiedz, co lubisz robić. Asystent dopyta o wiek i dojazd, a potem zapisze
              to jako kategorie aplikacji.
            </p>
            <SurveyBot onSaved={acceptBotProfile} onManual={() => setStep('age')} />
          </>
        )}

        {step === 'matched' && (
          <>
            <h2 id="onboarding-title">Dopasowane zainteresowania</h2>
            <p className="onboarding__lead">
              {prefs.age_range ? `${AGE_RANGE_LABELS[prefs.age_range]}. ` : ''}
              Tak zapisaliśmy to, co powiedziałeś.
            </p>
            <div className="choice-grid choice-grid--wrap" aria-label="Dopasowane kategorie">
              {prefs.interests.map((interest) => (
                <span key={interest} className="choice is-active">
                  {INTEREST_LABELS[interest]}
                </span>
              ))}
            </div>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={() => setStep('account')}>
                Dalej
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setStep('interests')}>
                Popraw ręcznie
              </button>
            </div>
          </>
        )}

        {step === 'age' && (
          <>
            <Progress step={1} />
            <h2 id="onboarding-title">Jaki jest Twój przedział wiekowy?</h2>
            <p className="onboarding__lead">Wybierz jedną odpowiedź.</p>
            <div className="choice-grid" role="group" aria-label="Przedział wiekowy">
              {AGE_OPTIONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`choice ${prefs.age_range === value ? 'is-active' : ''}`}
                  onClick={() => chooseAge(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                Pomiń ankietę
              </button>
            </div>
          </>
        )}

        {step === 'interests' && (
          <>
            <Progress step={2} />
            <h2 id="onboarding-title">Co lubisz robić?</h2>
            <p className="onboarding__lead">
              Zaznacz co najmniej trzy. Wybrano: {prefs.interests.length}.
            </p>
            <div className="choice-grid choice-grid--wrap" role="group" aria-label="Zainteresowania">
              {INTEREST_OPTIONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`choice ${prefs.interests.includes(value) ? 'is-active' : ''}`}
                  onClick={() => toggleInterest(value)}
                  aria-pressed={prefs.interests.includes(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {error && <p className="form-error">{error}</p>}
            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={continueFromInterests}>
                Dalej
              </button>
              <button type="button" className="btn btn--ghost" onClick={skipAll}>
                Pomiń ankietę
              </button>
            </div>
          </>
        )}

        {step === 'extras' && (
          <>
            <Progress step={3} />
            <h2 id="onboarding-title">Jak zwykle się przemieszczasz?</h2>
            <p className="onboarding__lead">To pytanie jest opcjonalne.</p>
            <div className="choice-grid" role="group" aria-label="Transport">
              {TRANSPORT_OPTIONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`choice ${prefs.preferred_transport === value ? 'is-active' : ''}`}
                  onClick={() =>
                    persistPrefs({ ...prefs, preferred_transport: value, profile_skipped: false })
                  }
                >
                  {label}
                </button>
              ))}
            </div>

            <h3 className="onboarding__sub">Ułatwienia (opcjonalnie)</h3>
            <div className="choice-grid choice-grid--wrap" role="group" aria-label="Ułatwienia">
              {ACCESS_OPTIONS.map(([value, label]) => {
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
                    {label}
                  </button>
                )
              })}
            </div>

            <div className="onboarding__actions">
              <button type="button" className="btn btn--primary" onClick={finishSurvey}>
                Zakończ ankietę
              </button>
              <button type="button" className="btn btn--ghost" onClick={finishSurvey}>
                Pomiń to pytanie
              </button>
            </div>
          </>
        )}

        {step === 'account' && (
          <>
            <h2 id="onboarding-title">Chcesz założyć konto?</h2>
            <p className="onboarding__lead">
              Konto przyda się, jeśli chcesz zapisać ulubione pomysły na innych urządzeniach.
              Nie musisz go zakładać — wszystko działa też bez logowania.
            </p>
            <div className="onboarding__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  finishEverything({ account_prompt_done: true })
                  openRegister()
                }}
              >
                Utwórz konto
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => finishEverything({ account_prompt_done: true })}
              >
                Kontynuuj bez konta
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
