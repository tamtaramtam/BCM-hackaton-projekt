import { useLanguage } from '../context/language'

type FooterProps = {
  onReplaySurvey?: () => void
}

export function Footer({ onReplaySurvey }: FooterProps) {
  const { t } = useLanguage()
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <p className="site-footer__meta">{t('footerSources')}</p>
        <nav className="site-footer__links" aria-label={t('footerTools')}>
          {onReplaySurvey && (
            <button type="button" className="link-button" onClick={onReplaySurvey}>
              {t('footerReplay')}
            </button>
          )}
        </nav>
      </div>
    </footer>
  )
}
