import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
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

const AGE_OPTIONS = Object.entries(AGE_RANGE_LABELS) as [AgeRange, string][]
const INTEREST_OPTIONS = Object.entries(INTEREST_LABELS) as [Interest, string][]
const TRANSPORT_OPTIONS = Object.entries(TRANSPORT_LABELS) as [TransportPreference, string][]
const DISCOUNT_OPTIONS = Object.entries(DISCOUNT_LABELS) as [DiscountBenefit, string][]
const ACCESS_OPTIONS = Object.entries(ACCESSIBILITY_LABELS) as [AccessibilityNeed, string][]

function toggleItem<T extends string>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export function AccountSettings({ onClose }: AccountSettingsProps) {
  const { user } = useAuth()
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
          <h2 id="account-settings-title">Ustawienia konta</h2>
          <button type="button" className="auth-modal__close" onClick={onClose} aria-label="Zamknij">
            ×
          </button>
        </div>
        <p className="onboarding__lead">
          Uzupełnij dane i zainteresowania. Dzięki temu wydarzenia i miejsca będą lepiej dopasowane.
        </p>

        {loading && <p>Wczytuję ustawienia…</p>}
        {!loading && error && !draft && <p className="form-error">{error}</p>}

        {draft && (
          <form className="auth-form" onSubmit={(event) => void onSubmit(event)}>
            <section className="account-settings__section">
              <h3>Dane konta</h3>
              <label className="field">
                <span>Nick</span>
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
                  <span>Imię</span>
                  <input
                    value={draft.first_name}
                    onChange={(event) => setDraft({ ...draft, first_name: event.target.value })}
                    autoComplete="given-name"
                  />
                </label>
                <label className="field">
                  <span>Nazwisko</span>
                  <input
                    value={draft.last_name}
                    onChange={(event) => setDraft({ ...draft, last_name: event.target.value })}
                    autoComplete="family-name"
                  />
                </label>
                <label className="field">
                  <span>Telefon</span>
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
              <h3>Wiek</h3>
              <p className="account-settings__hint">Wybierz jeden przedział. Możesz zostawić puste.</p>
              <div className="choice-grid" role="group" aria-label="Przedział wiekowy">
                {AGE_OPTIONS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`choice ${prefs.age_range === value ? 'is-active' : ''}`}
                    aria-pressed={prefs.age_range === value}
                    onClick={() =>
                      patchPrefs({ age_range: prefs.age_range === value ? null : value })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>Zainteresowania</h3>
              <p className="account-settings__hint">
                Zaznacz co najmniej trzy. Wybrano: {prefs.interests.length}.
              </p>
              <div className="choice-grid choice-grid--wrap" role="group" aria-label="Zainteresowania">
                {INTEREST_OPTIONS.map(([value, label]) => {
                  const active = prefs.interests.includes(value)
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`choice ${active ? 'is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => patchPrefs({ interests: toggleItem(prefs.interests, value) })}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>Transport</h3>
              <p className="account-settings__hint">Jak zwykle się przemieszczasz. Opcjonalnie.</p>
              <div className="choice-grid" role="group" aria-label="Transport">
                {TRANSPORT_OPTIONS.map(([value, label]) => (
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
                    {label}
                  </button>
                ))}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>Ulgi i statusy</h3>
              <p className="account-settings__hint">Zaznacz te, z których korzystasz. Opcjonalnie.</p>
              <div className="choice-grid choice-grid--wrap" role="group" aria-label="Ulgi">
                {DISCOUNT_OPTIONS.map(([value, label]) => {
                  const active = prefs.discounts.includes(value)
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`choice ${active ? 'is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => patchPrefs({ discounts: toggleItem(prefs.discounts, value) })}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="account-settings__section">
              <h3>Ułatwienia</h3>
              <p className="account-settings__hint">Opcjonalnie — pomagają odsiać mniej wygodne miejsca.</p>
              <div className="choice-grid choice-grid--wrap" role="group" aria-label="Ułatwienia">
                {ACCESS_OPTIONS.map(([value, label]) => {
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
                      {label}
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
                      Bez przesiadek
                    </button>,
                  ]
                })}
              </div>
            </section>

            {error && <p className="form-error">{error}</p>}
            {info && <p className="form-info">{info}</p>}

            <div className="auth-form__actions">
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? 'Zapisuję…' : 'Zapisz ustawienia'}
              </button>
              <button type="button" className="btn btn--ghost" onClick={onClose}>
                Zamknij
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
