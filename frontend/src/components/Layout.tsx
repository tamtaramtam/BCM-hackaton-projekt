import type { ReactNode } from 'react'
import { AuthModal } from './auth/AuthModal'
import { Footer } from './Footer'
import { Header } from './Header'
import { BackToTop } from './ui/BackToTop'
import { useLanguage } from '../context/language'

type LayoutProps = {
  children: ReactNode
  simplifiedHeader?: boolean
  fillViewport?: boolean
  onReplaySurvey?: () => void
  /** Dodatkowe przyciski w nagłówku (np. „Ułatwienia”). */
  headerActions?: ReactNode
  /** Przycisk otwierający ustawienia wyglądu — stawiany tuż przed wylogowaniem. */
  headerBesideLogout?: ReactNode
  className?: string
}

export function Layout({
  children,
  simplifiedHeader = false,
  fillViewport = false,
  onReplaySurvey,
  headerActions,
  headerBesideLogout,
  className = '',
}: LayoutProps) {
  const { t } = useLanguage()
  return (
    <div className={`app-shell ${fillViewport ? 'app-shell--fill' : ''} ${className}`.trim()}>
      <a className="skip-link" href="#main-content">
        {t('skipToContent')}
      </a>
      <Header
        simplified={simplifiedHeader}
        actions={headerActions}
        besideLogout={headerBesideLogout}
      />
      <div id="main-content" className="app-shell__content" tabIndex={-1}>
        {children}
      </div>
      <Footer onReplaySurvey={onReplaySurvey} />
      <AuthModal />
      <BackToTop />
    </div>
  )
}
