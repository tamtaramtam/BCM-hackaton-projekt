import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/language'
import { accessLabel, ageLabel, discountLabel, interestLabel, transportLabel } from '../../i18n/dictionaries'
import { DistrictSelect } from './DistrictSelect'
import { loadAccountDraft, saveAccountDraft, type AccountDraft } from '../../lib/accountProfile'
import {
  ACCESSIBILITY_LABELS,
  AGE_RANGE_LABELS,
  DISCOUNT_LABELS,
  INTEREST_LABELS,
  TRANSPORT_LABELS,
} from '../../types/labels'
import {
  emptyPreferences,
  type AccessibilityNeed,
  type AgeRange,
  type DiscountBenefit,
  type Interest,
  type ProfilePreferences,
  type TransportPreference,
} from '../../types/user'
import { useBackdropClose } from '../../lib/useBackdropClose'

type AccountSettingsProps = {
  onClose: () => void
}

const AGE_IDS = Object.keys(AGE_RANGE_LABELS) as AgeRange[]
const INTEREST_IDS = Object.keys(INTEREST_LABELS) as Interest[]
const TRANSPORT_IDS = Object.keys(TRANSPORT_LABELS) as TransportPreference[]
const DISCOUNT_IDS = Object.keys(DISCOUNT_LABELS) as DiscountBenefit[]
const ACCESS_IDS = Object.keys(ACCESSIBILITY_LABELS) as AccessibilityNeed[]

function toggleItem<T extends string>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export function AccountSettings({ onClose }: AccountSettingsProps) {
  const { user } = useAuth()
  const { t } = useLanguage()
  const [draft, setDraft] = useState<AccountDraft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const backdrop = useBackdropClose(onClose)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Wczytujemy raz na użytkownika. Odświeżenie sesji po powrocie do karty (Alt+Tab) daje nowy
  // obiekt `user` — nie może to kasować niezapisanych zmian w formularzu.
  const userRef = useRef(user)
  userRef.current = user
  const userId = user?.id ?? null

  useEffect(() => {
    const current = userRef.current
    if (!userId || !current) return
    let cancelled = false
    setLoading(true)
    setError(null)
    loadAccountDraft(userId, {
      email: current.email ?? '',
      nick: typeof current.user_metadata?.nick === 'string' ? current.user_metadata.nick : '',
      meta: (current.user_metadata ?? {}) as Record<string, unknown>,
    })
      .then((next) => {
        if (!cancelled) setDraft(next)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Nie udało się wczytać ustawień.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  function patchPrefs(patch: Partial<ProfilePreferences>) {
    setDraft((current) =>
      current
        ? { ...current, preferences: { ...current.preferences, ...patch, profile_skipped: false } }
        : current,
    )
    setInfo(null)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!user || !draft) return
    setError(null)
    setInfo(null)
    setBusy(true)
    try {
      const preferences = await saveAccountDraft(
        user.id,
        draft,
        (user.user_metadata ?? {}) as Record<string, unknown>,
      )
      setDraft({ ...draft, preferences })
      setInfo('Zapisane. Propozycje na dziś będą korzystać z tych preferencji.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać ustawień.')
    } finally {
      setBusy(false)
    }
  }

  const prefs = draft?.preferences ?? emptyPreferences()

  return (
    <div
      className="auth-modal account-settings"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-settings-title"
      {...backdrop}
    >
      <div className="auth-modal__panel account-settings__panel">
        <div className="auth-modal__head">
          <h2 id="account-settings-title">{t('accountSettings')}</h2>
          <button type="button" className="auth-modal__close" onClick={onClose} aria-label="Zamknij">
            ×
          </button>
        </div>
        <p className="onboarding__lead">
          Uzupełnij dane i zainteresowania. Dzięki temu wydarzenia i miejsca będą lepiej dopasowane.
        </p>

        {loading && <p>{t('loadingSettings')}</p>}
        {!loading && error && !draft && <p className="form-error">{error}</p>}

        {draft && (
          <form className="auth-form" onSubmit={(event) => void onSubmit(event)}>
            <section className="account-settings__section">
              <h3>{t('accountData')}</h3>
              <label className="field">
                <span>{t('nick')}</span>
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  value={draft.nick}
                  onChange={(event) => setDraft({ ...draft, nick: event.target.value })}
                  autoComplete="username"
                />
              </label>
              <label className="field">
                <span>E-mail</span>
                <input value={draft.email} readOnly disabled />
              </label>
              <div className="auth-form__grid">
                <label className="field">
                  <span>{t('firstName')}</span>
                  <input
                    value={draft.first_name}
                    onChange={(event) => setDraft({ ...draft, first_name: event.target.value })}
                    autoComplete="given-name"
                  />
                </label>
                <label className="field">
                  <span>{t('lastName')}</span>
                  <input
                    value={draft.last_name}
                    onChange={(event) => setDraft({ ...draft, last_name: event.target.value })}
                    autoComplete="family-name"
                  />
                </label>
                <label className="field">
                  <span>{t('phone')}</span>
                  <input
                    value={draft.phone}
                    onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
                    type="tel"
                    inputMode="tel"
                    placeholder="np. 501 234 567"
                    autoComplete="tel"
                  />
                </label>
                <DistrictSelect
                  value={draft.residence}
                  onChange={(residence) => setDraft({ ...draft, residence })}
                />
              </div>
            </section>

            <section className="account-settings__section">
              <h3>{t('age')}</h3>
              <p className="account-settings__hint">{t('ageHint')}</p>
              <div className="choice-grid" role="group" aria-label="Przedział wiekowy">
                {AGE_IDS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`choice ${prefs.age_range === value ? 'is-active' : ''}`}
                    aria-pressed={prefs.age_range === value}
                    onClick={() =>
                      patchPrefs({ age_range: prefs.age_range === value ? null : value })
                    }
                  >
                    {ageLabel(value)}
                  </button>
                ))}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>{t('interests')}</h3>
              <p className="account-settings__hint">
                {t('interestsLead', { count: prefs.interests.length })}
              </p>
              <div className="choice-grid choice-grid--wrap" role="group" aria-label="Zainteresowania">
                {INTEREST_IDS.map((value) => {
                  const active = prefs.interests.includes(value)
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`choice ${active ? 'is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => patchPrefs({ interests: toggleItem(prefs.interests, value) })}
                    >
                      {interestLabel(value)}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>{t('transport')}</h3>
              <p className="account-settings__hint">{t('transportHint')}</p>
              <div className="choice-grid" role="group" aria-label="Transport">
                {TRANSPORT_IDS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`choice ${prefs.preferred_transport === value ? 'is-active' : ''}`}
                    aria-pressed={prefs.preferred_transport === value}
                    onClick={() =>
                      patchPrefs({
                        preferred_transport: prefs.preferred_transport === value ? null : value,
                      })
                    }
                  >
                    {transportLabel(value)}
                  </button>
                ))}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>{t('discounts')}</h3>
              <p className="account-settings__hint">{t('discountsHint')}</p>
              <div className="choice-grid choice-grid--wrap" role="group" aria-label="Ulgi">
                {DISCOUNT_IDS.map((value) => {
                  const active = prefs.discounts.includes(value)
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`choice ${active ? 'is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => patchPrefs({ discounts: toggleItem(prefs.discounts, value) })}
                    >
                      {discountLabel(value)}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>{t('accessTitle')}</h3>
              <p className="account-settings__hint">{t('accessHint')}</p>
              <div className="choice-grid choice-grid--wrap" role="group" aria-label="Ułatwienia">
                {ACCESS_IDS.map((value) => {
                  const active = prefs.accessibility_needs.includes(value)
                  const button = (
                    <button
                      key={value}
                      type="button"
                      className={`choice ${active ? 'is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() =>
                        patchPrefs({
                          accessibility_needs: toggleItem(prefs.accessibility_needs, value),
                        })
                      }
                    >
                      {accessLabel(value)}
                    </button>
                  )
                  if (value !== 'bez_schodow') return button
                  return [
                    button,
                    <button
                      key="no_transfers"
                      type="button"
                      className={`choice ${draft.no_transfers ? 'is-active' : ''}`}
                      aria-pressed={draft.no_transfers}
                      onClick={() => {
                        setDraft({ ...draft, no_transfers: !draft.no_transfers })
                        setInfo(null)
                      }}
                    >
                      {t('noTransfers')}
                    </button>,
                  ]
                })}
              </div>
            </section>

            {error && <p className="form-error">{error}</p>}
            {info && <p className="form-info">{info}</p>}

            <div className="auth-form__actions">
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? t('saving') : t('saveSettings')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={onClose}>
                {t('close')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
