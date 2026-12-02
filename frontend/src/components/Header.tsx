import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AccountSettings } from './auth/AccountSettings'
import { useAuth } from '../context/AuthContext'

type HeaderProps = {
  simplified?: boolean
  actions?: ReactNode
}

export function Header({ simplified = false, actions }: HeaderProps) {
  const { user, loading, openLogin, openRegister, logout } = useAuth()
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to="/" className="brand" aria-label="Gdańsk na dziś – strona główna">
          <span className="brand__mark" aria-hidden="true">
            <span />
            <span />
          </span>
          <span className="brand__text">
            Gdańsk <span className="brand__product">na dziś</span>
          </span>
        </Link>

        {!simplified && (
          <div className="auth-area">
            <div className="auth-actions">
              {actions}
              {!loading && !user && (
                <>
                  <button type="button" className="btn btn--ghost btn--compact" onClick={openLogin}>
                    Zaloguj
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--compact auth-actions__register"
                    onClick={openRegister}
                  >
                    Utwórz konto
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
                  Ustawienia
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--compact"
                  onClick={() => void logout()}
                >
                  Wyloguj
                </button>
                </>
              )}
            </div>
            {!loading && user && (
              <span className="auth-user" title={user.email ?? ''}>
                Zalogowano: {user.user_metadata?.nick ?? user.email}
              </span>
            )}
            {settingsOpen && <AccountSettings onClose={() => setSettingsOpen(false)} />}
          </div>
        )}
      </div>
    </header>
  )
}
