import type { ReactNode } from 'react'
import { AuthModal } from './auth/AuthModal'
import { Footer } from './Footer'
import { Header } from './Header'
import { BackToTop } from './ui/BackToTop'

type LayoutProps = {
  children: ReactNode
  simplifiedHeader?: boolean
  fillViewport?: boolean
  onReplaySurvey?: () => void
  /** Dodatkowe przyciski w nagłówku (np. „Ułatwienia”). */
  headerActions?: ReactNode
  className?: string
}

export function Layout({
  children,
  simplifiedHeader = false,
  fillViewport = false,
  onReplaySurvey,
  headerActions,
  className = '',
}: LayoutProps) {
  return (
    <div className={`app-shell ${fillViewport ? 'app-shell--fill' : ''} ${className}`.trim()}>
      <a className="skip-link" href="#main-content">
        Przejdź do treści
      </a>
      <Header simplified={simplifiedHeader} actions={headerActions} />
      <div id="main-content" className="app-shell__content" tabIndex={-1}>
        {children}
      </div>
      <Footer onReplaySurvey={onReplaySurvey} />
      <AuthModal />
      <BackToTop />
    </div>
  )
}
