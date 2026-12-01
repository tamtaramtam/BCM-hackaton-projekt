import type { ReactNode } from 'react'
import { AuthModal } from './auth/AuthModal'
import { Footer } from './Footer'
import { Header } from './Header'

type LayoutProps = {
  children: ReactNode
  simplifiedHeader?: boolean
  fillViewport?: boolean
  onReplaySurvey?: () => void
}

export function Layout({
  children,
  simplifiedHeader = false,
  fillViewport = false,
  onReplaySurvey,
}: LayoutProps) {
  return (
    <div className={`app-shell ${fillViewport ? 'app-shell--fill' : ''}`}>
      <Header simplified={simplifiedHeader} onReplaySurvey={onReplaySurvey} />
      <div className="app-shell__content">{children}</div>
      <Footer />
      <AuthModal />
    </div>
  )
}
