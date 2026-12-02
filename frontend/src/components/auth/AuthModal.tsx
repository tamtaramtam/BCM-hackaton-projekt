import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/language'
import { isValidResidence } from '../../data/gdanskDistricts'
import { DistrictSelect } from './DistrictSelect'
import { useBackdropClose } from '../../lib/useBackdropClose'
import { translateAuthError } from '../../lib/authErrors'
import { isValidEmail, isValidName, isValidPhone, normalizePhone } from '../../lib/formValidation'

const emptyRegister = {
  nick: '',
  email: '',
  password: '',
  first_name: '',
  last_name: '',
  phone: '',
  residence: '',
}

export function AuthModal() {
  const { modal, closeModal, login, register, configured, openLogin, openRegister } = useAuth()
  const { t } = useLanguage()
  const [loginForm, setLoginForm] = useState({ identifier: '', password: '' })
  const [registerForm, setRegisterForm] = useState(emptyRegister)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const backdrop = useBackdropClose(closeModal)

  // Zmiana trybu (logowanie ↔ rejestracja) lub zamknięcie okna czyści stare komunikaty.
  useEffect(() => {
    setError(null)
    setInfo(null)
  }, [modal])

  if (!modal) return null

  const title = modal === 'login' ? t('loginLong') : t('register')

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setInfo(null)
    setBusy(true)

    try {
      if (!configured) {
        throw new Error('Brak konfiguracji Supabase w frontend/.env')
      }

      if (modal === 'login') {
        await login(loginForm.identifier.trim(), loginForm.password)
        closeModal()
      } else {
        if (registerForm.nick.trim().length < 2) {
          throw new Error('Nick musi mieć co najmniej 2 znaki.')
        }
        if (!isValidEmail(registerForm.email)) {
          throw new Error('Podaj poprawny adres e-mail, np. ania@poczta.pl.')
        }
        if (registerForm.password.length < 8) {
          throw new Error('Hasło musi mieć co najmniej 8 znaków.')
        }
        if (!isValidName(registerForm.first_name) || !isValidName(registerForm.last_name)) {
          throw new Error('Imię i nazwisko mogą zawierać tylko litery, spację i myślnik.')
        }
        if (!isValidPhone(registerForm.phone)) {
          throw new Error('Podaj polski numer telefonu: 9 cyfr, np. 501 234 567.')
        }
        if (!isValidResidence(registerForm.residence)) {
          throw new Error('Wybierz dzielnicę z listy.')
        }

        await register({
          nick: registerForm.nick.trim(),
          email: registerForm.email.trim(),
          password: registerForm.password,
          first_name: registerForm.first_name.trim() || null,
          last_name: registerForm.last_name.trim() || null,
          phone: normalizePhone(registerForm.phone) || null,
          residence: registerForm.residence.trim() || null,
        })
        setInfo(t('accountCreated'))
        setRegisterForm(emptyRegister)
        // Jeśli sesja jest od razu aktywna, zamykamy
        closeModal()
      }
    } catch (err) {
      setError(translateAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="auth-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      {...backdrop}
    >
      <div className="auth-modal__panel">
        <div className="auth-modal__head">
          <h2 id="auth-modal-title">{title}</h2>
          <button type="button" className="auth-modal__close" onClick={closeModal} aria-label={t('close')}>
            ×
          </button>
        </div>

        {!configured && (
          <p className="form-error">
            {t('missingSupabase')}
          </p>
        )}

        <form className="auth-form" onSubmit={(event) => void onSubmit(event)}>
          {modal === 'register' && (
            <>
              <label className="field">
                <span>{t('nickRequired')}</span>
                <input
                  required
                  value={registerForm.nick}
                  onChange={(e) => setRegisterForm({ ...registerForm, nick: e.target.value })}
                  autoComplete="username"
                />
              </label>
              <label className="field">
                <span>{t('emailRequired')}</span>
                <input
                  required
                  type="email"
                  value={registerForm.email}
                  onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                  autoComplete="email"
                />
              </label>
              <label className="field">
                <span>{t('passwordHint')}</span>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={registerForm.password}
                  onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })}
                  autoComplete="new-password"
                />
              </label>

              <p className="auth-form__optional">{t('authOptional')}</p>
              <div className="auth-form__grid">
                <label className="field">
                  <span>{t('firstName')}</span>
                  <input
                    value={registerForm.first_name}
                    onChange={(e) =>
                      setRegisterForm({ ...registerForm, first_name: e.target.value })
                    }
                    autoComplete="given-name"
                  />
                </label>
                <label className="field">
                  <span>{t('lastName')}</span>
                  <input
                    value={registerForm.last_name}
                    onChange={(e) =>
                      setRegisterForm({ ...registerForm, last_name: e.target.value })
                    }
                    autoComplete="family-name"
                  />
                </label>
                <label className="field">
                  <span>{t('phone')}</span>
                  <input
                    value={registerForm.phone}
                    onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })}
                    type="tel"
                    inputMode="tel"
                    placeholder={t('phonePlaceholder')}
                    autoComplete="tel"
                  />
                </label>
                <DistrictSelect
                  value={registerForm.residence}
                  onChange={(residence) => setRegisterForm({ ...registerForm, residence })}
                />
              </div>
            </>
          )}

          {modal === 'login' && (
            <>
              <label className="field">
                <span>{t('nickOrEmail')}</span>
                <input
                  required
                  type="text"
                  value={loginForm.identifier}
                  onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })}
                  autoComplete="username"
                  placeholder={t('loginPlaceholder')}
                />
              </label>
              <label className="field">
                <span>{t('password')}</span>
                <input
                  required
                  type="password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  autoComplete="current-password"
                />
              </label>
            </>
          )}

          {error && <p className="form-error">{error}</p>}
          {info && <p className="form-info">{info}</p>}

          <div className="auth-form__actions">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? t('pleaseWait') : modal === 'login' ? t('login') : t('register')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={closeModal}>
              {t('cancel')}
            </button>
          </div>
          <p className="auth-form__switch">
            {modal === 'login' ? t('noAccount') : t('hasAccount')}{' '}
            <button
              type="button"
              className="link-button"
              onClick={modal === 'login' ? openRegister : openLogin}
            >
              {modal === 'login' ? t('register') : t('loginLong')}
            </button>
          </p>
        </form>
      </div>
    </div>
  )
}
