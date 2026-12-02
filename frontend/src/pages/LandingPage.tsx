import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '../styles/landing.css'
import { AuthModal } from '../components/auth/AuthModal'
import { useAuth } from '../context/AuthContext'
import { useAccessibilityDisplay } from '../context/accessibilityDisplay'

/**
 * Zdjęcia tła: wrzuć pliki JPG/PNG do frontend/public/landing/
 * pod nazwami poniżej. Puste pole zostaje kolorowym miejscem na zdjęcie.
 */
const LANDING_PHOTOS = [
  { src: '/landing/motlawa.jpg', label: 'Motława', slot: 'dlugi' },
  { src: '/landing/zuraw.jpg', label: 'Długie Pobrzeże', slot: 'zuraw' },
  { src: '/landing/oliwa.jpg', label: 'Oliwa', slot: 'motlawa' },
  { src: '/landing/plaza.jpg', label: 'Plaża', slot: 'plaza' },
  { src: '/landing/dlugi-targ.jpg', label: 'Długi Targ', slot: 'oliwa' },
  { src: '/landing/neptun.jpg', label: 'Neptun', slot: 'neptun' },
] as const

function LandingPhoto({
  src,
  label,
  slot,
}: {
  src: string
  label: string
  slot: string
}) {
  const [missing, setMissing] = useState(false)

  return (
    <figure className={`landing-photo landing-photo--${slot}${missing ? ' is-empty' : ''}`}>
      {!missing && <img src={src} alt="" onError={() => setMissing(true)} />}
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export function LandingPage() {
  const navigate = useNavigate()
  const { user, loading, openLogin, logout } = useAuth()
  const { setSimplified } = useAccessibilityDisplay()
  const nick = user?.user_metadata?.nick as string | undefined

  function startPlanning() {
    navigate('/plan', { state: { survey: true } })
  }

  return (
    <div className="landing">
      <a className="skip-link" href="#landing-main">
        Przejdź do treści
      </a>

      <main id="landing-main" className="landing__panel">
        <header className="landing__top">
          <div className="landing__brand">
            <div className="landing-logo">
              <img src="/logo.svg" alt="Logo Gdańsk na dziś" />
            </div>
            <p className="landing__brand-name">
              Gdańsk <span>na dziś</span>
            </p>
          </div>

          <div className="landing__auth">
            {!loading && !user && (
              <button type="button" className="btn btn--ghost" onClick={openLogin}>
                Zaloguj się
              </button>
            )}
            {!loading && user && (
              <>
                <span className="landing__user">{nick || user.email}</span>
                <button type="button" className="btn btn--ghost" onClick={() => void logout()}>
                  Wyloguj
                </button>
              </>
            )}
          </div>
        </header>

        <div className="landing__copy">
          <p className="landing__eyebrow">Plan dnia w Trójmieście</p>
          <h1>
            Dziś masz Gdańsk.
            <span> My ułożymy resztę.</span>
          </h1>
          <p className="landing__lead">
            Trzy krótkie pytania i dostajesz dzień ułożony pod Ciebie: wydarzenia, miejsca i drogę
            między nimi — pieszo, tramwajem albo rowerem.
          </p>
          <div className="landing__actions">
            <button type="button" className="btn btn--primary landing__cta" onClick={startPlanning}>
              Zacznij planować
            </button>
            {!loading && !user && (
              <button type="button" className="landing__login-link" onClick={openLogin}>
                Masz już konto? Zaloguj się
              </button>
            )}
          </div>
          <button
            type="button"
            className="landing__simple"
            onClick={() => {
              setSimplified(true)
              startPlanning()
            }}
          >
            Wolę prostszy układ i większy tekst
          </button>
        </div>
      </main>

      <div className="landing__stage" aria-hidden="true">
        <div className="landing__mosaic">
          {LANDING_PHOTOS.map((photo) => (
            <LandingPhoto key={photo.slot} {...photo} />
          ))}
        </div>
      </div>

      <AuthModal />
    </div>
  )
}
