import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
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
  const { pathname } = useLocation()
  const noPageScroll = pathname.replace(/\/$/, '') !== '/wydarzenia'
  const shellClasses = [
    'app-shell',
    fillViewport ? 'app-shell--fill' : '',
    noPageScroll ? 'app-shell--no-page-scroll' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={shellClasses}>
      <Header simplified={simplifiedHeader} />
      <div className="app-shell__content">{children}</div>
      <Footer />
      <AuthModal />
    </div>
  )
}
