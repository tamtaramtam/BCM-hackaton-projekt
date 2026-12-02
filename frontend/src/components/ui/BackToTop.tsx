import { useEffect, useState } from 'react'

const SHOW_AFTER_PX = 600

/** Przycisk „Na górę” — pojawia się po przewinięciu strony, wraca płynnie na samą górę. */
export function BackToTop() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const update = () => setVisible(window.scrollY > SHOW_AFTER_PX)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  function goTop() {
    // fokus na początek strony, żeby klawiatura i czytnik ekranu też „wróciły na górę”;
    // najpierw fokus, potem przewijanie — fokus w trakcie płynnego przewijania by je przerwał
    document.querySelector<HTMLElement>('.site-header a, .site-header button')?.focus({ preventScroll: true })
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }

  return (
    <button
      type="button"
      className={`back-to-top ${visible ? 'is-visible' : ''}`}
      onClick={goTop}
      aria-label="Wróć na górę strony"
      title="Na górę"
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
        <path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="back-to-top__label">Na górę</span>
    </button>
  )
}
