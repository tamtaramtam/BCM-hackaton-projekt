import { Link } from 'react-router-dom'

type FooterProps = {
  onReplaySurvey?: () => void
}

export function Footer({ onReplaySurvey }: FooterProps) {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <p className="site-footer__meta">
          Dane z publicznych źródeł: GAK, NCK, Trójmiasto.pl, Gdańsk Bay Tech, OpenStreetMap, ZTM Gdańsk.
        </p>
        <nav className="site-footer__links" aria-label="Narzędzia">
          {onReplaySurvey && (
            <button type="button" className="link-button" onClick={onReplaySurvey}>
              Wypełnij ankietę od nowa
            </button>
          )}
          <Link to="/lab">Scraper Lab</Link>
        </nav>
      </div>
    </footer>
  )
}
