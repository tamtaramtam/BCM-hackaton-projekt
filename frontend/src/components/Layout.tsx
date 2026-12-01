import type { ReactNode } from 'react'
import { AuthModal } from './auth/AuthModal'
import { Footer } from './Footer'
import { Header } from './Header'

type LayoutProps = {
  children: ReactNode
  simplifiedHeader?: boolean
  fillViewport?: boolean
}

export function Layout({
  children,
  simplifiedHeader = false,
  fillViewport = false,
}: LayoutProps) {
  return (
    <div className={`app-shell ${fillViewport ? 'app-shell--fill' : ''}`}>
      <Header simplified={simplifiedHeader} />
      <div className="app-shell__content">{children}</div>
      <Footer />
      <AuthModal />
    </div>
  )
}
