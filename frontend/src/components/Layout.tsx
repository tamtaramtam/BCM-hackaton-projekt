import type { ReactNode } from 'react'
import { AuthModal } from './auth/AuthModal'
import { Footer } from './Footer'
import { Header } from './Header'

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
      <Header simplified={simplifiedHeader} actions={headerActions} />
      <div className="app-shell__content">{children}</div>
      <Footer onReplaySurvey={onReplaySurvey} />
      <AuthModal />
    </div>
  )
}
