import { useMemo, useState } from 'react'
import { geocodeLocation } from '../../api'
import { GDANSK_DISTRICTS } from '../../data/gdanskDistricts'
import { useAuth } from '../../context/AuthContext'
import { loadGuestProfile, saveGuestProfile } from '../../lib/profileCookie'
import { loadOnboarding, saveOnboarding } from '../../lib/onboarding'
import { supabase } from '../../lib/supabase'
import { INTEREST_LABELS } from '../../types/labels'
import {
  type GuestProfileCookie,
  type Interest,
  type ProfilePreferences,
  type SearchArea,
} from '../../types/user'

type OnboardingFlowProps = {
  onFinished: () => void
  initialProfile?: GuestProfileCookie
}

const INTEREST_OPTIONS = Object.entries(INTEREST_LABELS) as [Interest, string][]

export function OnboardingFlow({ onFinished, initialProfile }: OnboardingFlowProps) {
  const { user } = useAuth()
  const initial = useMemo(
    () => initialProfile ?? loadGuestProfile(),
    [initialProfile],
  )
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [area, setArea] = useState<SearchArea>(initial.search_area)
  const [prefs, setPrefs] = useState<ProfilePreferences>(initial.preferences)
  const [error, setError] = useState<string | null>(null)
  const [geocoding, setGeocoding] = useState(false)
  const [saving, setSaving] = useState(false)

  async function continueFromLocation() {
    if (!area.district) {
      setError('Wybierz dzielnicę Gdańska.')
      return
    }

    setError(null)
    setGeocoding(true)
    try {
      const location = await geocodeLocation(area.district, area.street)
      setArea((current) => ({ ...current, ...location }))
      setStep(2)
    } catch (geocodeError) {
      setError(
        geocodeError instanceof Error
          ? geocodeError.message
          : 'Nie udało się ustalić lokalizacji.',
      )
    } finally {
      setGeocoding(false)
    }
  }

  function toggleInterest(interest: Interest) {
    const interests = prefs.interests.includes(interest)
      ? prefs.interests.filter((item) => item !== interest)
      : [...prefs.interests, interest]
    setPrefs({ ...prefs, interests, profile_skipped: false })
    setError(null)
  }

  async function finish() {
    if (prefs.interests.length < 3) {
      setError('Wybierz co najmniej 3 zainteresowania.')
      return
    }

    const preferences: ProfilePreferences = {
      ...prefs,
      profile_skipped: false,
      profile_completed: true,
    }
    const searchArea = { ...area, street: area.street?.trim() || null }
    const guest = loadGuestProfile()
    saveGuestProfile({ ...guest, preferences, search_area: searchArea })
    setSaving(true)
    setError(null)

    try {
      if (user && supabase) {
        const { error: saveError } = await supabase
          .from('profiles')
          .update({
            interests: preferences.interests,
            include_paid_events: preferences.include_paid_events,
            profile_skipped: false,
            profile_completed: true,
            search_district: searchArea.district,
            search_street: searchArea.street,
            search_radius_km: searchArea.radius_km,
            search_latitude: searchArea.latitude,
            search_longitude: searchArea.longitude,
          })
          .eq('id', user.id)

        if (saveError) throw saveError
      }

      saveOnboarding({
        ...loadOnboarding(),
        finished: true,
        survey_done: true,
        survey_skipped: false,
        account_prompt_done: true,
      })
      onFinished()
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? `Nie udało się zapisać profilu: ${saveError.message}`
          : 'Nie udało się zapisać profilu.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="onboarding__panel">
        <p className="onboarding__step">Krok {step} z 3</p>

        {step === 1 && (
          <>
            <h2 id="onboarding-title">Gdzie szukamy wydarzeń?</h2>
            <p className="onboarding__lead">
              Wybierz dzielnicę. Ulica jest opcjonalna i pozwoli dokładniej ustalić punkt na mapie.
            </p>
            <label className="field">
              <span>Dzielnica Gdańska</span>
              <select
                value={area.district ?? ''}
                disabled={geocoding}
                onChange={(event) =>
                  setArea({
                    ...area,
                    district: event.target.value || null,
                    latitude: null,
                    longitude: null,
                  })
                }
              >
                <option value="">Wybierz dzielnicę</option>
                {GDANSK_DISTRICTS.map((district) => (
                  <option key={district} value={district}>{district}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Ulica (opcjonalnie)</span>
              <input
                type="text"
                maxLength={120}
                autoComplete="address-line1"
                placeholder="np. Długa"
                disabled={geocoding}
                value={area.street ?? ''}
                onChange={(event) =>
                  setArea({
                    ...area,
                    street: event.target.value || null,
                    latitude: null,
                    longitude: null,
                  })
                }
              />
            </label>
            <p className="hint">
              Dzielnica i opcjonalna nazwa ulicy zostaną wysłane do Nominatim
              (OpenStreetMap), aby wyznaczyć punkt mapy. Nie wpisuj numeru budynku.
              {' '}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                © OpenStreetMap
              </a>
            </p>
            <div className="onboarding__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void continueFromLocation()}
                disabled={geocoding || !area.district}
              >
                {geocoding ? 'Ustalam lokalizację…' : 'Dalej'}
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 id="onboarding-title">Jak daleko szukać?</h2>
            <p className="onboarding__lead">
              Wydarzenia w większej odległości od wybranego punktu nie będą pokazywane.
            </p>
            <label className="field">
              <span>Zasięg: <strong>{area.radius_km} km</strong></span>
              <input
                type="range"
                min={1}
                max={25}
                step={1}
                value={area.radius_km}
                onChange={(event) =>
                  setArea({ ...area, radius_km: Number(event.target.value) })
                }
              />
            </label>
            <div className="onboarding__actions">
              <button type="button" className="btn btn--ghost" onClick={() => setStep(1)}>
                Wstecz
              </button>
              <button type="button" className="btn btn--primary" onClick={() => setStep(3)}>
                Dalej
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h2 id="onboarding-title">Co Cię interesuje?</h2>
            <p className="onboarding__lead">Wybierz co najmniej 3 kategorie.</p>
            <div className="choice-grid choice-grid--wrap" role="group" aria-label="Zainteresowania">
              {INTEREST_OPTIONS.map(([value, label]) => {
                const active = prefs.interests.includes(value)
                return (
                  <button
                    key={value}
                    type="button"
                    className={`choice ${active ? 'is-active' : ''}`}
                    onClick={() => toggleInterest(value)}
                    aria-pressed={active}
                    disabled={saving}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            <label className="ws-check onboarding__paid">
              <input
                type="checkbox"
                checked={prefs.include_paid_events}
                disabled={saving}
                onChange={(event) =>
                  setPrefs({ ...prefs, include_paid_events: event.target.checked })
                }
              />
              Pokazuj również płatne wydarzenia
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="onboarding__actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setStep(2)}
                disabled={saving}
              >
                Wstecz
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void finish()}
                disabled={saving || prefs.interests.length < 3}
              >
                {saving ? 'Zapisuję…' : 'Zapisz i przejdź do aplikacji'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
