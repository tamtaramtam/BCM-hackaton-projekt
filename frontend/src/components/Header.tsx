import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AccountSettings } from './auth/AccountSettings'
import { useAuth } from '../context/AuthContext'
import { Icon } from './ui/Icon'
import { useLanguage } from '../context/language'

type HeaderProps = {
  simplified?: boolean
  /** Przyciski po lewej stronie konta (język). */
  actions?: ReactNode
  /** Przycisk „Ustawienia” — tuż przed „Wyloguj”. */
  besideLogout?: ReactNode
}

export function Header({ simplified = false, actions, besideLogout }: HeaderProps) {
  const { user, loading, openLogin, openRegister, logout } = useAuth()
  const { t } = useLanguage()
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to="/" className="brand" aria-label={t('brandHome')}>
          <img className="brand__logo" src="/logo.png" alt="" />
          <span className="brand__text">
            <span className="brand__product">{t('brandAccent')}</span>
            <span className="brand__city">{t('brandCity')}</span>
          </span>
        </Link>

        {!simplified && (
          <div className="auth-area">
            <div className="auth-actions">
              {actions}
              {loading && besideLogout}
              {!loading && !user && (
                <>
                  {besideLogout}
                  <button type="button" className="btn btn--ghost btn--compact" onClick={openLogin}>
                    <Icon name="login" />
                    {t('login')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--compact auth-actions__register"
                    onClick={openRegister}
                  >
                    <Icon name="register" />
                    {t('register')}
                  </button>
                </>
              )}
              {!loading && user && (
                <>
                  <button
                    type="button"
                    className="btn btn--ghost btn--compact"
                    onClick={() => setSettingsOpen(true)}
                  >
                    {t('profile')}
                  </button>
                  {besideLogout}
                  <button
                    type="button"
                    className="btn btn--ghost btn--compact"
                    onClick={() => void logout()}
                  >
                    <Icon name="logout" />
                    {t('logout')}
                  </button>
                </>
              )}
            </div>
            {!loading && user && (
              <span className="auth-user" title={user.email ?? ''}>
                {t('loggedIn')}: {user.user_metadata?.nick ?? user.email}
              </span>
            )}
            {settingsOpen && <AccountSettings onClose={() => setSettingsOpen(false)} />}
          </div>
        )}
      </div>
    </header>
  )
}
