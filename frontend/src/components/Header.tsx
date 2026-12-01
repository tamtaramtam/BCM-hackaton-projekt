import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

type HeaderProps = {
  simplified?: boolean
  onReplaySurvey?: () => void
}

export function Header({ simplified = false, onReplaySurvey }: HeaderProps) {
  const { user, loading, openLogin, openRegister, logout } = useAuth()

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to="/" className="brand" aria-label="Gdańsk na dziś – strona główna">
          <span className="brand__mark" aria-hidden="true" />
          <span className="brand__text">
            <span className="brand__city">Gdańsk</span>
            <span className="brand__product">na dziś</span>
          </span>
        </Link>

        <div className="site-header__right">
          {!simplified && (
            <nav className="site-nav" aria-label="Główne menu">
              <NavLink to="/" end>
                Start
              </NavLink>
              <NavLink to="/lab">Scraper Lab</NavLink>
            </nav>
          )}

          {onReplaySurvey && (
            <button
              type="button"
              className="btn btn--ghost btn--compact btn--test"
              onClick={onReplaySurvey}
              title="Resetuje cookie i otwiera ankietę od nowa"
            >
              Test: ankieta
            </button>
          )}

          <div className="auth-actions">
            {!loading && !user && (
              <>
                <button type="button" className="btn btn--ghost btn--compact" onClick={openLogin}>
                  Zaloguj
                </button>
                <button
                  type="button"
                  className="btn btn--primary btn--compact"
                  onClick={openRegister}
                >
                  Utwórz konto
                </button>
              </>
            )}
            {!loading && user && (
              <>
                <span className="auth-user" title={user.email ?? ''}>
                  {user.user_metadata?.nick ?? user.email}
                </span>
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
        </div>
      </div>
    </header>
  )
}
