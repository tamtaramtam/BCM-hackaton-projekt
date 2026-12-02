import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '../styles/landing.css'
import { LanguageToggle } from '../components/accessibility/LanguageToggle'
import { AuthModal } from '../components/auth/AuthModal'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/language'
import { useAccessibilityDisplay } from '../context/accessibilityDisplay'

/**
 * Zdjęcia tła: wrzuć pliki JPG/PNG do frontend/public/landing/
 * pod nazwami poniżej. Puste pole zostaje kolorowym miejscem na zdjęcie.
 */
const LANDING_PHOTOS = [
  { src: '/landing/motlawa.jpg', label: 'Motława', slot: 'dlugi' },
  { src: '/landing/zuraw.jpg', label: 'Długie Pobrzeże', slot: 'zuraw' },
  { src: '/landing/oliwa.jpg', label: 'Oliwa', slot: 'motlawa' },
  { src: '/landing/plaza.jpg', labelKey: 'photoBeach' as const, slot: 'plaza' },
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
  const { t } = useLanguage()
  const { setSimplified } = useAccessibilityDisplay()
  const nick = user?.user_metadata?.nick as string | undefined

  function startPlanning() {
    navigate('/plan', { state: { survey: true } })
  }

  return (
    <div className="landing">
      <a className="skip-link" href="#landing-main">
        {t('skipToContent')}
      </a>

      <main id="landing-main" className="landing__panel">
        <header className="landing__top">
          <div className="landing__brand">
            <div className="landing-logo">
              <img src="/logo.png" alt={t('logoAlt')} />
            </div>
            <p className="landing__brand-name">
              <span>{t('brandAccent')}</span>
              {t('brandCity')}
            </p>
          </div>

          <div className="landing__auth">
            <LanguageToggle />
            {!loading && !user && (
              <button type="button" className="btn btn--ghost" onClick={openLogin}>
                {t('loginLong')}
              </button>
            )}
            {!loading && user && (
              <>
                <span className="landing__user">{nick || user.email}</span>
                <button type="button" className="btn btn--ghost" onClick={() => void logout()}>
                  {t('logout')}
                </button>
              </>
            )}
          </div>
        </header>

        <div className="landing__copy">
          <p className="landing__eyebrow">{t('landingEyebrow')}</p>
          <h1>
            {t('landingTitle')}
            <span>{t('landingTitleRest')}</span>
          </h1>
          <p className="landing__lead">{t('landingLead')}</p>
          <div className="landing__actions">
            <button type="button" className="btn btn--primary landing__cta" onClick={startPlanning}>
              {t('landingCta')}
            </button>
            {!loading && !user && (
              <button type="button" className="landing__login-link" onClick={openLogin}>
                {t('landingHasAccount')}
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
            {t('landingSimple')}
          </button>
        </div>
      </main>

      <div className="landing__stage" aria-hidden="true">
        <div className="landing__mosaic">
          {LANDING_PHOTOS.map((photo) => (
            <LandingPhoto
              key={photo.slot}
              src={photo.src}
              slot={photo.slot}
              label={'labelKey' in photo ? t(photo.labelKey) : photo.label}
            />
          ))}
        </div>
      </div>

      <AuthModal />
    </div>
  )
}
